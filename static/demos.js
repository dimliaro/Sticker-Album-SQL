// Δύο διαδραστικά σχήματα θεωρίας: JOIN και window functions.
function joinDemo(el) {
  const L = [['Nikos',1],['Rui',2],['Emil',2],['Tunde','NULL']], R = [[1,'Aetos'],[2,'Thyella'],[3,'Faros']];
  const say = {
    INNER: 'Μένουν μόνο τα ζευγάρια. Ο Tunde δεν έχει ομάδα και η Faros δεν έχει παίκτη, άρα λείπουν και οι δύο.',
    LEFT: 'Μένουν όλοι οι παίκτες. Ο Tunde δεν βρήκε ομάδα και παίρνει NULL.',
    RIGHT: 'Μένουν όλες οι ομάδες. Η Faros δεν έχει παίκτη και παίρνει NULL. Στην πράξη οι περισσότεροι αλλάζουν τη σειρά των πινάκων και γράφουν LEFT.',
    FULL: 'Μένουν όλοι από τις δύο πλευρές, με NULL όπου λείπει το ταίρι.'};
  let kind = 'INNER';
  const box = (x,y,w,t,on) => `<rect x="${x}" y="${y}" width="${w}" height="30" rx="3" fill="${on?'#fff':'#eef1f6'}" stroke="${on?'#1a2660':'#c3cede'}" stroke-width="1.6"/><text x="${x+10}" y="${y+20}" style="${on?'':'fill:#7c86a5;text-decoration:line-through'}${t==='NULL'?';font-style:italic':''}">${t}</text>`;
  const draw = () => {
    const keepL = kind==='LEFT'||kind==='FULL', keepR = kind==='RIGHT'||kind==='FULL', out = []; let s = '';
    const head = (x,t) => `<text x="${x}" y="18" style="font-weight:700">${t}</text>`;
    s += head(4,'players')+head(290,'teams')+head(560,'αποτέλεσμα');
    L.forEach(([n,t],i) => { const j = R.findIndex(r=>r[0]===t), y=30+i*40, on=j>=0||keepL;
      s += box(4,y,90,n,on)+box(98,y,62,String(t),on);
      if (j>=0) { s += `<path d="M162 ${y+15}C225 ${y+15} 225 ${45+j*40} 288 ${45+j*40}" fill="none" stroke="#137a4b" stroke-width="3"/>`; out.push([n,R[j][1]]); }
      else if (keepL) out.push([n,'NULL']); });
    R.forEach(([t,n],i) => { const on = L.some(l=>l[1]===t)||keepR; s += box(290,30+i*40,40,String(t),on)+box(334,30+i*40,100,n,on); if (!L.some(l=>l[1]===t)&&keepR) out.push(['NULL',n]); });
    s += `<path d="M465 100h60m-13-9 13 9-13 9" fill="none" stroke="#1a2660" stroke-width="3"/>`;
    out.forEach(([a,b],i) => s += box(560,30+i*36,90,a,true)+box(654,30+i*36,100,b,true));
    el.innerHTML = `<h2>Δοκίμασε τα είδη του JOIN</h2><div class="seg">${Object.keys(say).map(k=>`<button aria-pressed="${k===kind}" data-k="${k}">${k} JOIN</button>`).join('')}</div>
      <div class="scroll"><svg viewBox="0 0 760 215" style="min-width:640px" role="img" aria-label="Παίκτες και ομάδες με ${kind} JOIN">${s}</svg></div><p aria-live="polite">${say[kind]}</p>`;
    el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { kind = b.dataset.k; draw(); el.querySelector(`[data-k=${kind}]`).focus(); });
  };
  draw();
}
function windowDemo(el) {
  const D = [['A','Nikos',9],['A','Rui',7],['A','Emil',7],['A','Luka',5],['B','Tunde',8],['B','Caio',6],['B','Iker',2]];
  const F = {
    'ROW_NUMBER()': (p,i) => i+1, 'RANK()': (p,i) => p.findIndex(r=>r[2]===p[i][2])+1,
    'DENSE_RANK()': (p,i) => new Set(p.slice(0,i+1).map(r=>r[2])).size,
    'SUM(goals)': (p,i) => p.slice(0,i+1).reduce((a,r)=>a+r[2],0), 'LAG(goals)': (p,i) => i ? p[i-1][2] : 'NULL'};
  let fn = 'ROW_NUMBER()', part = true, cur = 2;
  const draw = focus => {
    const P = r => part ? D.filter(q=>q[0]===r[0]) : [...D].sort((a,b)=>b[2]-a[2]);
    const rows = part ? D : P(D[0]), me = rows[cur], win = P(me), at = win.indexOf(me);
    const used = fn==='LAG(goals)' ? win.slice(Math.max(0,at-1),at) : win.slice(0,at+1);
    el.innerHTML = `<h2>Τι βλέπει το παράθυρο</h2><div class="seg">${Object.keys(F).map(k=>`<button aria-pressed="${k===fn}" data-f="${k}">${k}</button>`).join('')}</div>
      <div class="seg"><button aria-pressed="${part}" data-p="1">με PARTITION BY team</button><button aria-pressed="${!part}" data-p="">χωρίς</button></div>
      <pre>${fn} OVER (${part?'PARTITION BY team ':''}ORDER BY goals DESC${fn==='SUM(goals)'?' ROWS UNBOUNDED PRECEDING':''})</pre>
      <div class="scroll"><table><thead><tr><th>γραμμή</th><th>team</th><th>name</th><th>goals</th><th>${fn}</th></tr></thead><tbody>${rows.map((r,i)=>{
        const p=P(r), v=F[fn](p,p.indexOf(r)), bg = r===me?'#ffc82c':used.includes(r)?'#ffe9a6':win.includes(r)?'#edf4fb':'#fff';
        return `<tr style="background:${bg}"><td><button class="link" data-r="${i}" aria-label="Δείξε τη γραμμή ${i+1}">${i+1}</button></td><td>${r[0]}</td><td>${r[1]}</td><td class="num">${r[2]}</td><td class="num"><b>${v}</b></td></tr>`;}).join('')}</tbody></table></div>
      <p style="margin-top:.8rem" aria-live="polite">Διάλεξε γραμμή. Έντονο κίτρινο: η τρέχουσα. Ανοιχτό κίτρινο: οι γραμμές που χρησιμοποιεί μαζί της η συνάρτηση. Γαλάζιο: το υπόλοιπο παράθυρο.${part?' Στο λευκό δεν φτάνει ποτέ.':''}</p>`;
    el.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>{fn=b.dataset.f;draw(`[data-f="${fn}"]`)});
    el.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>{part=!!b.dataset.p;draw(`[data-p="${b.dataset.p}"]`)});
    el.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>{cur=+b.dataset.r;draw(`[data-r="${cur}"]`)});
    if (focus) el.querySelector(focus).focus();
  };
  draw();
}
const DEMOS = {join: joinDemo, window: windowDemo};
