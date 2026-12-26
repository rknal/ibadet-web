/* İbadet Defteri – Web: Kern (Speicher, Zeit, Gebetszeiten, Hijri, Kaza). Gleiche Schlüssel und Sicherungsformat wie die Android-App. */
'use strict';

// ---------- Speicher (kompatibel zum Backup-Format der Android-App) ----------
const Store = (() => {
  const KEY = 'ibadet_prefs';
  let m = {};
  try { m = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { m = {}; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (e) {} };
  const get = (k, d) => (m[k] ? m[k].v : d);
  return {
    get, has: k => !!m[k],
    set(k, v, t) { m[k] = { t: t || (typeof v === 'boolean' ? 'b' : typeof v === 'number' ? (Number.isInteger(v) ? 'i' : 'f') : 's'), v }; save(); },
    remove(k) { delete m[k]; save(); },
    exportJson() { return JSON.stringify({ app: 'ibadet-defteri', format: 1, created: new Date().toISOString(), prefs: m }, null, 1); },
    importJson(txt) {
      let root; try { root = JSON.parse(txt.replace(/^[﻿\s]+/, '')); } catch (e) { return -1; }
      if (!root || root.app !== 'ibadet-defteri' || !root.prefs) return -1;
      if (root.prefs.kaza_days && !root.prefs.kaza_det) delete m.kaza_det; // alte Sicherung: Verlauf neu aufbauen
      let n = 0; for (const k of Object.keys(root.prefs)) { const e = root.prefs[k]; if (e && 't' in e && 'v' in e) { m[k] = e; n++; } }
      save(); return n;
    }
  };
})();

// ---------- Datum ----------
const D = {
  utc: (y, mo, d) => new Date(Date.UTC(y, mo - 1, d, 12)),
  parse(s) { const [y, m, d] = s.split('-').map(Number); return D.utc(y, m, d); },
  str(dt) { return dt.getUTCFullYear() + '-' + String(dt.getUTCMonth() + 1).padStart(2, '0') + '-' + String(dt.getUTCDate()).padStart(2, '0'); },
  add(dt, n) { return new Date(dt.getTime() + n * 86400000); },
  diff: (a, b) => Math.round((b - a) / 86400000),
  dow: dt => dt.getUTCDay(), // 0 = Sonntag
  nowIn(zone) {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date());
    const g = t => +p.find(x => x.type === t).value;
    return { date: D.utc(g('year'), g('month'), g('day')), sec: g('hour') * 3600 + g('minute') * 60 + g('second') };
  },
  // Zeitzonen-Offset am Mittag dieses Tages (oder genau jetzt)
  offsetHours(zone, dt) { return D.offsetAt(zone, new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate(), 12))); },
  offsetAt(zone, at) {
    const t = new Date(Math.floor(at.getTime() / 60000) * 60000);
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t);
    const g = k => +p.find(x => x.type === k).value;
    return (Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute')) - t.getTime()) / 3600000;
  }
};

// ---------- Hijri (Monatsanfänge wie Diyanet, Tabelle 1440–1500 H; sonst Umm al-Qura) ----------
const MONTHS_TR = ['Muharrem', 'Safer', 'Rebiülevvel', 'Rebiülahir', 'Cemaziyelevvel', 'Cemaziyelahir', 'Recep', 'Şaban', 'Ramazan', 'Şevval', 'Zilkade', 'Zilhicce'];
const Hijri = (() => {
  let f; try { f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: 'UTC', day: 'numeric', month: 'numeric', year: 'numeric' }); } catch (e) { f = null; }
  const cache = new Map();
  // Je Monat ein Zeichen: 1 = 30 Tage, 0 = 29 (identisch mit HijriTable.kt der Android-App).
  const BITS = '010111010100101011011010010101011010101010101011010101010101011010101001011101010100101101110010' +
    '010101110101001010110110100101010111010010101011011001010101011010101010101011010101001011011010' +
    '100101011101010010101110101001001110110100100110110110010101010110101010011010110101010010110110' +
    '101001010111010100011011011010010101011101001001101101010100101101101010100110110101010010110110' +
    '101001010110110101001010110110100101010111010010010111101001001011101010100101101101010010101101' +
    '101010010101101101001010101101101001001110110100010110111010001010111010101001011011010100101011' +
    '011010010101011101010010101101011001010101101100101001101101100100101101110010010101110101001010' +
    '111010100101011011010010101011010101010101010111001010010111';
  const starts = [Date.UTC(2018, 8, 11) / 86400000];
  for (const b of BITS) starts.push(starts[starts.length - 1] + (b === '1' ? 30 : 29));
  const table = dt => {
    const e = Math.floor(dt.getTime() / 86400000);
    if (e < starts[0] || e >= starts[starts.length - 1]) return null;
    let lo = 0, hi = starts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (starts[m] <= e) lo = m; else hi = m; }
    return [e - starts[lo] + 1, lo % 12 + 1, 1440 + Math.floor(lo / 12)];
  };
  const of = dt => {
    const k = dt.getTime(); if (cache.has(k)) return cache.get(k);
    let r = table(dt) || [0, 0, 0];
    if (!r[1] && f) { const p = f.formatToParts(dt); const g = t => parseInt(p.find(x => x.type === t).value, 10); r = [g('day'), g('month'), g('year')]; }
    cache.set(k, r); return r;
  };
  return { of, label(dt) { const [d, m, y] = of(dt); return m ? d + ' ' + MONTHS_TR[m - 1] + ' ' + y : ''; } };
})();

// ---------- Gebetszeiten (Port von PrayerCalc.kt) ----------
const Calc = (() => {
  const PROFILES = {
    tr: { fajr: 18, isha: 17, hlF: null, hlI: null, aS: -7, aD: 5, aA: 4, aM: 7 },
    eu: { fajr: 18, isha: 16, hlF: 0.204, hlI: 0.184, aS: -7, aD: 5, aA: 4, aM: 7 },
    mwl: { fajr: 18, isha: 17, hlF: null, hlI: null, aS: 0, aD: 0, aA: 0, aM: 0 },
    isna: { fajr: 15, isha: 15, hlF: null, hlI: null, aS: 0, aD: 0, aA: 0, aM: 0 },
    karachi: { fajr: 18, isha: 18, hlF: null, hlI: null, aS: 0, aD: 0, aA: 0, aM: 0 },
    egypt: { fajr: 19.5, isha: 17.5, hlF: null, hlI: null, aS: 0, aD: 0, aA: 0, aM: 0 }
  };
  const METHODS = ['auto', 'tr', 'eu', 'mwl', 'isna', 'karachi', 'egypt'];
  const label = (id, tr) => ({
    auto: tr ? "Diyanet'e yakın (otomatik)" : 'Diyanet-nah (automatisch)', tr: 'Diyanet Türkiye (18°/17°)',
    eu: tr ? 'Diyanet Avrupa (18°/16°)' : 'Diyanet Europa (18°/16°)', mwl: 'Muslim World League (18°/17°)', isna: 'ISNA (15°/15°)',
    karachi: tr ? 'Karaçi (18°/18°)' : 'Karachi (18°/18°)', egypt: tr ? 'Mısır (19,5°/17,5°)' : 'Ägypten (19,5°/17,5°)'
  }[id] || id);
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const fix = (a, b) => { const x = a - b * Math.floor(a / b); return x < 0 ? x + b : x; };
  const julian = (y, m, d) => { if (m <= 2) { y -= 1; m += 12; } const a = Math.floor(y / 100), b = 2 - a + Math.floor(a / 4); return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + b - 1524.5; };
  const sunPos = jd => {
    const dd = jd - 2451545.0, g = fix(357.529 + 0.98560028 * dd, 360), q = fix(280.459 + 0.98564736 * dd, 360);
    const l = fix(q + 1.915 * Math.sin(rad(g)) + 0.020 * Math.sin(rad(2 * g)), 360), e = 23.439 - 0.00000036 * dd;
    const ra = fix(deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(l)), Math.cos(rad(l)))) / 15, 24);
    // Um den 21. März springen q und ra an verschiedenen Tagen von 360° auf 0°: Zeitgleichung auf ±12 h normieren.
    let eqt = q / 15 - ra; if (eqt > 12) eqt -= 24; else if (eqt < -12) eqt += 24;
    return [deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(l)))), eqt];
  };
  const hourAngle = (angle, lat, decl) => { const v = (-Math.sin(rad(angle)) - Math.sin(rad(decl)) * Math.sin(rad(lat))) / (Math.cos(rad(decl)) * Math.cos(rad(lat))); return v > 1 || v < -1 ? NaN : deg(Math.acos(v)) / 15; };
  const profileId = (cc, lat) => cc === 'TR' ? 'tr' : Math.abs(lat) >= 45 ? 'eu' : 'tr';
  const resolve = (method, cc, lat) => method === 'auto' || !PROFILES[method] ? profileId(cc, lat) : method;
  function compute(date, lat, lng, zone, profile, asrFactor, noonMin = 30) {
    const p = PROFILES[profile] || PROFILES.eu, tz = D.offsetHours(zone, date);
    const jd = julian(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()) - lng / 360;
    const [decl, eqt] = sunPos(jd + 0.5), noon = 12 + tz - lng / 15 - eqt;
    const sr = noon - hourAngle(0.833, lat, decl), ss = noon + hourAngle(0.833, lat, decl);
    let fj = noon - hourAngle(p.fajr, lat, decl), isha = noon + hourAngle(p.isha, lat, decl);
    const asrAlt = -deg(Math.atan(1 / (asrFactor + Math.tan(rad(Math.abs(lat - decl))))));
    const asr = noon + hourAngle(asrAlt, lat, decl), night = 24 - (ss - sr);
    const pf = p.hlF ?? p.fajr / 60, pi = p.hlI ?? p.isha / 60, safeF = sr - pf * night, safeI = ss + pi * night;
    if (isNaN(fj) || fj < safeF) fj = safeF; if (isNaN(isha) || isha > safeI) isha = safeI;
    const h5 = hourAngle(-5, lat, decl), og = Math.round(noon * 60 + p.aD); // Kerahat endet/beginnt bei 5° Sonnenhöhe (wie die Bayram-Zeiten von Diyanet)
    const kA = Math.ceil(isNaN(h5) ? sr * 60 + p.aS + 45 : (noon - h5) * 60), kC = Math.floor(isNaN(h5) ? ss * 60 + p.aM - 45 : (noon + h5) * 60);
    const r = Math.round; // ganze Minuten: Countdown und angezeigte Uhrzeit meinen denselben Moment
    return { imsak: r(fj * 60), gunes: r(sr * 60 + p.aS), ogle: r(noon * 60 + p.aD), ikindi: r(asr * 60 + p.aA), aksam: r(ss * 60 + p.aM), yatsi: r(isha * 60), noon: noon * 60, kA, kB: og - noonMin, kC,
      list() { return [this.imsak, this.gunes, this.ogle, this.ikindi, this.aksam, this.yatsi]; } };
  }
  const hm = min => { const x = ((Math.round(min) % 1440) + 1440) % 1440; return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
  return { METHODS, label, resolve, compute, hm };
})();

// ---------- Orte und Einstellungen ----------
const PLACES = [
  ['giessen', 'Gießen', 50.5841, 8.6784, 'Europe/Berlin', 'DE'], ['frankfurt', 'Frankfurt', 50.1109, 8.6821, 'Europe/Berlin', 'DE'], ['koeln', 'Köln', 50.9375, 6.9603, 'Europe/Berlin', 'DE'],
  ['berlin', 'Berlin', 52.52, 13.405, 'Europe/Berlin', 'DE'], ['hamburg', 'Hamburg', 53.5511, 9.9937, 'Europe/Berlin', 'DE'], ['muenchen', 'München', 48.1351, 11.582, 'Europe/Berlin', 'DE'],
  ['stuttgart', 'Stuttgart', 48.7758, 9.1829, 'Europe/Berlin', 'DE'], ['wien', 'Wien', 48.2082, 16.3738, 'Europe/Vienna', 'AT'], ['zuerich', 'Zürich', 47.3769, 8.5417, 'Europe/Zurich', 'CH'],
  ['amsterdam', 'Amsterdam', 52.3676, 4.9041, 'Europe/Amsterdam', 'NL'], ['paris', 'Paris', 48.8566, 2.3522, 'Europe/Paris', 'FR'], ['london', 'London', 51.5074, -0.1278, 'Europe/London', 'GB'],
  ['istanbul', 'İstanbul', 41.0082, 28.9784, 'Europe/Istanbul', 'TR'], ['ankara', 'Ankara', 39.9334, 32.8597, 'Europe/Istanbul', 'TR'], ['izmir', 'İzmir', 38.4237, 27.1428, 'Europe/Istanbul', 'TR'],
  ['konya', 'Konya', 37.8746, 32.4932, 'Europe/Istanbul', 'TR'], ['trabzon', 'Trabzon', 41.0027, 39.7168, 'Europe/Istanbul', 'TR'], ['kayseri', 'Kayseri', 38.7205, 35.4826, 'Europe/Istanbul', 'TR'],
  ['mekke', 'Mekke', 21.4225, 39.8262, 'Asia/Riyadh', 'SA'], ['medine', 'Medine', 24.4686, 39.6142, 'Asia/Riyadh', 'SA']
].map(([id, name, lat, lng, zone, cc]) => ({ id, name, lat, lng, zone, cc, dyId: id === 'giessen' ? '11032' : undefined }));

const Cfg = {
  get lang() { return Store.get('lang', 'DE'); }, setLang(v) { Store.set('lang', v); },
  get theme() { return Store.get('theme', 0); }, setTheme(v) { Store.set('theme', v, 'i'); },
  get asr() { return Store.get('asr', 1); }, setAsr(v) { Store.set('asr', v, 'i'); },
  get kerNoon() { return Store.get('ker_noon', 30); }, setKerNoon(v) { Store.set('ker_noon', v, 'i'); },
  get method() { return Store.get('method', 'auto'); }, setMethod(v) { Store.set('method', v); },
  get tabs() { return String(Store.get('tabs', '0,1,2,3')).split(',').map(Number).filter(i => [0, 1, 2, 3, 5].includes(i)); },
  toggleTab(i) { const c = this.tabs, n = c.includes(i) ? c.filter(x => x !== i) : [...c, i]; if (!n.length) return; Store.set('tabs', [0, 1, 5, 2, 3].filter(x => n.includes(x)).join(',')); },
  get gender() { return Store.get('gender', 'm'); }, setGender(v) { Store.set('gender', v); },
  get placeId() { return Store.get('place', 'giessen'); }, setPlace(v) { Store.set('place', v); },
  customPlaces() { try { return JSON.parse(Store.get('web_places', '[]')); } catch (e) { return []; } },
  // Orte aus der Diyanet-Liste (gleiches Format wie in der Android-App)
  dyRaw() { try { return JSON.parse(Store.get('dy_places', '[]')); } catch (e) { return []; } },
  androidPlaces() { return Cfg.dyRaw().map(p => { const has = p.lat || p.lng; return { id: 'dy:' + p.id, dyId: String(p.id), name: p.name, cc: p.cc || '', lat: has ? p.lat : Store.get('gps_lat', 50.5841), lng: has ? p.lng : Store.get('gps_lng', 8.6784), zone: p.zone || Intl.DateTimeFormat().resolvedOptions().timeZone }; }); },
  addDy(p) { Store.set('dy_places', JSON.stringify(Cfg.dyRaw().filter(x => String(x.id) !== p.id).concat(p)), 's'); },
  removeDy(id) { Store.set('dy_places', JSON.stringify(Cfg.dyRaw().filter(x => 'dy:' + x.id !== id)), 's'); },
  get source() { return Store.get('source', 'calc'); }, setSource(v) { Store.set('source', v, 's'); },
  addCustom(p) { const l = Cfg.customPlaces().filter(x => x.id !== p.id); l.push(p); Store.set('web_places', JSON.stringify(l)); },
  removeCustom(id) { Store.set('web_places', JSON.stringify(Cfg.customPlaces().filter(x => x.id !== id))); },
  place() {
    const id = Cfg.placeId;
    if (id === 'gps') return { id, name: Store.get('gps_name', 'GPS'), lat: Store.get('gps_lat', 50.5841), lng: Store.get('gps_lng', 8.6784), zone: Intl.DateTimeFormat().resolvedOptions().timeZone, cc: Store.get('gps_cc', '') };
    return Cfg.customPlaces().find(p => p.id === id) || Cfg.androidPlaces().find(p => p.id === id) || PLACES.find(p => p.id === id) || PLACES[0];
  },
  // Wie Places.times in der Android-App: Tabelle nur bei Quelle „diyanet“, sonst (oder ohne gespeicherten Tag) eigene Berechnung
  times(date, place) {
    const p = place || Cfg.place(), c = Calc.compute(date, p.lat, p.lng, p.zone, Calc.resolve(Cfg.method, p.cc, p.lat), Cfg.asr, Cfg.kerNoon);
    const d = Cfg.source === 'diyanet' && p.dyId && Dy.get(p.dyId, D.str(date)); if (!d) return c;
    return { ...c, imsak: d[0], gunes: d[1], ogle: d[2], ikindi: Cfg.asr === 2 ? c.ikindi : d[3], aksam: d[4], yatsi: d[5], noon: d[2] - 5, kB: d[2] - Cfg.kerNoon, dy: true };
  }
};

// ---------- Diyanet-Tabellen (Port von DiyanetStore.kt, gleicher Dienst und gleiche Orts-IDs) ----------
const Dy = (() => {
  const BASE = 'https://ezanvakti.emushaf.net', mem = {}, K = ['Imsak', 'Gunes', 'Ogle', 'Ikindi', 'Aksam', 'Yatsi'];
  const load = id => { if (!mem[id]) { try { mem[id] = JSON.parse(localStorage.getItem('web_dy_' + id)) || { ts: 0, d: {} }; } catch (e) { mem[id] = { ts: 0, d: {} }; } } return mem[id]; };
  const api = async path => { const c = new AbortController(), tm = setTimeout(() => c.abort(), 15000); try { const r = await fetch(BASE + path, { signal: c.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(tm); } };
  const list = async (path, k) => { const seen = new Set(); return (await api(path)).map(o => ({ id: String(o[k + 'ID']), tr: o[k + 'Adi'] || '', en: o[k + 'AdiEn'] || o[k + 'Adi'] || '' })).filter(x => !seen.has(x.id) && seen.add(x.id)); };
  return {
    get: (id, day) => load(id).d[day],
    needs(id, today) { const m = load(id); return !m.d[D.str(D.add(today, 10))] || Date.now() - m.ts > 7 * 864e5; },
    async refresh(id, today) {
      const m = load(id); if (Date.now() - m.ts < 600000 && m.d[D.str(today)]) return true;
      const keep = D.str(D.add(today, -8)), d = {}; for (const k in m.d) if (k > keep) d[k] = m.d[k];
      let n = 0;
      for (const o of await api('/vakitler/' + encodeURIComponent(id))) {
        const v = K.map(k => { const p = /^(\d+):(\d+)/.exec(String(o[k] || '').trim()); return p ? +p[1] * 60 + +p[2] : NaN; }), t = /^(\d+)\.(\d+)\.(\d+)$/.exec(o.MiladiTarihKisa || '');
        if (t && !v.some(isNaN)) { d[t[3] + '-' + t[2] + '-' + t[1]] = v; n++; }
      }
      if (!n) throw new Error('leer');
      mem[id] = { ts: Date.now(), d }; try { localStorage.setItem('web_dy_' + id, JSON.stringify(mem[id])); } catch (e) {} return true;
    },
    countries: () => list('/ulkeler', 'Ulke'), states: id => list('/sehirler/' + id, 'Sehir'), cities: id => list('/ilceler/' + id, 'Ilce')
  };
})();

// ---------- Ortssuche (GeoNames, CC BY 4.0; gleiche Liste wie GeoMatch.kt: 170.000 Orte ab 1000 Einwohnern) ----------
const Geo = (() => {
  let list = null, tzs = [], loading = null;
  // Vergleichsform wie in der Android-App: ohne Akzente, nur a–z, ae/oe/ue gleich ä/ö/ü
  const key = s => s.toLowerCase().replace(/ß/g, 'ss').replace(/ı/g, 'i').normalize('NFD').replace(/[^a-z]/g, '').replace(/([aou])e/g, '$1');
  const load = () => list ? Promise.resolve() : loading || (loading = (async () => {
    const r = await fetch('data/places.txt'); if (!r.ok) throw new Error('places');
    const lines = (await r.text()).split('\n'), out = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]; if (l.startsWith('#tz\t')) { tzs = l.slice(4).trim().split(';'); continue; }
      const f = l.split('\t'); if (f.length < 6) continue;
      out.push({ name: f[0], cc: f[1], tz: +f[2], pop: +f[3], lat: +f[4], lng: +f[5], k: key(f[0]), a: f[6] ? f[6].split(';').map(key) : null });
      if (i % 20000 === 19999) await new Promise(z => setTimeout(z)); // Oberfläche bleibt bedienbar
    }
    list = out;
  })().catch(e => { loading = null; throw e; }));
  const zone = p => tzs[p.tz] || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const dist = (a, la, lo) => { const x = (((a.lng - lo + 540) % 360) - 180) * Math.cos(la * Math.PI / 180), y = a.lat - la; return x * x + y * y; };
  const nearest = (la, lo, ok) => { let b = null, bd = Infinity; for (const p of list) { if (ok && !ok(p)) continue; const d = dist(p, la, lo); if (d < bd) { bd = d; b = p; } } return b; };
  const find = (q, cc, max = 40) => {
    const w = key(q); if (w.length < 2 && !cc) return [];
    const hit = [];
    for (const p of list) {
      if (cc && p.cc !== cc) continue;
      const r = !w ? 0 : p.k === w ? 0 : p.a && p.a.includes(w) ? 1 : p.k.startsWith(w) ? 2 : p.a && p.a.some(x => x.startsWith(w)) ? 3 : w.length >= 3 && p.k.includes(w) ? 4 : -1;
      if (r >= 0) hit.push([r, p]);
    }
    return hit.sort((a, b) => a[0] - b[0] || b[1].pop - a[1].pop).slice(0, max).map(x => x[1]);
  };
  // Koordinaten zu einem Namen aus der Diyanet-Liste – gleiche Regeln wie GeoMatch.find, damit beide Apps gleich rechnen
  const match = (names, cc) => {
    const w = names.map(n => key(n.replace(/\(.*?\)/g, ' '))).filter(x => x.length >= 2); let best = null, br = 99, fz = null; if (!w.length) return null;
    for (const p of list) {
      if (cc && p.cc !== cc || !p.k) continue; let r = -1;
      for (let i = 0; i < w.length; i++) { if (p.k === w[i]) { r = i * 2; break; } if (p.a && p.a.includes(w[i])) { r = i * 2 + 1; break; } }
      if (r >= 0) { if (!best || r < br || (r === br && p.pop > best.pop)) { best = p; br = r; } }
      else if (!best && w[0].length >= 5 && (p.k.startsWith(w[0]) || (p.k.length >= 5 && w[0].startsWith(p.k))) && (!fz || p.pop > fz.pop)) fz = p;
    }
    return best || fz;
  };
  const ALIAS = { turkiye: 'TR', turkey: 'TR', kuzeykibris: 'CY', northerncyprus: 'CY', kibris: 'CY', abd: 'US', usa: 'US', unitedstates: 'US', ingiltere: 'GB', birlesikkrallik: 'GB', unitedkingdom: 'GB', england: 'GB', isvicre: 'CH', kosova: 'XK', kosovo: 'XK', cekya: 'CZ', czechrepublic: 'CZ', hollanda: 'NL', netherlands: 'NL', gurcistan: 'GE', ruanda: 'RW', kongo: 'CD', surye: 'SY' };
  let cmap = null;
  const ccOf = (...names) => {
    if (!cmap) { cmap = {}; const ccs = new Set(list.map(p => p.cc)); for (const l of ['en', 'tr', 'de']) { const dn = new Intl.DisplayNames([l], { type: 'region' }); for (const c of ccs) { const k = key(dn.of(c)); if (k && !cmap[k]) cmap[k] = c; } } }
    for (const n of names) { const k = key(n), r = ALIAS[k] || cmap[k]; if (r) return r; } return null;
  };
  // Kleine Orte mit häufigem Namen (Linden, Neustadt …) unterscheidbar machen
  const near = p => { if (p.pop >= 100) return ''; const n = nearest(p.lat, p.lng, x => x.cc === p.cc && x.pop >= 50 && x !== p); return n ? n.name : ''; };
  return { load, find, near, match, ccOf, nearest: (la, lo) => nearest(la, lo), zone, key, countries: () => [...new Set(list.map(p => p.cc))] };
})();

// ---------- Inhalte ----------
const Content = { c: null, c2: null, k2: null, quotes: [], chk: {}, sun: { list: [], anytime: [] } };
async function loadContent() {
  const j = async f => (await fetch('data/' + f)).json();
  [Content.c, Content.c2, Content.k2, Content.quotes, Content.chk, Content.sun, Content.nz] = await Promise.all([j('content.json'), j('content2.json'), j('kaza2.json'), j('quotes.json'), j('checklists.json'), j('sunnah.json'), j('namaz.json')]);
}

// Religiöse Tage berechnen (Port von HijriCalendar.events)
function events(from, days) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const dt = D.add(from, i), [hd, hm, hy] = Hijri.of(dt); if (!hm) continue;
    for (const e of Content.c.days) {
      if (e.rule === 'regaib') { if (hm === 7 && hd <= 7 && D.dow(dt) === 5) out.push({ info: e, start: D.add(dt, -1), hijriYear: hy, night: true }); continue; }
      if (hm === e.m && hd === e.d) { const eve = e.rule === 'eve'; out.push({ info: e, start: eve ? D.add(dt, -1) : dt, hijriYear: hy, night: eve }); }
    }
  }
  const lenOf = ev => ev.info.len || 1;
  return out.filter(ev => ev.start >= from || D.add(ev.start, lenOf(ev)) >= from).sort((a, b) => a.start - b.start);
}

// ---------- Fastentage (gleiche Regeln wie Fast.kt) ----------
const Fast = {
  KINDS: [
    { id: 'ramazan', de: 'Ramadan beginnt', tr: 'Ramazan başlıyor', textDe: 'Erster Fastentag (Farz). Sahur und Niyet vorbereiten.', textTr: 'İlk oruç günü (farz). Sahur ve niyet için hazırlan.', src: 'Bakara 183–185' },
    { id: 'sevval', de: 'Sechs Tage Şevval', tr: 'Altı gün Şevval orucu', textDe: 'Ab diesem Tag bis Monatsende sechs Tage fasten, am Stück oder verteilt.', textTr: 'Bu günden ay sonuna kadar altı gün; peş peşe veya aralıklı.', src: 'Müslim 1164' },
    { id: 'zilhicce', de: 'Zilhicce, Tag 1 bis 9', tr: 'Zilhicce, 1–9. günler', textDe: 'Die ersten neun Tage sind zum Fasten empfohlen, auch einzelne davon.', textTr: 'İlk dokuz gün oruç müstehaptır; bir kısmı da tutulabilir.', src: 'Ebu Davud 2437' },
    { id: 'arefe', de: 'Arefe-Tag', tr: 'Arefe günü', textDe: 'Fasten für alle, die nicht auf Hadsch sind. Am Tag danach (Bayram) nicht fasten.', textTr: 'Hacda olmayanlar için oruç. Ertesi gün (bayram) oruç tutulmaz.', src: 'Müslim 1162' },
    { id: 'asure', de: 'Aşure (9. und 10. Muharrem)', tr: 'Aşure (9–10 Muharrem)', textDe: 'Faste den 9. und 10. oder den 10. und 11. Muharrem, nicht nur den 10.', textTr: '9–10 veya 10–11 Muharrem oruç; yalnız 10. gün tutulmaz.', src: 'Müslim 1134, 1162' },
    { id: 'biz', de: 'Weiße Tage (Eyyâm-ı bîz)', tr: 'Eyyâm-ı bîz', textDe: 'Die drei Tage um den Vollmond: 13., 14. und 15. des Monats (im Zilhicce nur 14. und 15.).', textTr: 'Dolunay günleri: ayın 13, 14 ve 15\'i (Zilhicce\'de yalnız 14 ve 15).', src: 'Nesai 2420, Tirmizi 761' },
    { id: 'mt', de: 'Montag / Donnerstag', tr: 'Pazartesi / perşembe', textDe: 'Freiwilliges Fasten am Montag und Donnerstag.', textTr: 'Pazartesi ve perşembe nafile orucu.', src: 'Tirmizi 747' }
  ],
  startsOn(dt) {
    const [d, m] = Hijri.of(dt), out = [], w = D.dow(dt);
    if (m === 9) return d === 1 ? ['ramazan'] : out;
    if ((m === 10 && d === 1) || (m === 12 && d >= 10 && d <= 13)) return out; // Fasten verboten
    if (m === 10 && d === 2) out.push('sevval'); if (m === 12 && d === 1) out.push('zilhicce'); if (m === 12 && d === 9) out.push('arefe'); if (m === 1 && d === 9) out.push('asure');
    if (d === (m === 12 ? 14 : 13)) out.push('biz'); // 13. Zilhicce ist Teşrik-Tag
    if (w === 1 || w === 4) out.push('mt');
    return out;
  }
};

// ---------- Kaza (Port von KazaStore.kt, gleiche Schlüssel) ----------
const KT = ['SABAH', 'OGLE', 'IKINDI', 'AKSAM', 'YATSI', 'VITR', 'ORUC'];
const KT_LABEL = {
  SABAH: ['Sabah (Morgengebet)', 'Sabah'], OGLE: ['Öğle (Mittagsgebet)', 'Öğle'], IKINDI: ['İkindi (Nachmittagsgebet)', 'İkindi'],
  AKSAM: ['Akşam (Abendgebet)', 'Akşam'], YATSI: ['Yatsı (Nachtgebet)', 'Yatsı'], VITR: ['Vitir (Hanefi: vacip)', 'Vitir (Hanefi: vacip)'], ORUC: ['Oruç (Fastentage)', 'Oruç (gün)']
};
const isPrayer = t => t !== 'ORUC';
const Kaza = {
  _j(k, d) { try { return JSON.parse(Store.get(k, '')) ?? d; } catch (e) { return d; } },
  years(t) {
    const raw = Store.get('kaza_years_' + t, null);
    if (raw == null) { const rest = Math.max(0, Store.get('kaza_total_' + t, 0) - Store.get('kaza_done_' + t, 0)); return rest > 0 ? { 0: rest } : {}; }
    try { const o = JSON.parse(raw), r = {}; for (const k in o) if (o[k] > 0) r[+k] = o[k]; return r; } catch (e) { return {}; }
  },
  saveYears(t, m, keepTotal = true) {
    const clean = {}; for (const k in m) if (m[k] > 0) clean[k] = m[k];
    Store.set('kaza_years_' + t, JSON.stringify(clean), 's');
    if (keepTotal) Store.set('kaza_total_' + t, Kaza.done(t) + Object.values(clean).reduce((a, b) => a + b, 0), 'i');
  },
  done: t => Store.get('kaza_done_' + t, 0), total: t => Store.get('kaza_total_' + t, 0),
  remaining(t) { return Object.values(Kaza.years(t)).reduce((a, b) => a + b, 0); },
  openYears(t) { return Object.entries(Kaza.years(t)).filter(e => e[1] > 0).map(e => [+e[0], e[1]]).sort((a, b) => (b[0] || -1) - (a[0] || -1)); },
  nextYear(t) { const o = Kaza.openYears(t); return o.length ? o[0][0] : null; },
  log() { return Kaza._j('kaza_log', []); },
  days() { return Kaza._j('kaza_days', {}); },
  produced() { return Kaza._j('kaza_prod', {}); },
  addDay(date, t, delta) {
    const m = Kaza.days(), c = m[date] || [0, 0], i = isPrayer(t) ? 0 : 1; c[i] = Math.max(0, c[i] + delta);
    if (!c[0] && !c[1]) delete m[date]; else m[date] = c;
    const keys = Object.keys(m).sort(); if (keys.length > 1500) keys.slice(0, keys.length - 1500).forEach(k => delete m[k]);
    Store.set('kaza_days', JSON.stringify(m), 's');
  },
  details() {
    if (Store.get('kaza_det', null) == null) { // aus dem Protokoll aufbauen
      const all = {}; Kaza.log().filter(e => e.x > 0).forEach(e => { const y = e.y >= 0 ? e.y : 0; const ys = ((all[e.d] ||= {})[e.t] ||= {}); ys[y] = (ys[y] || 0) + 1; });
      Store.set('kaza_det', JSON.stringify(all), 's');
    }
    return Kaza._j('kaza_det', {});
  },
  addDetail(date, t, year, delta) {
    const all = Kaza.details(), day = all[date] || {}, ys = day[t] || {};
    let y = year; if (delta < 0 && !(ys[y] > 0)) { y = Object.keys(ys)[0]; if (y === undefined) return; }
    ys[y] = (ys[y] || 0) + delta; if (ys[y] <= 0) delete ys[y];
    if (Object.keys(ys).length) day[t] = ys; else delete day[t];
    if (Object.keys(day).length) all[date] = day; else delete all[date];
    const keys = Object.keys(all).sort(); if (keys.length > 1500) keys.slice(0, keys.length - 1500).forEach(k => delete all[k]);
    Store.set('kaza_det', JSON.stringify(all), 's');
  },
  countFor(date, t) { return Object.values(Kaza.details()[date]?.[t] || {}).reduce((a, b) => a + b, 0); },
  unassigned(date, fasts) {
    const c = Kaza.countOn(date);
    return Math.max(0, (fasts ? c.fasts : c.prayers) - KT.filter(t => isPrayer(t) !== !!fasts).reduce((a, t) => a + Kaza.countFor(date, t), 0));
  },
  canRemove(date, t) { return Kaza.done(t) > 0 && (Kaza.countFor(date, t) > 0 || Kaza.unassigned(date, !isPrayer(t)) > 0); },
  removeOn(t, date) {
    if (!Kaza.canRemove(date, t)) return;
    const assigned = Object.keys(Kaza.details()[date]?.[t] || {})[0], y = assigned === undefined ? 0 : +assigned;
    const ys = Kaza.years(t); ys[y] = (ys[y] || 0) + 1; Kaza.saveYears(t, ys, false);
    Store.set('kaza_done_' + t, Kaza.done(t) - 1, 'i');
    Kaza.addDay(date, t, -1);
    if (assigned !== undefined) Kaza.addDetail(date, t, y, -1);
    const log = Kaza.log(), i = log.findIndex(e => e.d === date && e.t === t && e.x > 0);
    if (i >= 0) { log.splice(i, 1); Store.set('kaza_log', JSON.stringify(log), 's'); }
  },
  markDone(t, fromYear, date) {
    const ys = Kaza.years(t); const y = fromYear != null && (ys[fromYear] || 0) > 0 ? fromYear : Kaza.nextYear(t); if (y == null) return;
    ys[y] = (ys[y] || 0) - 1; Kaza.saveYears(t, ys, false);
    Store.set('kaza_done_' + t, Kaza.done(t) + 1, 'i');
    const day = date || D.str(D.nowIn(Cfg.place().zone).date);
    Kaza.details(); // erst aufbauen, sonst zählt der neue Eintrag doppelt
    Kaza.addDay(day, t, +1);
    Kaza.addDetail(day, t, y, +1);
    Store.set('kaza_log', JSON.stringify([{ d: day, t, x: 1, y }, ...Kaza.log()].slice(0, 500)), 's');
  },
  undo(t) {
    const d = Kaza.done(t); if (d <= 0) return;
    Kaza.details();
    const log = Kaza.log(); let pending = 0, hit = -1;
    for (let i = 0; i < log.length; i++) { const e = log[i]; if (e.t !== t) continue; if (e.x < 0) pending++; else if (pending > 0) pending--; else { hit = i; break; } }
    const y = hit >= 0 && log[hit].y >= 0 ? log[hit].y : 0; const ys = Kaza.years(t); ys[y] = (ys[y] || 0) + 1; Kaza.saveYears(t, ys, false);
    Store.set('kaza_done_' + t, d - 1, 'i');
    if (hit >= 0) { const e = log.splice(hit, 1)[0]; Store.set('kaza_log', JSON.stringify(log), 's'); Kaza.addDay(e.d, t, -1); Kaza.addDetail(e.d, t, y, -1); }
  },
  addDebt(t, n, year) {
    if (n <= 0) return; const ys = Kaza.years(t); ys[year] = (ys[year] || 0) + n; Kaza.saveYears(t, ys, true);
    const nowY = D.nowIn(Cfg.place().zone).date.getUTCFullYear();
    if (year === nowY) { const p = Kaza.produced(), c = p[year] || [0, 0]; c[isPrayer(t) ? 0 : 1] += n; p[year] = c; Store.set('kaza_prod', JSON.stringify(p), 's'); }
  },
  setYears(t, map) { Kaza.saveYears(t, map, true); },
  replaceAll(t, map) { Store.set('kaza_done_' + t, 0, 'i'); Kaza.saveYears(t, map, true); },
  addAll(t, map) { const ys = Kaza.years(t); for (const y in map) ys[y] = (ys[y] || 0) + map[y]; Kaza.saveYears(t, ys, true); },
  countOn(date) { const c = Kaza.days()[date]; return c ? { prayers: c[0], fasts: c[1] } : { prayers: 0, fasts: 0 }; },
  streak() {
    let d = D.nowIn(Cfg.place().zone).date; const has = x => { const c = Kaza.countOn(D.str(x)); return c.prayers + c.fasts > 0; };
    if (!has(d)) d = D.add(d, -1); let n = 0; while (has(d)) { n++; d = D.add(d, -1); } return n;
  },
  average(n) {
    const keys = Object.keys(Kaza.days()).sort(); if (!keys.length) return 0;
    const today = D.nowIn(Cfg.place().zone).date, span = Math.min(n, Math.max(1, D.diff(D.parse(keys[0]), today) + 1)); let sum = 0;
    for (let i = 0; i < span; i++) sum += Kaza.countOn(D.str(D.add(today, -i))).prayers; return sum / span;
  },
  best() { return Math.max(0, ...Object.values(Kaza.days()).map(c => c[0])); },
  doneByYear() { const o = {}; for (const [k, v] of Object.entries(Kaza.days())) { const y = +k.slice(0, 4); const c = o[y] || [0, 0]; o[y] = [c[0] + v[0], c[1] + v[1]]; } return o; },
  parseNote(text) {
    const norm = s => s.toLowerCase().replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ç/g, 'c').replace(/ü/g, 'u').replace(/i̇/g, 'i');
    const names = { sabah: 'SABAH', fajr: 'SABAH', ogle: 'OGLE', ikindi: 'IKINDI', aksam: 'AKSAM', yatsi: 'YATSI', vitr: 'VITR', vitir: 'VITR', oruc: 'ORUC', fasten: 'ORUC' };
    const out = {}; let year = null;
    text.split('\n').forEach(raw => {
      const line = norm(raw.trim()); if (!line) return;
      let m = line.match(/^(?:\[[^\]]*\]\s*)?((?:19|20)\d\d)\s*$/); if (m) { year = +m[1]; return; }
      m = line.match(/^(?:\[[^\]]*\]\s*)?([a-z]+)\D+(\d+)\s*$/); if (!m || !names[m[1]] || year == null) return;
      const n = parseInt(m[2], 10); if (n > 0) (out[names[m[1]]] ||= {})[year] = n;
    });
    return out;
  }
};

// ---------- Zikir (Port von ZikirStore.kt) ----------
const ZIKIR_DEFAULTS = [
  { id: 1, name: 'Sübhânallah', ar: 'سُبْحَانَ اللّٰهِ', de: 'Gepriesen sei Allah (frei von jedem Mangel)', tr: 'Allah her türlü eksiklikten münezzehtir', src: 'Tesbihat nach dem Gebet – Müslim Nr. 597', target: 33 },
  { id: 2, name: 'Elhamdülillah', ar: 'الْحَمْدُ لِلّٰهِ', de: 'Alles Lob gebührt Allah', tr: "Hamd Allah'a mahsustur", src: 'Tesbihat nach dem Gebet – Müslim Nr. 597', target: 33 },
  { id: 3, name: 'Allâhu Ekber', ar: 'اللّٰهُ أَكْبَرُ', de: 'Allah ist am größten', tr: 'Allah en büyüktür', src: 'Tesbihat nach dem Gebet – Müslim Nr. 597', target: 33 },
  { id: 4, name: 'Lâ ilâhe illallahu vahdehû lâ şerîke leh…', ar: 'لَا إِلٰهَ إِلَّا اللّٰهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
    de: 'Es gibt keinen Gott außer Allah, dem Einzigen ohne Teilhaber. Ihm gehört die Herrschaft und Ihm gebührt das Lob, und Er hat Macht über alle Dinge.',
    tr: "Allah'tan başka ilah yoktur, O tektir, ortağı yoktur. Mülk O'nundur, hamd O'nadır. O her şeye kadirdir.", src: '100× am Tag – Buhârî Nr. 6403; Müslim Nr. 2691', target: 100 },
  { id: 5, name: 'Sübhânallahi ve bihamdihî', ar: 'سُبْحَانَ اللّٰهِ وَبِحَمْدِهِ', de: 'Gepriesen sei Allah, und Ihm sei Lob', tr: "Allah'ı hamd ile tesbih ederim", src: '100× am Tag – Buhârî Nr. 6405; Müslim Nr. 2691', target: 100 },
  { id: 6, name: 'Estağfirullah', ar: 'أَسْتَغْفِرُ اللّٰهَ', de: 'Ich bitte Allah um Vergebung', tr: "Allah'tan bağışlanma dilerim", src: 'Der Prophet ﷺ bat 100× am Tag um Vergebung – Müslim Nr. 2702', target: 100 },
  { id: 7, name: 'Salavât', ar: 'اللّٰهُمَّ صَلِّ عَلَى مُحَمَّدٍ', de: 'O Allah, segne Muhammad', tr: "Allah'ım, Muhammed'e salât eyle", src: 'Wer einmal Salavat spricht, dem segnet Allah zehnmal – Müslim Nr. 408', target: 100 }
].map(z => ({ ...z, count: 0, rounds: 0, life: 0 }));
const Zikir = {
  list() { const raw = Store.get('zikir_list', null); if (raw == null) { Zikir.save(ZIKIR_DEFAULTS); return ZIKIR_DEFAULTS.map(z => ({ ...z })); } try { return JSON.parse(raw); } catch (e) { return ZIKIR_DEFAULTS.map(z => ({ ...z })); } },
  save(l) { Store.set('zikir_list', JSON.stringify(l), 's'); },
  inc(id) {
    Store.set('zikir_last', Date.now(), 'l'); let reached = false;
    Zikir.save(Zikir.list().map(z => { if (z.id !== id) return z; const c = z.count + 1; if (z.target > 0 && c >= z.target) { reached = true; return { ...z, count: 0, rounds: z.rounds + 1, life: z.life + 1 }; } return { ...z, count: c, life: z.life + 1 }; }));
    return reached;
  },
  reset(id) { Zikir.save(Zikir.list().map(z => z.id === id ? { ...z, count: 0, rounds: 0 } : z)); },
  add(o) { Zikir.save([...Zikir.list(), { id: Date.now(), src: '', count: 0, rounds: 0, life: 0, ...o }]); },
  edit(id, o) { Zikir.save(Zikir.list().map(z => z.id === id ? { ...z, ...o } : z)); },
  del(id) { Zikir.save(Zikir.list().filter(z => z.id !== id)); }
};

// ---------- Spruch des Tages ----------
function dailyQuote(date) {
  const pool = Content.quotes.map(q => ({ de: q.de, tr: q.tr, src: q.src }));
  Object.keys(Content.c.quran).sort().forEach(ref => { const v = Content.c.quran[ref]; if (v.de && v.tr) pool.push({ ar: v.ar, de: v.de, tr: v.tr, src: 'Koran ' + ref }); });
  const e = Math.floor(date.getTime() / 86400000); return pool[((e % pool.length) + pool.length) % pool.length];
}

// ---------- Checklisten der Feiertage ----------
function checklistId(date, min, tt) {
  const [hd, hm] = Hijri.of(date), kn = hm === 9 ? (min < tt.imsak ? hd : hd + 1) : 0;
  if (hm === 9 && kn >= 21) return 'kadir';
  if (hm === 9) return 'ramazan';
  for (const e of events(D.add(date, -2), 6)) {
    const id = e.info.id; if (!Content.chk[id] || id === 'kadir' || id === 'ramazan') continue;
    const dd = D.diff(e.start, date), len = e.info.len || 1;
    if (e.night) { if (dd === 0 && min >= tt.aksam - 90) return id; if (dd === 1) return id; }
    else if (dd >= 0 && dd < len) return id;
  }
  if (hm === 7 || hm === 8) return 'ucaylar';
  if (D.dow(date) === 5) return 'cuma';
  return null;
}
const Chk = {
  key(id, date) { const c = Content.chk[id]; return c && c.daily ? 'chk_' + id + '_' + D.str(date) : 'chk_' + id + '_' + Hijri.of(date)[2]; },
  lastKey(id, date) { const c = Content.chk[id]; return c && !c.daily ? 'chk_' + id + '_' + (Hijri.of(date)[2] - 1) : null; },
  done: k => new Set(Store.get(k, [])), counts(k) { try { return JSON.parse(Store.get(k + '_n', '{}')); } catch (e) { return {}; } },
  save(k, done, counts) { Store.set(k, [...done], 'S'); Store.set(k + '_n', JSON.stringify(counts), 's'); }
};
// ---------- Wetter (Open-Meteo, ohne Schlüssel) ----------
const WX = { data: null, key: '' };
function wxKind(code) {
  if (code === 0) return 'clear'; if (code === 1) return 'fair'; if (code === 2) return 'partly'; if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog'; if ([51, 53, 61, 80].includes(code)) return 'lightrain'; if ([55, 63, 81].includes(code)) return 'rain'; if ([65, 82].includes(code)) return 'heavyrain';
  if ([56, 57, 66, 67].includes(code)) return 'sleet'; if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow'; if (code >= 95) return 'thunder'; return 'partly';
}
const WX_TXT = { clear: ['klar', 'açık'], fair: ['heiter', 'az bulutlu'], partly: ['wolkig', 'parçalı bulutlu'], cloudy: ['bedeckt', 'kapalı'], fog: ['Nebel', 'sisli'], lightrain: ['leichter Regen', 'hafif yağmur'], rain: ['Regen', 'yağmur'], heavyrain: ['starker Regen', 'şiddetli yağmur'], sleet: ['Schneeregen', 'karla karışık yağmur'], snow: ['Schnee', 'kar'], thunder: ['Gewitter', 'gök gürültülü'] };
async function loadWeather(place) {
  const key = place.lat.toFixed(2) + ',' + place.lng.toFixed(2), now = Date.now();
  if (WX.data && WX.key === key && now - WX.data.at < 1800000) return WX.data;
  try { const c = JSON.parse(localStorage.getItem('web_wx') || 'null'); if (c && c.key === key && now - c.at < 1800000) { WX.data = c; WX.key = key; return c; } } catch (e) {}
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.lat.toFixed(4)}&longitude=${place.lng.toFixed(4)}&current=temperature_2m,cloud_cover,precipitation,weather_code,wind_speed_10m&wind_speed_unit=ms`);
    const j = (await r.json()).current; const d = { key, at: now, kind: wxKind(j.weather_code), cloud: j.cloud_cover / 100, temp: j.temperature_2m, wind: j.wind_speed_10m, precip: j.precipitation };
    WX.data = d; WX.key = key; localStorage.setItem('web_wx', JSON.stringify(d)); return d;
  } catch (e) { return WX.data; }
}
