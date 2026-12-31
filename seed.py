"""Φτιάχνει τις βάσεις της φανταστικής λίγκας (όλα τα ονόματα είναι επινοημένα).

Υπάρχουν δύο βάσεις με ίδιο σχήμα: η «main», που βλέπεις, και η «check»,
που χρησιμοποιείται μόνο στον έλεγχο, ώστε να μην περνάει μια λύση
με καρφωμένες τιμές.
"""
import random
import sqlite3
from datetime import date, timedelta
from pathlib import Path

VERSION = 1

SCHEMA = """
CREATE TABLE teams (
  team_id   INTEGER PRIMARY KEY,
  name      TEXT NOT NULL,
  city      TEXT NOT NULL,
  founded   INTEGER NOT NULL,
  stadium   TEXT NOT NULL,
  capacity  INTEGER NOT NULL
);
CREATE TABLE players (
  player_id    INTEGER PRIMARY KEY,
  name         TEXT NOT NULL,
  team_id      INTEGER REFERENCES teams(team_id),
  position     TEXT NOT NULL,
  birth_date   TEXT NOT NULL,
  nationality  TEXT NOT NULL,
  market_value INTEGER,
  mentor_id    INTEGER REFERENCES players(player_id)
);
CREATE TABLE matches (
  match_id     INTEGER PRIMARY KEY,
  matchday     INTEGER NOT NULL,
  match_date   TEXT NOT NULL,
  home_team_id INTEGER NOT NULL REFERENCES teams(team_id),
  away_team_id INTEGER NOT NULL REFERENCES teams(team_id),
  home_goals   INTEGER NOT NULL,
  away_goals   INTEGER NOT NULL,
  attendance   INTEGER
);
CREATE TABLE shots (
  shot_id   INTEGER PRIMARY KEY,
  match_id  INTEGER NOT NULL REFERENCES matches(match_id),
  player_id INTEGER NOT NULL REFERENCES players(player_id),
  minute    INTEGER NOT NULL,
  xg        REAL NOT NULL,
  is_goal   INTEGER NOT NULL,
  body_part TEXT NOT NULL
);
CREATE TABLE transfers (
  transfer_id   INTEGER PRIMARY KEY,
  player_id     INTEGER NOT NULL REFERENCES players(player_id),
  from_team_id  INTEGER REFERENCES teams(team_id),
  to_team_id    INTEGER NOT NULL REFERENCES teams(team_id),
  fee           INTEGER,
  transfer_date TEXT NOT NULL
);
CREATE TABLE _meta (version INTEGER);
"""

TEAMS = [
    ("Aetos Limani", "Limani", 1926, "Molos Arena"),
    ("Thyella Vouno", "Vouno", 1931, "Korifi Park"),
    ("Faros Akti", "Akti", 1948, "Fanari"),
    ("Ermis Stathmos", "Stathmos", 1919, "Grammi Stadium"),
    ("Kentavros Dasos", "Dasos", 1955, "Elato"),
    ("Nireas Kolpos", "Kolpos", 1962, "Vythos"),
    ("Titan Kastro", "Kastro", 1909, "Tichos Arena"),
    ("Iris Potamos", "Potamos", 1974, "Ochthi"),
    ("Orion Pedio", "Pedio", 1980, "Stachi Park"),
    ("Foinikas Nisi", "Nisi", 1937, "Ammos"),
    ("Kyklon Gefyra", "Gefyra", 1991, "Kamara"),
]

NAMES = {
    "Greece": ("Nikos Giorgos Petros Kostas Spyros Alexis Manos Stelios Thanos Iasonas".split(),
               "Papadas Kalogiros Verikas Mantzos Pavlidis Koronaios Petrakos Zafeiris Lambrou Dimakis Roussos Pikros".split()),
    "Serbia": ("Marko Nemanja Luka Stefan Dusan".split(), "Petrovac Ilic Jankovic Pavic Radovic Tomasic".split()),
    "Portugal": ("Tiago Rui Joao Diogo Nuno".split(), "Pereira Matias Lourenco Pinto Falcao Serra".split()),
    "Brazil": ("Caio Renan Danilo Igor Thales".split(), "Prado Moura Teles Pacheco Bastos Lira".split()),
    "Nigeria": ("Emeka Tunde Chidi Sola Kelechi".split(), "Okoro Adeyemi Peters Balogun Nwosu Eze".split()),
    "Spain": ("Pablo Sergio Iker Dani Hugo".split(), "Prieto Vidal Campos Rueda Molina Pardo".split()),
    "Sweden": ("Emil Axel Oskar Viktor Nils".split(), "Palm Lindqvist Berg Persson Holm Ekdal".split()),
}
WEIGHTS = [40, 11, 11, 11, 10, 9, 8]
SHAPE = ["GK"] + ["DF"] * 4 + ["MF"] * 4 + ["FW"] * 3


def build(path, seed):
    path = Path(path)
    if path.exists():
        path.unlink()
    r = random.Random(seed)
    con = sqlite3.connect(str(path))
    con.executescript(SCHEMA)

    caps = r.sample(range(42, 340), len(TEAMS))
    con.executemany("INSERT INTO teams VALUES (?,?,?,?,?,?)",
                    [(i + 1, *t, caps[i] * 100) for i, t in enumerate(TEAMS)])

    used, players = set(), []

    def new_name(nat):
        while True:
            n = r.choice(NAMES[nat][0]) + " " + r.choice(NAMES[nat][1])
            if n not in used:
                used.add(n)
                return n

    strength = {t: r.uniform(0.7, 1.35) for t in range(1, 12)}
    pid = 0
    for team in list(range(1, 12)) + [None]:
        squad = SHAPE if team else ["DF", "MF", "MF", "FW", "FW", "GK"]
        for pos in squad:
            pid += 1
            nat = r.choices(list(NAMES), WEIGHTS)[0]
            born = date(1990, 1, 1) + timedelta(days=r.randrange(365 * 17))
            base = {"GK": 1.4, "DF": 2.2, "MF": 3.4, "FW": 4.6}[pos] * (strength[team] if team else 0.4)
            value = int(base * r.lognormvariate(0, 0.65) * 20) * 50000
            if value == 0 or r.random() < 0.07:
                value = None
            players.append([pid, new_name(nat), team, pos, born.isoformat(), nat, value, None])
    for p in players:  # οι μικροί έχουν μέντορα έναν παλιότερο συμπαίκτη
        if p[2] and p[4] >= "2000" and r.random() < 0.8:
            older = [q[0] for q in players if q[2] == p[2] and q[4] < "1998"]
            if older:
                p[7] = r.choice(older)
    con.executemany("INSERT INTO players VALUES (?,?,?,?,?,?,?,?)",
                    [p[:7] + [None] for p in players])
    con.executemany("UPDATE players SET mentor_id=? WHERE player_id=?", [(p[7], p[0]) for p in players])

    # διπλό πρωτάθλημα 10 ομάδων· η 11η μόλις ανέβηκε και δεν έχει παίξει ακόμα
    ids = list(range(1, 11))
    r.shuffle(ids)
    rounds = []
    for k in range(9):
        pairs = [(ids[i], ids[9 - i]) for i in range(5)]
        rounds.append([(b, a) if (k + i) % 2 else (a, b) for i, (a, b) in enumerate(pairs)])
        ids = [ids[0], ids[-1]] + ids[1:-1]
    rounds += [[(b, a) for a, b in rd] for rd in rounds]

    finishing = {p[0]: r.uniform(0.6, 1.5) for p in players}
    weight = {"GK": 0, "DF": 1, "MF": 3, "FW": 7}
    mid = sid = 0
    shots, matches = [], []
    for md, rd in enumerate(rounds, 1):
        day = date(2025, 8, 23) + timedelta(days=7 * (md - 1))
        for h, a in rd:
            mid += 1
            score, events = [0, 0], []
            for side, t in enumerate((h, a)):
                squad = [p for p in players if p[2] == t and p[3] != "GK"]
                n = max(4, round(r.gauss(11, 3) * strength[t] * (1.12 if side == 0 else 0.92)))
                for _ in range(n):
                    p = r.choices(squad, [weight[q[3]] for q in squad])[0]
                    xg = round(min(0.85, 0.02 + r.betavariate(1.1, 7)), 2)
                    goal = int(r.random() < min(0.95, xg * finishing[p[0]]))
                    score[side] += goal
                    events.append((r.randint(1, 90), p[0], xg, goal,
                                   r.choices(["right", "left", "head"], [55, 27, 18])[0]))
            for minute, p, xg, goal, body in sorted(events):
                sid += 1
                shots.append((sid, mid, p, minute, xg, goal, body))
            att = None if r.random() < 0.05 else int(caps[h - 1] * 100 * r.uniform(0.35, 0.98))
            matches.append((mid, md, (day + timedelta(days=r.randint(0, 1))).isoformat(),
                            h, a, score[0], score[1], att))
    con.executemany("INSERT INTO matches VALUES (?,?,?,?,?,?,?,?)", matches)
    con.executemany("INSERT INTO shots VALUES (?,?,?,?,?,?,?)", shots)

    never_sell = {11, *r.sample(range(1, 11), 2)}
    sellers = [t for t in range(1, 11) if t not in never_sell]
    signed = r.sample([p for p in players if p[2]], 45)
    rows = []
    for i, p in enumerate(signed, 1):
        src = None if i <= 6 else sellers[i % len(sellers)]
        if src == p[2]:
            src = next(t for t in sellers if t != p[2])
        fee = None if src is None or r.random() < 0.2 else int((p[6] or 800000) * r.uniform(0.5, 1.3) / 50000) * 50000
        rows.append((i, p[0], src, p[2], fee, (date(2025, 6, 15) + timedelta(days=r.randrange(65))).isoformat()))
    con.executemany("INSERT INTO transfers VALUES (?,?,?,?,?,?)", rows)
    con.execute("INSERT INTO _meta VALUES (?)", (VERSION,))
    con.commit()
    con.close()


def ensure(folder):
    folder = Path(folder)
    folder.mkdir(exist_ok=True)
    out = {}
    for name, seed in (("main", 7), ("check", 2024)):
        path = folder / ("league_%s.db" % name)
        ok = False
        if path.exists():
            con = sqlite3.connect(str(path))
            try:
                ok = con.execute("SELECT version FROM _meta").fetchone()[0] == VERSION
            except (sqlite3.Error, TypeError):
                pass
            con.close()
        if not ok:
            build(path, seed)
        out[name] = path
    return out
