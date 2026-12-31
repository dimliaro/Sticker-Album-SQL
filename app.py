#!/usr/bin/env python3
"""SQL Άλμπουμ: τοπική εξάσκηση στην SQL.

Τρέξε:  python3 app.py      (ή  python app.py  σε Windows)
Χρειάζεται μόνο Python 3.8+. Δεν εγκαθιστά τίποτα και δεν στέλνει τίποτα έξω.
"""
import argparse
import difflib
import json
import math
import re
import sqlite3
import sys
import threading
import time
import webbrowser
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import seed
from content import LEVELS, PROBLEMS

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
DATA = ROOT / "data"
PROGRESS = DATA / "progress.json"
TABLES = ["teams", "players", "matches", "shots", "transfers"]
BY_ID = {p["id"]: p for p in PROBLEMS}
MAX_ROWS = 500
TIMEOUT = 4.0
LOCK = threading.RLock()
DBS = {}

# ───────────────────────── εκτέλεση queries ─────────────────────────


class QueryError(Exception):
    pass


ALLOWED = {sqlite3.SQLITE_SELECT, sqlite3.SQLITE_READ, sqlite3.SQLITE_FUNCTION,
           getattr(sqlite3, "SQLITE_RECURSIVE", 33)}


def connect(db="main"):
    con = sqlite3.connect(DBS[db].as_uri() + "?mode=ro", uri=True)
    con.set_authorizer(lambda action, a, b, c, d: (
        sqlite3.SQLITE_OK if action in ALLOWED and a != "_meta" else sqlite3.SQLITE_DENY))
    start = time.monotonic()
    con.set_progress_handler(lambda: int(time.monotonic() - start > TIMEOUT), 20000)
    return con


def clean(v):
    """Ό,τι δεν χωράει σε JSON γίνεται κείμενο."""
    if isinstance(v, bytes):
        return v.hex()
    return str(v) if isinstance(v, float) and not math.isfinite(v) else v


def execute(sql, db="main", limit=None):
    """Τρέχει ένα SELECT και επιστρέφει (στήλες, γραμμές)."""
    sql = strip_tail(sql)
    if not sql:
        raise QueryError("Γράψε πρώτα ένα query.")
    con = connect(db)
    try:
        cur = con.execute(sql)
        if cur.description is None:
            raise QueryError("Το query δεν επιστρέφει αποτέλεσμα. Εδώ γράφουμε μόνο SELECT.")
        cols = [c[0] for c in cur.description]
        rows = cur.fetchmany(limit) if limit else cur.fetchall()
        return cols, [[clean(v) for v in r] for r in rows]
    except (sqlite3.Error, sqlite3.Warning, ValueError) as e:
        raise QueryError(explain_error(str(e), sql))
    finally:
        con.close()


def result_json(cols, rows):
    return {"columns": cols, "rows": rows[:MAX_ROWS], "total": len(rows)}


def schema():
    con = sqlite3.connect(DBS["main"].as_uri() + "?mode=ro", uri=True)
    out = []
    for t in TABLES:
        fks = {f[3]: "%s.%s" % (f[2], f[4]) for f in con.execute("PRAGMA foreign_key_list(%s)" % t)}
        cols = [{"name": c[1], "type": c[2], "pk": bool(c[5]), "fk": fks.get(c[1]),
                 "nullable": not c[3] and not c[5]} for c in con.execute("PRAGMA table_info(%s)" % t)]
        cur = con.execute("SELECT * FROM %s LIMIT 5" % t)
        out.append({"name": t, "columns": cols, "sample": [list(r) for r in cur],
                    "count": con.execute("SELECT COUNT(*) FROM %s" % t).fetchone()[0]})
    con.close()
    return out


def explain_error(msg, sql):
    """Μεταφράζει τα συχνότερα λάθη της SQLite σε κάτι χρήσιμο."""
    names = set(TABLES)
    for t in SCHEMA_CACHE:
        names.update(c["name"] for c in t["columns"])
    m = re.search(r"no such column: (\S+)", msg)
    if m:
        name = m.group(1).strip('"')
        short = name.split(".")[-1]
        close = difflib.get_close_matches(short, sorted(names), 1, 0.6)
        tip = " Μήπως εννοείς «%s»;" % close[0] if close and close[0] != short else (
            " Η στήλη υπάρχει, αλλά όχι στους πίνακες ή στα alias που έβαλες στο FROM." if short in names else
            " Αν είναι κείμενο, βάλ' το σε μονά εισαγωγικά: '%s'." % short)
        return "Δεν υπάρχει στήλη «%s».%s" % (name, tip)
    m = re.search(r"no such table: (\S+)", msg)
    if m:
        close = difflib.get_close_matches(m.group(1), TABLES, 1, 0.5)
        return "Δεν υπάρχει πίνακας «%s».%s" % (m.group(1), " Μήπως εννοείς «%s»;" % close[0] if close else
                                                " Οι πίνακες είναι: %s." % ", ".join(TABLES))
    m = re.search(r"ambiguous column name: (\S+)", msg)
    if m:
        return ("Η στήλη «%s» υπάρχει σε πάνω από έναν πίνακα. Γράψε από ποιον τη θέλεις, π.χ. p.%s."
                % (m.group(1), m.group(1).split(".")[-1]))
    m = re.search(r'near "(.*?)": syntax error', msg, re.S)
    if m:
        w = m.group(1)
        tip = {
            "FROM": "Συχνά φταίει ένα κόμμα που περισσεύει μετά την τελευταία στήλη του SELECT.",
            "WHERE": "Το WHERE μπαίνει μετά το FROM/JOIN και πριν από το GROUP BY.",
            "GROUP": "Η σειρά είναι: WHERE, GROUP BY, HAVING, ORDER BY, LIMIT.",
            "HAVING": "Το HAVING μπαίνει μετά το GROUP BY.",
            "ORDER": "Το ORDER BY μπαίνει μετά το HAVING και πριν από το LIMIT.",
            ")": "Έλεγξε αν λείπει κάτι πριν από την παρένθεση.",
        }.get(w.upper(), "Κοίτα τι υπάρχει ακριβώς πριν: κόμμα, παρένθεση ή λέξη που λείπει.")
        return "Λάθος σύνταξη κοντά στο «%s». %s" % (w, tip)
    table = [
        ("incomplete input", "Το query τελειώνει απότομα. Λείπει παρένθεση που κλείνει ή κάποιο κομμάτι στο τέλος;"),
        ("misuse of aggregate", "Οι COUNT/SUM/AVG δεν μπαίνουν στο WHERE, γιατί εκεί δεν υπάρχουν ακόμα ομάδες. Χρησιμοποίησε HAVING."),
        ("misuse of window function", "Οι window functions υπολογίζονται μετά το WHERE. Βάλε το query σε CTE και φίλτραρε απ' έξω."),
        ("misuse of aliased window", "Οι window functions υπολογίζονται μετά το WHERE. Βάλε το query σε CTE και φίλτραρε απ' έξω."),
        ("unrecognized token", "Υπάρχει ένας χαρακτήρας που δεν αναγνωρίζεται. Έλεγξε αν έκλεισαν όλα τα εισαγωγικά."),
        ("interrupted", "Το query άργησε πάνω από 4 δευτερόλεπτα και το σταμάτησα. Μήπως λείπει συνθήκη ON σε κάποιο JOIN;"),
        ("same number of result columns", "Στο UNION/INTERSECT/EXCEPT όλα τα SELECT πρέπει να έχουν τον ίδιο αριθμό στηλών."),
        ("one statement at a time", "Γράψε ένα μόνο query κάθε φορά."),
        ("not authorized", "Εδώ επιτρέπονται μόνο SELECT, για να μένει η βάση ίδια."),
        ("prohibited", "Εδώ επιτρέπονται μόνο SELECT, για να μένει η βάση ίδια."),
        ("sub-select returns", "Το υποερώτημα επιστρέφει περισσότερες στήλες απ' όσες χωράνε εκεί. Κράτα μία."),
        ("HAVING clause on a non-aggregate", "Το HAVING χρειάζεται GROUP BY ή κάποια συνάρτηση όπως η COUNT."),
    ]
    for key, text in table:
        if key in msg:
            return text
    return "Η SQLite απάντησε: " + msg


# ───────────────────────── έλεγχος λύσης ─────────────────────────


def same(a, b):
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return math.isclose(a, b, rel_tol=1e-6, abs_tol=1e-6)
    return a == b


def rows_equal(x, y):
    return len(x) == len(y) and all(len(a) == len(b) and all(same(i, j) for i, j in zip(a, b)) for a, b in zip(x, y))


def key(row):
    return tuple((0, "") if v is None else (1, "%.4f" % (v + 0.0)) if isinstance(v, (int, float)) else (2, v)
                 for v in row)


def compare(got, want, ordered):
    """Επιστρέφει None αν ταιριάζουν, αλλιώς τι πήγε στραβά."""
    (gc, gr), (wc, wr) = got, want
    if len(gc) != len(wc):
        return {"reason": "Περιμένω %d στήλες (%s) και έδωσες %d." % (len(wc), ", ".join(wc), len(gc))}
    if ordered and rows_equal(gr, wr):
        return None
    gs, ws = sorted(gr, key=key), sorted(wr, key=key)
    if rows_equal(gs, ws):
        return {"reason": "Οι γραμμές είναι σωστές, αλλά όχι στη σειρά που ζητάει η εκφώνηση. Δες το ORDER BY."} if ordered else None
    pool = {}
    for r in gr:
        pool.setdefault(key(r), []).append(r)
    missing = []
    for r in wr:
        if pool.get(key(r)):
            pool[key(r)].pop()
        else:
            missing.append(r)
    extra = [r for rs in pool.values() for r in rs]
    if len(gr) != len(wr):
        why = "Περιμένω %d γραμμές και έδωσες %d." % (len(wr), len(gr))
    else:
        why = "Ο αριθμός γραμμών είναι σωστός, αλλά κάποιες τιμές διαφέρουν."
    return {"reason": why, "missing": missing[:5], "extra": extra[:5],
            "missingTotal": len(missing), "extraTotal": len(extra), "columns": wc}


def grade(problem, sql):
    got = execute(sql)
    want = execute(problem["solution"])
    diff = compare(got, want, problem["ordered"])
    if diff is None:
        hidden = compare(execute(sql, "check"), execute(problem["solution"], "check"), problem["ordered"])
        if hidden is not None:
            diff = {"reason": "Στα δεδομένα που βλέπεις βγαίνει σωστό, όμως σε μια δεύτερη σεζόν με άλλα δεδομένα όχι. "
                              "Μήπως έγραψες κάποια τιμή με το χέρι ή ξέφυγε μια ειδική περίπτωση (NULL, ισοπαλία, μηδέν);"}
    return got, diff


# ───────────────────────── ακτινογραφία query ─────────────────────────

TOKEN = re.compile(r"""--[^\n]*|/\*.*?\*/|'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\]|\w+|[^\s\w]""", re.S)


def tokens(sql):
    depth, out = 0, []
    for m in TOKEN.finditer(sql):
        t = m.group()
        if t.startswith("--") or t.startswith("/*"):
            continue
        if t == ")":
            depth -= 1
        out.append((t, t.upper(), m.start(), m.end(), depth))
        if t == "(":
            depth += 1
    return out


def strip_tail(sql):
    """Βγάζει σχόλια και ; από το τέλος."""
    toks = tokens(sql)
    while toks and toks[-1][0] == ";":
        toks.pop()
    return sql[:toks[-1][3]] if toks else ""


def split_query(sql):
    toks = [t for t in tokens(sql) if t[4] == 0]
    marks, ctes, prefix = [], [], ""
    i = 0
    if toks and toks[0][1] == "WITH":
        main = next((k for k, t in enumerate(toks) if t[1] == "SELECT"), None)
        if main is None:
            return None
        prefix = sql[:toks[main][2]]
        for k in range(1, main):
            if toks[k][1] == "AS":
                b = k - 1
                if toks[b][0] == ")":
                    while toks[b][0] != "(":
                        b -= 1
                    b -= 1
                ctes.append(toks[b][0])
        i = main
    if i >= len(toks) or toks[i][1] != "SELECT":
        return None
    for k in range(i, len(toks)):
        u = toks[k][1]
        if u in ("UNION", "INTERSECT", "EXCEPT"):
            return {"prefix": prefix, "ctes": ctes, "compound": True, "main": sql[toks[i][2]:]}
        nxt = toks[k + 1][1] if k + 1 < len(toks) else ""
        if u in ("SELECT", "FROM", "WHERE", "HAVING", "LIMIT", "WINDOW") or (u in ("GROUP", "ORDER") and nxt == "BY"):
            if u == "FROM" and any(m[0] == "FROM" for m in marks):
                continue
            marks.append((u, toks[k][2], toks[k + 1][3] if u in ("GROUP", "ORDER") else toks[k][3]))
    parts = {"prefix": prefix, "ctes": ctes, "compound": False}
    for n, (name, _, body) in enumerate(marks):
        parts[name] = sql[body:marks[n + 1][1] if n + 1 < len(marks) else len(sql)].strip()
    if "FROM" in parts:
        src, joins = parts["FROM"], []
        jt = [t for t in tokens(src) if t[4] == 0]
        for k, t in enumerate(jt):
            if t[1] == "JOIN":
                b = k
                while b and jt[b - 1][1] in ("LEFT", "RIGHT", "FULL", "INNER", "CROSS", "OUTER", "NATURAL"):
                    b -= 1
                joins.append(jt[b][2])
        parts["joins"] = joins
    return parts


def xray(sql):
    sql = strip_tail(sql)
    cols, rows = execute(sql)  # αν έχει λάθος, σταματάμε εδώ με καθαρό μήνυμα
    parts = split_query(sql)
    steps = []

    def add(clause, code, text, q, keep=False, count=None):
        try:
            c, r = execute(q)
        except QueryError:
            return None
        step = {"clause": clause, "code": code, "text": text, "total": len(r)}
        if keep:
            flags = [bool(x[0]) for x in r]
            c, r = c[1:], [x[1:] for x in r]
            yes = [n for n, f in enumerate(flags) if f][:6]
            no = [n for n, f in enumerate(flags) if not f][:4]
            pick = sorted(yes + no)
            step.update(total=sum(flags), before=len(flags), keep=[flags[n] for n in pick], rows=[r[n] for n in pick])
        else:
            step["rows"] = r[:8]
        step["columns"] = c
        steps.append(step)
        return step

    if parts:
        pre = parts["prefix"]
        for name in parts["ctes"]:
            add("WITH", name, "Υπολογίζεται το «%s» και μένει διαθέσιμο σαν προσωρινός πίνακας." % name,
                pre + "SELECT * FROM " + name)
        if parts["compound"]:
            add("UNION / INTERSECT / EXCEPT", parts["main"],
                "Κάθε SELECT τρέχει μόνο του και μετά ενώνονται, τέμνονται ή αφαιρούνται οι γραμμές τους.", sql)
        elif "FROM" in parts:
            src = parts["FROM"]
            cuts = parts["joins"] + [len(src)]
            add("FROM", src[:cuts[0]].strip(), "Ξεκινάμε με όλες τις γραμμές του πίνακα.",
                pre + "SELECT * FROM " + src[:cuts[0]])
            for a, b in zip(cuts, cuts[1:]):
                left = src[a:].upper().startswith("LEFT")
                add("JOIN", src[a:b].strip(),
                    "Κάθε γραμμή ενώνεται με όσες ταιριάζουν στο ON. " +
                    ("Όσες δεν βρίσκουν ταίρι μένουν, με NULL στις νέες στήλες." if left else
                     "Όσες δεν βρίσκουν ταίρι χάνονται."),
                    pre + "SELECT * FROM " + src[:b])
            tail = " FROM " + src
            if "WHERE" in parts:
                add("WHERE", parts["WHERE"], "Μένουν μόνο οι γραμμές όπου η συνθήκη είναι αληθής. Το NULL δεν μετράει για αληθές.",
                    pre + "SELECT (%s\n), *%s" % (parts["WHERE"], tail), keep=True)
                tail += "\nWHERE " + parts["WHERE"]
            sel = re.sub(r"^\s*(DISTINCT|ALL)\b", "", parts["SELECT"], flags=re.I)
            if "GROUP" in parts:
                grp = tail + "\nGROUP BY " + parts["GROUP"]
                s = add("GROUP BY", parts["GROUP"], "Οι γραμμές μαζεύονται σε ομάδες. Από εδώ και κάτω κάθε ομάδα είναι μία γραμμή.",
                        pre + "SELECT COUNT(*) AS \"γραμμές στην ομάδα\", " + sel + grp)
                if s:
                    s["groups"] = True
                if "HAVING" in parts:
                    add("HAVING", parts["HAVING"], "Φιλτράρονται ολόκληρες ομάδες, όχι μεμονωμένες γραμμές.",
                        pre + "SELECT (%s\n), %s%s" % (parts["HAVING"], sel, grp), keep=True)
                    grp += "\nHAVING " + parts["HAVING"]
                tail = grp
            if "WINDOW" in parts:
                tail += "\nWINDOW " + parts["WINDOW"]
            win = re.search(r"\bOVER\b", sel, re.I)
            add("SELECT", parts["SELECT"], "Υπολογίζονται οι στήλες που ζήτησες." +
                (" Εδώ τρέχουν και οι window functions, χωρίς να χαθεί καμία γραμμή." if win else ""),
                pre + "SELECT " + parts["SELECT"] + tail)
            tail = "SELECT " + parts["SELECT"] + tail
            if "ORDER" in parts:
                tail += "\nORDER BY " + parts["ORDER"]
                add("ORDER BY", parts["ORDER"], "Οι γραμμές μπαίνουν σε σειρά.", pre + tail)
            if "LIMIT" in parts:
                add("LIMIT", parts["LIMIT"], "Κόβονται οι υπόλοιπες γραμμές.", sql)
    if not steps:
        steps.append({"clause": "SELECT", "code": sql, "text": "Το τελικό αποτέλεσμα.", "total": len(rows),
                      "columns": cols, "rows": rows[:8]})
    return {"steps": steps}


# ───────────────────────── πρόοδος ─────────────────────────

GAPS = [1, 3, 7, 21, 60]
RANKS = [(0, "Γ΄ Τοπικό"), (80, "Β΄ Τοπικό"), (200, "Α΄ Τοπικό"), (360, "Γ΄ Εθνική"),
         (560, "Β΄ Εθνική"), (780, "Α΄ Εθνική"), (980, "Ευρώπη")]
SHARE = {1: 0.4, 2: 0.7, 3: 1.0}


def blank():
    return {"solved": {}, "help": {}, "days": {}, "bonus": 0, "clean": 0, "bestClean": 0, "reviews": 0, "cups": {}}


def load():
    try:
        return {**blank(), **json.loads(PROGRESS.read_text("utf-8"))}
    except FileNotFoundError:
        return blank()
    except ValueError:  # χαλασμένο αρχείο: το κρατάμε στην άκρη αντί να το σβήσουμε
        PROGRESS.replace(PROGRESS.with_suffix(".broken.json"))
        return blank()


def save(s):
    tmp = PROGRESS.with_suffix(".tmp")
    tmp.write_text(json.dumps(s, ensure_ascii=False, indent=1), "utf-8")
    tmp.replace(PROGRESS)


def tidy(raw):
    """Κρατάει μόνο ό,τι αναγνωρίζουμε από ένα αρχείο προόδου που ήρθε απ' έξω."""
    if not isinstance(raw, dict) or not isinstance(raw.get("solved"), dict):
        raise QueryError("Αυτό το αρχείο δεν είναι πρόοδος του άλμπουμ. Ψάξε το progress.json στον φάκελο data.")
    day = lambda v: date(*map(int, str(v).split("-"))).isoformat()
    try:
        s = blank()
        for i, v in raw["solved"].items():
            if i in BY_ID:
                s["solved"][i] = {"stars": min(3, max(1, int(v["stars"]))), "stage": min(len(GAPS) - 1, max(0, int(v["stage"]))),
                                  "first": day(v["first"]), "sql": str(v.get("sql", "")), "due": day(v["due"])}
        for i, h in raw.get("help", {}).items():
            if i in BY_ID:
                s["help"][i] = {"day": day(h["day"]), "hints": min(3, max(0, int(h["hints"]))), "solution": bool(h["solution"])}
        s["days"] = {day(d): max(0, int(n)) for d, n in raw.get("days", {}).items()}
        s["cups"] = {c[0]: day(raw["cups"][c[0]]) for c in CUPS if c[0] in raw.get("cups", {})}
        for k in ("bonus", "clean", "bestClean", "reviews"):
            s[k] = max(0, int(raw.get(k, 0)))
        return s
    except (KeyError, TypeError, ValueError, AttributeError):
        raise QueryError("Το αρχείο προόδου είναι χαλασμένο και δεν άλλαξα τίποτα.")


def merge(a, b):
    """Ενώνει δύο προόδους. Αν ενώσεις το ίδιο αρχείο δύο φορές, δεν διπλομετράει."""
    last = lambda v: date.fromisoformat(v["due"]) - timedelta(days=GAPS[v["stage"]])
    out = blank()
    for i in {**a["solved"], **b["solved"]}:
        both = [x["solved"][i] for x in (a, b) if i in x["solved"]]
        out["solved"][i] = dict(max(both, key=last), stars=max(v["stars"] for v in both), first=min(v["first"] for v in both))
    for i in {**a["help"], **b["help"]}:
        both = [x["help"][i] for x in (a, b) if i in x["help"]]
        d = max(h["day"] for h in both)
        both = [h for h in both if h["day"] == d]
        out["help"][i] = {"day": d, "hints": max(h["hints"] for h in both), "solution": any(h["solution"] for h in both)}
    for d in {**a["days"], **b["days"]}:
        out["days"][d] = max(a["days"].get(d, 0), b["days"].get(d, 0))
    for c in {**a["cups"], **b["cups"]}:
        out["cups"][c] = min(x["cups"][c] for x in (a, b) if c in x["cups"])
    for k in ("bonus", "clean", "bestClean", "reviews"):
        out[k] = max(a[k], b[k])
    for c in CUPS:
        if c[0] not in out["cups"] and c[3](out):
            out["cups"][c[0]] = today()
    return out


def use_folder(new):
    """Θυμάται πού μένει η πρόοδος. Με new αλλάζει φάκελο και παίρνει μαζί ό,τι υπάρχει."""
    global PROGRESS
    conf = DATA / "config.json"
    try:
        saved = json.loads(conf.read_text("utf-8")).get("sync")
    except (OSError, ValueError, AttributeError):
        saved = None
    if saved:
        PROGRESS = Path(saved) / "progress.json"
    if new:
        old = load() if not saved or Path(saved).is_dir() else blank()
        target = None if new == "off" else Path(new).expanduser().resolve()
        if target and not target.is_dir():
            sys.exit("Δεν βρήκα τον φάκελο: %s" % target)
        PROGRESS = (target or DATA) / "progress.json"
        save(merge(load(), old))
        conf.write_text(json.dumps({"sync": str(target) if target else None}, ensure_ascii=False), "utf-8")
    elif saved and not Path(saved).is_dir():
        sys.exit("Δεν βρίσκω τον κοινό φάκελο της προόδου: %s\nΈλεγξε ότι τρέχει το πρόγραμμα συγχρονισμού, ή γύρνα σε τοπική "
                 "πρόοδο με: python3 app.py --sync off" % saved)


def today():
    return date.today().isoformat()


def get_help(s, pid):
    """Η βοήθεια μετράει για τη μέρα που τη ζήτησες. Αύριο ξεκινάς καθαρός."""
    h = s["help"].get(pid)
    if not h or h["day"] != today():
        h = s["help"][pid] = {"day": today(), "hints": 0, "solution": False}
    return h


def streak(s):
    days = {d for d, n in s["days"].items() if n}
    d, n = date.today(), 0
    if d.isoformat() not in days:
        d -= timedelta(days=1)
    while d.isoformat() in days:
        n += 1
        d -= timedelta(days=1)
    return n


CUPS = [
    ("first", "Πρώτη σέντρα", "Λύσε την πρώτη σου άσκηση", lambda s: len(s["solved"]) >= 1),
    ("page", "Γεμάτη σελίδα", "Συμπλήρωσε και τα 5 αυτοκόλλητα μιας ομάδας", lambda s: full_pages(s) >= 1),
    ("clean5", "Καθαρό παιχνίδι", "5 σερί λύσεις χωρίς βοήθεια", lambda s: s["bestClean"] >= 5),
    ("streak3", "Τρία στα τρία", "Λύσε κάτι 3 μέρες σερί", lambda s: streak(s) >= 3),
    ("streak7", "Αήττητη εβδομάδα", "Λύσε κάτι 7 μέρες σερί", lambda s: streak(s) >= 7),
    ("review10", "Γερή μνήμη", "Κάνε 10 επαναλήψεις", lambda s: s["reviews"] >= 10),
    ("half", "Ημίχρονο", "Κόλλησε 25 αυτοκόλλητα", lambda s: len(s["solved"]) >= 25),
    ("all", "Πρωταθλητής", "Γέμισε όλο το άλμπουμ", lambda s: len(s["solved"]) >= len(PROBLEMS)),
]


def full_pages(s):
    return sum(all(p["id"] in s["solved"] for p in PROBLEMS if p["level"] == l["n"]) for l in LEVELS)


def xp_of(s):
    return s["bonus"] + sum(round(BY_ID[i]["points"] * SHARE[v["stars"]]) for i, v in s["solved"].items() if i in BY_ID)


def rank_of(xp):
    n = max(i for i, r in enumerate(RANKS) if xp >= r[0])
    nxt = RANKS[n + 1] if n + 1 < len(RANKS) else None
    return {"name": RANKS[n][1], "from": RANKS[n][0], "next": nxt and nxt[1], "at": nxt and nxt[0]}


def state_json(s):
    xp, t = xp_of(s), today()
    return {
        "solved": s["solved"], "xp": xp, "rank": rank_of(xp), "streak": streak(s), "days": s["days"],
        "reviews": s["reviews"], "today": t,
        "due": sorted((i for i, v in s["solved"].items() if i in BY_ID and v["due"] <= t),
                      key=lambda i: s["solved"][i]["due"]),
        "cups": [{"id": c[0], "name": c[1], "how": c[2], "won": s["cups"].get(c[0])} for c in CUPS],
    }


def record_solve(s, p, sql):
    t, h = today(), get_help(s, p["id"])
    stars = 1 if h["solution"] or h["hints"] >= 3 else 2 if h["hints"] else 3
    before_xp, before_rank = xp_of(s), rank_of(xp_of(s))["name"]
    old = s["solved"].get(p["id"])
    review = bool(old and old["due"] <= t)
    if old is None:
        stage = 1 if stars == 3 else 0
        s["solved"][p["id"]] = {"stars": stars, "stage": stage, "first": t, "sql": sql,
                                "due": (date.today() + timedelta(days=GAPS[stage])).isoformat()}
    else:
        old["stars"] = max(old["stars"], stars)
        old["sql"] = sql
        if review:
            old["stage"] = min(old["stage"] + 1, len(GAPS) - 1) if stars == 3 else 0
            old["due"] = (date.today() + timedelta(days=GAPS[old["stage"]])).isoformat()
            s["reviews"] += 1
            s["bonus"] += 3
    if old is None or review:
        s["clean"] = s["clean"] + 1 if stars == 3 else 0
        s["bestClean"] = max(s["bestClean"], s["clean"])
        s["days"][t] = s["days"].get(t, 0) + 1
    won = []
    for cid, name, how, test in CUPS:
        if cid not in s["cups"] and test(s):
            s["cups"][cid] = t
            won.append({"name": name, "how": how})
    xp = xp_of(s)
    page = [q["id"] for q in PROBLEMS if q["level"] == p["level"]]
    return {"stars": stars, "gained": xp - before_xp, "isNew": old is None, "review": review, "cups": won,
            "rankUp": rank_of(xp)["name"] if rank_of(xp)["name"] != before_rank else None,
            "pageDone": old is None and all(i in s["solved"] for i in page), "due": s["solved"][p["id"]]["due"]}


# ───────────────────────── API ─────────────────────────


def stickers():
    """Κάθε level έχει μία ομάδα και κάθε άσκηση έναν παίκτη της."""
    con = sqlite3.connect(DBS["main"].as_uri() + "?mode=ro", uri=True)
    out = {}
    for l in LEVELS:
        squad = con.execute("""
            SELECT p.player_id, p.name, p.position, p.nationality, p.market_value, p.birth_date,
                   COUNT(s.shot_id), COALESCE(SUM(s.is_goal), 0)
            FROM players p LEFT JOIN shots s ON s.player_id = p.player_id
            WHERE p.team_id = ? GROUP BY p.player_id ORDER BY p.player_id""", (l["n"],)).fetchall()
        picks = [squad[0], squad[2], squad[6], squad[9], squad[11]]
        for p, q in zip([p for p in PROBLEMS if p["level"] == l["n"]], picks):
            out[p["id"]] = dict(zip(("id", "name", "position", "nationality", "value", "born", "shots", "goals"), q))
    con.close()
    return out


def public(p):
    cols, rows = execute(p["solution"])
    return dict({k: p[k] for k in ("id", "level", "n", "title", "prompt", "points", "ordered")},
                columns=cols, sample=rows[:3], total=len(rows), hintCount=len(p["hints"]))


def api_boot(_):
    with LOCK:
        s = load()
        helped = {p["id"]: get_help(s, p["id"]) for p in PROBLEMS}
        return {"levels": LEVELS, "problems": PUBLIC, "schema": SCHEMA_CACHE, "stickers": STICKERS,
                "teams": [t[0] for t in seed.TEAMS], "sqlite": sqlite3.sqlite_version, "state": state_json(s),
                "synced": str(PROGRESS.parent) if PROGRESS.parent != DATA else None,
                "help": {i: {"hints": BY_ID[i]["hints"][:h["hints"]], "solution": h["solution"] and BY_ID[i]["solution"]}
                         for i, h in helped.items() if h["hints"] or h["solution"]}}


def api_run(b):
    t = time.perf_counter()
    cols, rows = execute(b["sql"])
    return dict(result_json(cols, rows), ms=round((time.perf_counter() - t) * 1000, 1))


def api_submit(b):
    p = BY_ID[b["id"]]
    (cols, rows), diff = grade(p, b["sql"])
    out = {"ok": diff is None, "diff": diff, "result": result_json(cols, rows)}
    if diff is None:
        with LOCK:
            s = load()
            out["reward"] = record_solve(s, p, b["sql"])
            save(s)
            out["state"] = state_json(s)
        out["why"], out["solution"] = p["why"], p["solution"]
    return out


def api_hint(b):
    p = BY_ID[b["id"]]
    with LOCK:
        s = load()
        h = get_help(s, p["id"])
        h["hints"] = min(h["hints"] + 1, len(p["hints"]))
        save(s)
        return {"hints": p["hints"][:h["hints"]]}


def api_solution(b):
    p = BY_ID[b["id"]]
    with LOCK:
        s = load()
        get_help(s, p["id"])["solution"] = True
        save(s)
    return {"solution": p["solution"], "why": p["why"]}


def api_reset(_):
    with LOCK:
        if PROGRESS.exists():
            PROGRESS.replace(PROGRESS.with_name("progress-%s.json" % time.strftime("%Y%m%d-%H%M%S")))
        return {"state": state_json(blank())}


def api_export(_):
    with LOCK:
        return load()


def api_import(b):
    new = tidy(b.get("progress"))
    with LOCK:
        s = load()
        before = len(s["solved"])
        if PROGRESS.exists():  # κρατάμε το προηγούμενο, για παν ενδεχόμενο
            PROGRESS.with_name("progress-before-import.json").write_text(PROGRESS.read_text("utf-8"), "utf-8")
        s = merge(s, new)
        save(s)
        return {"added": len(s["solved"]) - before, "total": len(s["solved"])}


POST = {"/api/export": api_export, "/api/import": api_import, "/api/boot": api_boot, "/api/run": api_run, "/api/submit": api_submit, "/api/hint": api_hint,
        "/api/solution": api_solution, "/api/xray": lambda b: xray(b["sql"]), "/api/reset": api_reset}
MIME = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8"}


class Handler(BaseHTTPRequestHandler):
    server_version = "SQLAlbum"

    def log_message(self, *a):
        pass

    def reply(self, code, body, mime="application/json; charset=utf-8"):
        self.send_response(code)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    def local(self):
        """Δεχόμαστε μόνο αιτήματα από τη δική μας σελίδα."""
        host = self.headers.get("Host", "").rsplit(":", 1)[0]
        origin = self.headers.get("Origin")
        return host in ("localhost", "127.0.0.1") and (not origin or origin == "http://" + self.headers["Host"])

    def do_GET(self):
        if not self.local():
            return self.reply(403, b"{}")
        rel = self.path.split("?")[0].lstrip("/") or "index.html"
        f = (STATIC / rel).resolve()
        if STATIC not in f.parents or not f.is_file():
            return self.reply(404, b"404", "text/plain")
        self.reply(200, f.read_bytes(), MIME.get(f.suffix, "application/octet-stream"))

    def do_POST(self):
        fn = POST.get(self.path)
        if not self.local() or not fn or "application/json" not in self.headers.get("Content-Type", ""):
            return self.reply(403, b"{}")
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
            out = fn(body)
        except QueryError as e:
            out = {"error": str(e)}
        except (KeyError, ValueError, AttributeError):
            return self.reply(400, b"{}")
        self.reply(200, json.dumps(out, ensure_ascii=False).encode("utf-8"))


SCHEMA_CACHE, PUBLIC, STICKERS = [], [], {}


def setup():
    DBS.update(seed.ensure(DATA))
    SCHEMA_CACHE[:] = schema()
    PUBLIC[:] = [public(p) for p in PROBLEMS]
    STICKERS.update(stickers())


def main():
    ap = argparse.ArgumentParser(description="SQL Άλμπουμ")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--sync", metavar="ΦΑΚΕΛΟΣ", help="κράτα την πρόοδο σε κοινό φάκελο (OneDrive, iCloud κ.λπ.), ή off για τοπικά")
    a = ap.parse_args()
    if sqlite3.sqlite_version_info < (3, 28):
        sys.exit("Η Python σου έχει παλιά SQLite (%s). Βάλε νεότερη Python από το python.org." % sqlite3.sqlite_version)
    setup()
    use_folder(a.sync)
    server = None
    for port in range(a.port, a.port + 20):
        try:
            server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
            break
        except OSError:
            continue
    if server is None:
        sys.exit("Δεν βρήκα ελεύθερη θύρα. Δοκίμασε: python3 app.py --port 9000")
    server.daemon_threads = True
    url = "http://localhost:%d" % server.server_port
    print("\n  Πρόοδος: %s" % PROGRESS)
    print("  SQL Άλμπουμ: %s\n  Για να σταματήσει: Ctrl+C\n" % url, flush=True)
    if not a.no_browser:
        threading.Timer(0.5, webbrowser.open, (url,)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  Τα λέμε αύριο.")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    main()
