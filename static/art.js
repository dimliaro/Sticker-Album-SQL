// Σχέδια: χρώματα ομάδων, σήματα, αυτοκόλλητα, κύπελλα. Όλα φτιάχνονται με κώδικα.
const KITS = [null,
  {c:'#1f4fa8',i:'#fff',b:'#f5d547',p:'half'}, {c:'#7a2233',i:'#fff',b:'#f0e7da',p:'hoops'},
  {c:'#f0b323',i:'#1a2660',b:'#1a2660',p:'stripes'}, {c:'#c2312b',i:'#fff',b:'#ffffff',p:'sash'},
  {c:'#1c6b45',i:'#fff',b:'#d9ef9f',p:'plain'}, {c:'#0d7685',i:'#fff',b:'#ffffff',p:'hoops'},
  {c:'#4a4f5c',i:'#fff',b:'#ff9d3c',p:'half'}, {c:'#6a4bb0',i:'#fff',b:'#f7c6e0',p:'stripes'},
  {c:'#e07a24',i:'#1a2660',b:'#1a2660',p:'sash'}, {c:'#1a2660',i:'#fff',b:'#ffc82c',p:'plain'}];
const teamVars = n => `--c:${KITS[n].c};--ci:${KITS[n].i}`;
const POS = {GK:'Τερματοφύλακας', DF:'Αμυντικός', MF:'Μέσος', FW:'Επιθετικός'};
const NAT = {Greece:'Ελλάδα', Serbia:'Σερβία', Portugal:'Πορτογαλία', Brazil:'Βραζιλία', Nigeria:'Νιγηρία', Spain:'Ισπανία', Sweden:'Σουηδία'};

function pattern(k, x, y, w, h) {
  const r = (a,b,c,d) => `<rect x="${a}" y="${b}" width="${c}" height="${d}" fill="${k.b}"/>`;
  if (k.p === 'stripes') return [1,3,5].map(i => r(x+i*w/7, y, w/7, h)).join('');
  if (k.p === 'hoops') return [1,3,5].map(i => r(x, y+i*h/7, w, h/7)).join('');
  if (k.p === 'half') return r(x+w/2, y, w/2, h);
  if (k.p === 'sash') return `<path d="M${x} ${y}h${w*.24}L${x+w} ${y+h*.8}v${h*.2}h${-w*.2}L${x} ${y+h*.22}z" fill="${k.b}"/>`;
  return r(x, y+h*.42, w, h*.16);
}
let uid = 0;
function crest(n, name) {
  const k = KITS[n], id = 'c' + (++uid);
  return `<svg viewBox="0 0 60 70" aria-hidden="true"><clipPath id="${id}"><path d="M5 5h50v32c0 15-13 23-25 28C18 60 5 52 5 37z"/></clipPath>
  <path d="M2 2h56v35c0 17-14 26-28 31C16 63 2 54 2 37z" fill="#fff"/><g clip-path="url(#${id})"><rect width="60" height="70" fill="${k.c}"/>${pattern(k,5,5,50,60)}</g>
  <circle cx="30" cy="31" r="14" fill="#fff"/><text x="30" y="39" text-anchor="middle" style="font:800 23px SofiaX;fill:#1a2660">${name[0]}</text></svg>`;
}
function face(p, n) {
  const k = KITS[n], s = p.id * 7919 + 13, at = (a, d) => a[Math.floor(s / d) % a.length], id = 'f' + (++uid);
  const skin = at(['#f2c9a5','#d99f72','#a86d45','#7a4a2d','#e8b58c','#c4875a'], 3);
  const hair = at(['#2a1d18','#5b3520','#16161c','#b07a35','#3f2a20','#8a4a24'], 11);
  const cut = at([
    `<path d="M66 82c-3-34 12-46 34-46s37 12 34 46c-4-14-8-20-12-22-14 5-32 5-44 0-4 2-8 8-12 22z"/>`,
    `<path d="M68 76c-2-26 12-38 32-38s34 12 32 38c-3-9-6-14-9-16-15-3-31-3-46 0-3 2-6 7-9 16z"/>`,
    `<circle cx="74" cy="58" r="13"/><circle cx="88" cy="46" r="14"/><circle cx="104" cy="43" r="14"/><circle cx="119" cy="50" r="13"/><circle cx="128" cy="64" r="10"/><path d="M74 58h52v8H74z"/>`,
    `<path d="M67 84c-6-40 16-52 42-46 22 2 30 18 24 46-2-14-6-22-14-26-12 6-34 4-42-2-6 6-8 16-10 28z"/>`,
    `<path d="M64 112c-8-50 8-76 36-76s44 26 36 76l-8 2c4-30 0-46-6-54-14 6-30 6-44 0-6 8-10 24-6 54z"/>`,
    ``], 5);
  const beard = at(['', '', `<path d="M69 96c2 30 16 40 31 40s29-10 31-40c-4 12-9 16-14 17-10-5-24-5-34 0-5-1-10-5-14-17z" fill="${hair}"/>`, `<path d="M86 112c6-5 22-5 28 0l-2 4c-7-3-17-3-24 0z" fill="${hair}"/>`], 17);
  const mouth = at(['M90 119q10 8 20 0','M91 120h18','M90 118q10 5 20 0'], 23);
  const gk = p.position === 'GK';
  return `<svg viewBox="0 0 200 250" role="img" aria-label="${p.name}"><clipPath id="${id}"><path d="M18 212c0-38 24-50 60-56h44c36 6 60 18 60 56z"/></clipPath>
  <rect width="200" height="250" fill="${k.b==='#ffffff'?'#e8eef7':k.b}"/><path d="M0 250V120L200 30v220z" fill="${k.c}"/>
  <g clip-path="url(#${id})"><rect y="150" width="200" height="70" fill="${gk?'#3a4250':k.c}"/>${gk?'<path d="M0 176h200v12H0z" fill="#9be7b4"/>':pattern(k,18,152,164,60)}</g>
  <path d="M18 212c0-38 24-50 60-56h44c36 6 60 18 60 56" fill="none" stroke="#fff" stroke-width="3"/>
  <path d="M84 126h32v32c-8 10-24 10-32 0z" fill="${skin}"/><path d="M84 138c8 8 24 8 32 0v8c-9 7-23 7-32 0z" fill="#0002"/>
  <circle cx="67" cy="92" r="7" fill="${skin}"/><circle cx="133" cy="92" r="7" fill="${skin}"/><path d="M68 80c0-24 12-36 32-36s32 12 32 36c0 34-12 54-32 54S68 114 68 80z" fill="${skin}"/>
  ${beard}<g fill="${hair}">${cut}</g><g fill="${hair}"><rect x="78" y="80" width="15" height="3.6" rx="1.8"/><rect x="107" y="80" width="15" height="3.6" rx="1.8"/></g>
  <g fill="#1c1c22"><circle cx="86" cy="91" r="3.2"/><circle cx="114" cy="91" r="3.2"/></g><path d="M100 92l-4 13h7" fill="none" stroke="#0005" stroke-width="2.2"/><path d="${mouth}" fill="none" stroke="#5a2320" stroke-width="2.8" stroke-linecap="round"/>
  <rect y="206" width="200" height="44" fill="#fff"/><text x="10" y="236" textLength="${Math.min(150, p.name.length*10.5)}" lengthAdjust="spacingAndGlyphs" style="font:800 25px SofiaX;fill:#1a2660">${p.name}</text>
  <text x="190" y="236" text-anchor="end" style="font:800 21px SofiaX;fill:#53608f">${p.position}</text></svg>`;
}
const sticker = (p, n, stars) => `<span class="card${stars === 3 ? ' foil' : ''}">${face(p, n)}</span>`;
const ghost = `<svg viewBox="0 0 200 250" aria-hidden="true"><path d="M100 60c20 0 32 14 32 38s-12 46-32 46-32-22-32-46 12-38 32-38zM18 250c0-48 24-70 60-78h44c36 8 60 30 60 78z" fill="#dbe7f3"/></svg>`;
const cup = won => { const c = won ? '#ffc82c' : '#d5dfeb', d = won ? '#1a2660' : '#a9b9cc';
  return `<svg viewBox="0 0 48 56" aria-hidden="true"><path d="M11 9H3c0 12 5 18 12 18M37 9h8c0 12-5 18-12 18" fill="none" stroke="${c}" stroke-width="4"/><path d="M10 3h28v14c0 12-6 19-14 19S10 29 10 17z" fill="${c}"/><path d="M21 35h6v8h-6z" fill="${c}"/><path d="M11 43h26v9H11z" fill="${d}"/></svg>`; };
