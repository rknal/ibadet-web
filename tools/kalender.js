// Erzeugt die Abo-Kalender mit Fasten-Erinnerungen: node tools/kalender.js (nach Änderungen an Fast oder Hijri in core.js)
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
global.localStorage = { getItem: () => null, setItem() {} };
const { D, Fast, Hijri } = new Function(fs.readFileSync(path.join(root, 'core.js'), 'utf8') + ';return { D, Fast, Hijri };')();
const esc = s => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,');
// Zeilen auf höchstens 75 Bytes falten, ohne Zeichen zu zerschneiden
const fold = s => { let out = '', n = 0; for (const c of s) { const b = Buffer.byteLength(c); if (n + b > 74) { out += '\r\n '; n = 1; } out += c; n += b; } return out; };
const day = d => D.str(d).replace(/-/g, '');
const LEN = { zilhicce: 9, asure: 2, biz: 3 };
for (const lang of ['de', 'tr']) for (const lead of ['1', '2', '12', '3']) for (const mt of [0, 1]) {
  const de = lang === 'de', L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ibadet Defteri//Fasten//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + (de ? 'Fastentage' : 'Oruç günleri'), 'REFRESH-INTERVAL;VALUE=DURATION:P7D', 'X-PUBLISHED-TTL:P7D'];
  for (let d = D.utc(2026, 12, 23); d.getUTCFullYear() < 2037; d = D.add(d, 1)) for (const id of Fast.startsOn(d)) {
    if (id === 'mt' && !mt) continue;
    const k = Fast.KINDS.find(x => x.id === id), title = (de ? 'Fasten: ' : 'Oruç: ') + (de ? k.de : k.tr);
    const len = id === 'biz' && Hijri.of(d)[1] === 12 ? 2 : LEN[id] || 1; // Zilhicce: nur 14. und 15.
    const hint = id === 'ramazan' ? '' : de ? ' Du kannst an diesem Tag auch Kaza fasten (Niyet dann nur auf Kaza).' : ' Bu gün kaza orucu da tutabilirsin (niyet yalnız kazaya).';
    L.push('BEGIN:VEVENT', `UID:fasten-${id}-${day(d)}@ibadet-defteri`, 'DTSTAMP:20261223T000000Z', 'DTSTART;VALUE=DATE:' + day(d), 'DTEND;VALUE=DATE:' + day(D.add(d, len)), 'SUMMARY:' + esc(title), 'DESCRIPTION:' + esc((de ? k.textDe : k.textTr) + ' (' + k.src + ')' + hint), 'TRANSP:TRANSPARENT');
    for (const n of lead) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(title), `TRIGGER:-PT${24 * n - 18}H`, 'END:VALARM'); // 18 Uhr, n Tage vorher
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR'); fs.writeFileSync(path.join(root, 'kalender', `fasten-${lang}-${lead}${mt ? '-mt' : ''}.ics`), L.map(fold).join('\r\n') + '\r\n');
}
