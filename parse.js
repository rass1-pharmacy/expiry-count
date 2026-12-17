// Date parser for OCR text on product packs. Shared by the page and the node test.
function parseDates(text, now) {
  now = now || new Date();
  const Y = now.getFullYear();
  const MON = {JAN:1,FEB:2,MAR:3,APR:4,MAY:5,JUN:6,JUL:7,AUG:8,SEP:9,SEPT:9,OCT:10,NOV:11,DEC:12};
  let t = ' ' + String(text || '').toUpperCase().replace(/[|\\]/g, '/').replace(/,/g, '.').replace(/[ \t]+/g, ' ') + ' ';
  // protect month names, then fix letters that OCR confuses with digits when they touch digits
  const monRe = /(JAN|FEB|MAR|APR|MAY|JUNE?|JULY?|AUG|SEPT?|OCT|NOV|DEC)[A-Z]*/g;
  const mons = [];
  t = t.replace(monRe, (m, a) => { mons.push(MON[a.slice(0, 3)] || MON[a]); return '§' + (mons.length - 1) + '§'; });
  const fix = {O:'0',Q:'0',D:'0',I:'1',L:'1',T:'1',S:'5',B:'8',Z:'2',G:'6'};
  for (let k = 0; k < 3; k++) t = t.replace(/(\d[\/.\-]?)([OQDILTSBZG])(?=[\d\/.\-])|([\/.\-])([OQDILTSBZG])(?=\d)/g,
    (m, a, b, c, d) => a !== undefined ? a + fix[b] : c + fix[d]);
  const cands = [];
  const ok = (m, y) => m >= 1 && m <= 12 && y >= Y - 4 && y <= Y + 9;
  const yr = s => { const n = +s; if (s.length === 2) return 2000 + n; if (n > Y + 9 && /^2[5-9]\d\d$/.test(s) && 2000 + n % 100 <= Y + 9) return 2000 + n % 100; return n; };
  const add = (idx, len, m, y, d, raw) => { if (ok(m, y)) cands.push({idx, len, m, y, d: d || 0, raw: raw.trim()}); };
  const used = [];
  const free = (i, l) => !used.some(([a, b]) => i < b && i + l > a);
  const run = (re, fn) => { let m; re.lastIndex = 0; while ((m = re.exec(t))) { if (free(m.index, m[0].length)) { const before = cands.length; fn(m); if (cands.length > before) used.push([m.index, m.index + m[0].length]); } } };
  // month names
  run(/(?:(\d{1,2})[\/.\- ]?)?§(\d+)§[\/.\- ]?(\d{4}|\d{2})(?!\d)/g, m => add(m.index, m[0].length, mons[+m[2]], yr(m[3]), m[1] ? +m[1] : 0, m[0]));
  // dd/mm/yyyy, dd/mm/yy
  run(/(?<!\d)(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})(?!\d)/g, m => {
    let d = +m[1], mo = +m[2];
    if (mo > 12 && d <= 12) { const x = d; d = mo; mo = x; }
    if (d <= 31) add(m.index, m[0].length, mo, yr(m[3]), d, m[0]);
  });
  // yyyy/mm(/dd)
  run(/(?<!\d)(2[0-9]\d{2})[\/.\-](\d{1,2})(?:[\/.\-](\d{1,2}))?(?!\d)/g, m => add(m.index, m[0].length, +m[2], yr(m[1]), m[3] ? +m[3] : 0, m[0]));
  // mm/yyyy
  run(/(?<!\d)(\d{1,2})[\/.\-](2[0-9]\d{2})(?!\d)/g, m => add(m.index, m[0].length, +m[1], yr(m[2]), 0, m[0]));
  // mm/yy
  run(/(?<![\d\/.\-])(\d{1,2})[\/.\-](\d{2})(?![\d\/.\-]*\d)/g, m => add(m.index, m[0].length, +m[1], yr(m[2]), 0, m[0]));
  // compact yyyymmdd / ddmmyyyy
  run(/(?<!\d)(20\d{2})(\d{2})(\d{2})(?!\d)/g, m => { if (+m[3] >= 1 && +m[3] <= 31) add(m.index, m[0].length, +m[2], +m[1], +m[3], m[0]); });
  run(/(?<!\d)(\d{2})(\d{2})(20\d{2})(?!\d)/g, m => { if (+m[1] >= 1 && +m[1] <= 31) add(m.index, m[0].length, +m[2], +m[3], +m[1], m[0]); });
  // compact yymmdd or mmyy only right after an expiry word
  run(/(?:EXP|EX|EXD|ED|USE BY|BB|BBE)[A-Z.: ]{0,4}(\d{2})(\d{2})(\d{2})?(?!\d)/g, m => {
    if (m[3]) add(m.index, m[0].length, +m[2], 2000 + +m[1], +m[3], m[0]);
    else add(m.index, m[0].length, +m[1], 2000 + +m[2], 0, m[0]);
  });
  for (const c of cands) {
    const back = t.slice(Math.max(0, c.idx - 16), c.idx + Math.min(c.len, 6));
    if (/(EXP|EXD|EXPIRY|EXPIRES|USE ?BY|USE BEFORE|BEST BEFORE|BB|BBE|\bED\b|\bE\b|\bEX\b)/.test(back)) c.k = 'exp';
    else if (/(MFG|MFD|MFC|MF\b|MANUF|PROD|PRD|PKD|\bMD\b|\bPD\b|\bP\b|\bM\b|DOM)/.test(back)) c.k = 'mfg';
    else c.k = '';
    c.raw = c.raw.replace(/§(\d+)§/g, (_, i) => Object.keys(MON).find(k => MON[k] === mons[+i] && k.length === 3));
  }
  const exp = cands.filter(c => c.k === 'exp');
  const any = cands.filter(c => c.k !== 'mfg');
  const later = (a, b) => (b.y * 12 + b.m) - (a.y * 12 + a.m);
  let best = exp[0] || any.sort(later)[0] || null;
  return {best, all: cands, onlyMfg: !best && cands.length > 0};
}
if (typeof module !== 'undefined') module.exports = {parseDates};
