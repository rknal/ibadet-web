'use strict';
const TR = () => Cfg.lang === 'TR';
const t = (de, tr) => TR() ? tr : de;
const tx = o => !o ? '' : (TR() ? o.tr : o.de) || '';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = s => document.querySelector(s);
const NAMES = [['İmsak', 'İmsak'], ['Güneş', 'Güneş'], ['Öğle', 'Öğle'], ['İkindi', 'İkindi'], ['Akşam', 'Akşam'], ['Yatsı', 'Yatsı']];
const GRADE_ORDER = ['farz', 'vacip', 'sunnet', 'mustehab'];
let tab = 0, sub = '', off = 0, timers = [];
const nowP = () => D.nowIn(Cfg.place().zone);
const fmtDate = (dt, long) => new Intl.DateTimeFormat(TR() ? 'tr' : 'de', { timeZone: 'UTC', weekday: long ? 'long' : undefined, day: '2-digit', month: 'long' }).format(dt);

// ---------- Dialoge ----------
function dlg(html, mount) {
  const d = $('#dlg'); d.innerHTML = html + '<div class="row" style="margin-top:12px"><span class="sp"></span><button class="btn o" data-close>OK</button></div>';
  d.querySelector('[data-close]').onclick = () => d.close();
  if (!d.open) d.showModal(); mount && mount(d); return d;
}
function ask(title, fields, ok) { // fields: [{id,label,type,value}]
  const h = '<h3>' + esc(title) + '</h3>' + fields.map(f => `<label>${esc(f.label)}</label>${f.type === 'select' ? `<select id="f_${f.id}">${f.options.map(o => `<option value="${o[0]}" ${o[0] == f.value ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>` : f.type === 'area' ? `<textarea id="f_${f.id}" rows="6">${esc(f.value || '')}</textarea>` : `<input id="f_${f.id}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" inputmode="${f.type === 'number' ? 'decimal' : 'text'}">`}`).join('');
  const d = dlg(h); const b = document.createElement('button'); b.className = 'btn'; b.textContent = t('Speichern', 'Kaydet');
  d.querySelector('.row').insertBefore(b, d.querySelector('[data-close]'));
  b.onclick = () => { const v = {}; fields.forEach(f => v[f.id] = d.querySelector('#f_' + f.id).value); d.close(); ok(v); };
}

// ---------- Gerüst ----------
const TABS = [['🕌', 'Zeiten', 'Vakitler'], ['📿', 'Kaza', 'Kaza'], ['🤲', 'Zikir', 'Zikir'], ['📅', 'Kalender', 'Takvim'], ['☰', 'Mehr', 'Diğer'], ['🕋', 'Namaz', 'Namaz']];

function applyTheme() {
  const dark = Cfg.theme === 2 || (Cfg.theme === 0 && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark); $('#bTheme').textContent = dark ? '☀' : '☾';
  document.querySelector('meta[name=theme-color]').content = dark ? '#0c1b2a' : '#16405e';
}
function greeting(date, nowMin, tt) {
  const [hd, hm] = Hijri.of(date), tr = TR();
  const evs = events(D.add(date, -1), 3).filter(e => e.info.kandil && e.info.id !== 'kadir' && e.night);
  const kandil = evs.some(e => D.str(e.start) === D.str(date)) && nowMin >= tt.aksam - 60 || evs.some(e => D.str(e.start) === D.str(D.add(date, -1))) && nowMin < tt.imsak;
  if ((hm === 10 && hd <= 3) || (hm === 12 && hd >= 10 && hd <= 13)) return tr ? 'Bayramınız Mübarek' : 'Gesegnetes Fest';
  if (hm === 9) return tr ? 'Hayırlı Ramazanlar' : 'Gesegneter Ramadan';
  if (kandil) return tr ? 'Hayırlı Kandiller' : 'Gesegnete Kandil-Nacht';
  if (D.dow(date) === 5) return tr ? 'Hayırlı Cumalar' : 'Gesegneten Freitag';
  if (hm === 12 && hd <= 9) return tr ? 'Hayırlı Zilhicce' : 'Gesegnete Zilhicce-Tage';
  if (hm === 7 || hm === 8) return tr ? 'Hayırlı Üç Aylar' : 'Gesegnete Drei Monate';
  return 'Selâmün Aleyküm';
}
function shell() {
  applyTheme(); $('#bLang').textContent = Cfg.lang;
  $('#nav').innerHTML = [...Cfg.tabs, 4].map(i => [TABS[i], i]).map(([x, i]) => `<button class="${i === tab ? 'on' : ''}" data-tab="${i}"><span class="i">${x[0]}</span>${t(x[1], x[2])}</button>`).join('');
  render();
}
function render() {
  timers.forEach(clearInterval); timers = [];
  const m = $('#main'); let title = TABS[tab][1 + (TR() ? 1 : 0)];
  if (tab === 0) { const n = nowP(), tt = Cfg.times(n.date); title = greeting(n.date, n.sec / 60, tt); m.innerHTML = viewTimes(); mountTimes(); }
  else if (tab === 1) m.innerHTML = viewKaza();
  else if (tab === 2) m.innerHTML = viewZikir();
  else if (tab === 3) m.innerHTML = viewCal();
  else if (tab === 5) { title = t('Gebet lernen', 'Namaz öğren'); m.innerHTML = viewNamaz(); }
  else { const r = viewMore(); title = r.title; m.innerHTML = r.html; if (r.mount) r.mount(); }
  $('#ttl').textContent = title;
}

// ---------- Zeiten ----------
function viewTimes() {
  const place = Cfg.place(), now = nowP(), today = now.date, sel = D.add(today, off), tt = Cfg.times(today), st = Cfg.times(sel);
  const dateTxt = Hijri.label(sel) + ' / ' + fmtDate(sel, true);
  const list = st.list();
  return `<div class="hero"><div class="cdl" data-act="places"><span id="cdl"></span></div><div class="cd" id="cd">--:--:--</div></div>
  <div class="nav"><button data-act="prev">◀</button><div class="d" data-act="cal"><div style="${off ? 'color:var(--pri);font-weight:600' : ''}">${esc(dateTxt)}</div>${off ? `<div class="xs" style="color:var(--pri)" data-act="today">${t('Zurück zu heute', 'Bugüne dön')}</div>` : ''}</div><button data-act="next">▶</button></div>
  <div class="times" id="tms">${list.map((v, i) => `<div><div class="n" data-i="${i}">${NAMES[i][1]}</div><div class="v" data-i="${i}">${Calc.hm(v)}</div></div>`).join('')}</div>
  <canvas class="sky" id="sky" width="720" height="340"></canvas><div class="xs mut" id="wxl" style="text-align:center"></div><div id="kbox"></div>${fastCard(today)}${chkCard(today)}
  <div class="row" style="margin:6px 0"><button class="btn o" data-act="month">${t('Gebetszeiten ganzer Monat', 'Aylık namaz vakitleri')}</button></div><div id="monthBox"></div>
  ${quoteCard(today)}
  ${sunnahCard(tt)}
  <div class="small mut" style="margin-top:14px">● ${tt.dy ? t('Diyanet-Tabelle', 'Diyanet cetveli') : t('berechnet', 'hesaplanmış') + ' · ' + esc(Calc.label(Calc.resolve(Cfg.method, place.cc, place.lat), TR()))}</div>
  ${Cfg.source === 'diyanet' && !tt.dy ? `<div class="xs mut" id="dyMsg">${place.dyId ? t('Die Diyanet-Tabelle ist noch nicht geladen. Bis dahin rechnet die App selbst.', 'Diyanet cetveli henüz yüklenmedi. O zamana kadar uygulama kendisi hesaplar.') : t('Für diesen Ort gibt es hier keine Diyanet-Tabelle. Wähle ihn unter „Aus der Diyanet-Liste“.', 'Bu konum için cetvel yok. Konumu „Diyanet listesinden“ seç.')}</div>` : ''}`;
}
// Hinweis auf den nächsten Fastentag (heute bis 3 Tage vorher)
function fastCard(today) {
  for (let i = 0; i <= 3; i++) {
    const dt = D.add(today, i), ids = Fast.startsOn(dt), ks = Fast.KINDS.filter(k => k.id !== 'mt' && ids.includes(k.id)); if (!ks.length) continue;
    const when = i === 0 ? t('heute', 'bugün') : i === 1 ? t('morgen', 'yarın') : t(`in ${i} Tagen`, `${i} gün sonra`), n = Kaza.remaining('ORUC');
    return `<div class="card"><div class="row"><b class="sp">🌙 ${t('Fasten', 'Oruç')} ${when}</b><span class="small mut">${esc(fmtDate(dt, true))}</span></div>${ks.map(k => `<div class="small" style="margin-top:4px"><b>${esc(tx(k))}</b><br>${esc(TR() ? k.textTr : k.textDe)} <span class="xs mut">${esc(k.src)}</span></div>`).join('')}${n > 0 && !ids.includes('ramazan') ? `<div class="small" style="margin-top:4px">${t(`Du hast ${n} Kaza-Fastentage offen: Du kannst dafür auch Niyet auf Kaza fassen.`, `${n} kaza orucun var: kazaya niyet edebilirsin.`)}</div>` : ''}</div>`;
  }
  return '';
}
// Abo-Kalender mit Erinnerung: der einzige Weg ohne Server und Apple-Konto, auf dem iPhone vorher zu erinnern
let fcLead = '12', fcMt = 0;
function fastCalCard() {
  const url = new URL(`kalender/fasten-${TR() ? 'tr' : 'de'}-${fcLead}${fcMt ? '-mt' : ''}.ics`, location.href), ch = (on, act, v, l) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}" data-v="${v}">${l}</button>`;
  return `<div class="card"><h3>🔔 ${t('Vorher ans Fasten erinnern', 'Oruçtan önce hatırlat')}</h3><p class="small">${t('Das iPhone erinnert dich über seinen eigenen Kalender, auch wenn diese App zu ist.', 'iPhone, bu uygulama kapalıyken de kendi takviminden hatırlatır.')}</p>
  <label>${t('Wann (jeweils 18 Uhr)', 'Ne zaman (saat 18\'de)')}</label><div>${[['1', t('1 Tag vorher', '1 gün önce')], ['2', t('2 Tage vorher', '2 gün önce')], ['12', t('2 Tage und 1 Tag vorher', '2 gün ve 1 gün önce')], ['3', t('3 Tage vorher', '3 gün önce')]].map(a => ch(fcLead === a[0], 'fcL', a[0], a[1])).join('')}</div>
  <label>${t('Zusätzlich', 'Ek olarak')}</label><div>${ch(fcMt, 'fcM', 1, t('jeden Montag und Donnerstag', 'her pazartesi ve perşembe'))}</div>
  <a class="btn" style="display:inline-block;margin-top:8px;text-decoration:none" href="${url.href.replace(/^https?:/, 'webcal:')}">${t('Kalender abonnieren', 'Takvime abone ol')}</a>
  <p class="xs mut">${t('Danach „Abonnieren“ antippen. Steht dort „Hinweise entfernen“, muss es aus sein. Enthalten: Ramadan-Beginn, Şevval, Zilhicce, Arefe, Aşure und die Weißen Tage, bis 2036. Zum Ändern das alte Abo in der Kalender-App löschen und neu abonnieren.', 'Sonra „Abone Ol“a dokun. „Uyarıları sil“ seçeneği varsa kapalı olmalı. İçerik: Ramazan başı, Şevval, Zilhicce, Arefe, Aşure ve eyyâm-ı bîz, 2036\'ya kadar. Değiştirmek için Takvim uygulamasında eski aboneliği sil, yeniden abone ol.')}</p></div>`;
}
let chkOpen = false, sunOpen = false;
function chkBody(id, date) {
  const c = Content.chk[id], key = Chk.key(id, date), done = Chk.done(key), cnt = Chk.counts(key), last = Chk.lastKey(id, date), tr = TR();
  let h = `<div class="chk" data-cid="${id}" data-cdate="${D.str(date)}">`;
  if (last && Store.has(last)) { const ld = Chk.done(last); h += `<div class="box inf small">📜 ${t('Letztes Jahr: ', 'Geçen yıl: ')}${ld.size}/${c.items.length}</div>`; }
  h += `<div class="bar" style="margin-bottom:6px"><i style="width:${Math.round(done.size * 100 / c.items.length)}%"></i></div>`;
  c.items.forEach((it, i) => { const n = cnt[i] || 0;
    h += `<div class="row" style="align-items:flex-start;margin:8px 0"><input type="checkbox" data-act="chkTog" data-i="${i}" ${done.has(String(i)) ? 'checked' : ''} style="width:22px;height:22px;margin-top:2px"><div class="sp"><div class="small">${esc(tr ? it.tr : it.de)}</div>${it.src ? `<div class="xs mut">${esc(it.src)}</div>` : ''}
    ${it.count > 0 ? `<div class="row" style="margin-top:4px"><button class="btn s o" data-act="chkDec" data-i="${i}">−</button><b>${n} / ${it.count}</b><button class="btn s" data-act="chkInc" data-i="${i}">+1</button>${it.count >= 33 ? `<button class="btn s o" data-act="chk10" data-i="${i}">+10</button>` : ''}</div>` : ''}</div></div>`; });
  const note = tr ? c.noteTr : c.noteDe; if (note) h += `<div class="xs mut" style="margin-top:6px">ℹ️ ${esc(note)}</div>`;
  return h + `<div class="xs mut" style="margin-top:6px">${c.daily ? t('Haken gelten für heute.', 'İşaretler bugün için.') : t('Haken und Zähler werden gespeichert – nächstes Jahr siehst du hier, was du an diesem Tag geschafft hast.', 'İşaretler kaydedilir – gelecek yıl bu günde neler yaptığını görürsün.')}</div></div>`;
}
function chkCard(today) {
  const n = nowP(), id = checklistId(n.date, n.sec / 60, Cfg.times(n.date)); if (!id) return '';
  const c = Content.chk[id];
  return `<div class="card"><div class="row" data-act="chkOpen" style="cursor:pointer"><h3 class="sp" style="margin:0">📋 ${esc(TR() ? c.titleTr : c.titleDe)} – ${t('Checkliste', 'Kontrol listesi')}</h3><span>${chkOpen ? '▾' : '▸'}</span></div>${chkOpen ? chkBody(id, n.date) : `<div class="small mut">${t('Gebet, Dua, Zikir – zum Abhaken.', 'Namaz, dua, zikir – işaretlemek için.')}</div>`}</div>`;
}
function winStr(s, tt) { return s.win.map(w => Calc.hm(tt[w[0]] + w[1])).join(s.sep); }
function sunnahCard(tt) {
  const tr = TR(), S = Content.sun;
  return `<div class="card"><div class="row" data-act="sunOpen" style="cursor:pointer"><h3 class="sp" style="margin:0">🕰 ${t('Zusätzliche Gebete des Propheten ﷺ', 'Peygamberimizin ﷺ nafile namazları')}</h3><span>${sunOpen ? '▾' : '▸'}</span></div>
  ${sunOpen ? S.list.map(s => `<div class="row" style="align-items:flex-start;border-top:1px solid var(--line);padding:8px 0"><div style="width:92px;color:var(--pri);font-weight:600" class="small">${esc(winStr(s, tt))}</div><div class="sp"><b>${esc(tr ? s.titleTr : s.titleDe)}</b><div class="small">${esc(tr ? s.bodyTr : s.bodyDe)}</div><div class="xs mut">${esc(s.src)}</div></div></div>`).join('')
    + `<div style="border-top:1px solid var(--line);padding-top:8px"><b>${t('Jederzeit (außer Kerahat)', 'Her zaman (kerahat hariç)')}</b>${S.anytime.map(s => `<div class="small" style="margin-top:4px">• ${esc(tr ? s.titleTr : s.titleDe)}: ${esc(tr ? s.bodyTr : s.bodyDe)}<div class="xs mut">${esc(s.src)}</div></div>`).join('')}</div><div class="xs mut" style="margin-top:8px">${t('Müekked = der Prophet ﷺ ließ sie (fast) nie aus; gayr-i müekked = er betete sie manchmal. Rekat-Zahlen nach Hanefi/Diyanet.', 'Müekked = Peygamberimiz ﷺ (neredeyse) hiç terk etmedi; gayr-i müekked = bazen kıldı. Rekâtlar Hanefî/Diyanet\'e göre.')}</div>`
    : `<div class="small mut">${t('Von Teheccüd bis Vitir: wann, wie viele Rekat, mit Belegen.', 'Teheccüdden vitre: ne zaman, kaç rekât, delilleriyle.')}</div>`}</div>`;
}
function quoteCard(date) {
  const q = dailyQuote(date);
  return `<div class="card"><div class="xs mut">${t('Gedanke des Tages', 'Günün sözü')}</div>${q.ar && q.ar.length < 160 ? `<div class="ar">${esc(q.ar)}</div>` : ''}<div class="q">${esc(TR() ? q.tr : q.de)}</div><div class="xs mut">${esc(q.src)}</div></div>`;
}
function kerahatInfo(tt, m) {
  if (m >= tt.gunes && m < tt.kA) return { k: 'red', until: tt.kA };
  if (m >= tt.kB && m < tt.ogle) return { k: 'red', until: tt.ogle };
  if (m >= tt.kC && m < tt.aksam) return { k: 'red', until: tt.aksam };
  if (m >= tt.imsak && m < tt.gunes) return { k: 'org', until: tt.gunes };
  if (m >= tt.ikindi && m < tt.kC) return { k: 'org', until: tt.kC };
  return null;
}
function mountTimes() {
  const tick = () => {
    const place = Cfg.place(), n = D.nowIn(place.zone), tt = Cfg.times(n.date), list = tt.list();
    let idx = list.findIndex(v => v * 60 > n.sec), left;
    if (idx >= 0) left = list[idx] * 60 - n.sec; else { idx = 0; left = Cfg.times(D.add(n.date, 1)).imsak * 60 + 86400 - n.sec; }
    left -= (D.offsetHours(place.zone, left > 86400 - n.sec ? D.add(n.date, 1) : n.date) - D.offsetAt(place.zone, new Date())) * 3600; // Nacht der Zeitumstellung
    const s = Math.max(0, Math.floor(left)), nm = NAMES[idx];
    const el = $('#cd'); if (!el) return;
    el.textContent = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(x => String(x).padStart(2, '0')).join(':');
    const lbl = (TR() ? `<b class="n">${nm[1]}</b> vaktine` : `Bis <b class="n">${nm[0]}</b>`) + ' · <b>' + esc(place.name) + '</b> ' + (place.id === 'gps' ? '➤' : '▾'), le = $('#cdl');
    if (le.dataset.h !== lbl) { le.innerHTML = lbl; le.dataset.h = lbl; }
    document.querySelectorAll('#tms [data-i]').forEach(e => e.classList.toggle('hl', off === 0 && +e.dataset.i === idx));
    const k = kerahatInfo(tt, n.sec / 60), kb = $('#kbox');
    kb.innerHTML = k ? (k.k === 'red' ? `<div class="box red">⚠ ${t('Kerahat-Zeit: kein Gebet (auch kein Kaza) bis', 'Kerahat vakti: namaz kılınmaz, saat')} ${Calc.hm(k.until)}${k.until === tt.aksam ? t('. Das İkindi-Farz von heute darfst du noch beten.', '. Bugünün ikindi farzı yine de kılınır.') : ''}</div>`
      : `<div class="box org">${t('Nur Nafile makruh bis', 'Yalnız nafile mekruh, saat')} ${Calc.hm(k.until)} · ${t('Kaza und Farz erlaubt', 'Kaza ve farz caiz')}</div>`) : '';
    if (!tick.sky || s % 30 === 0) { tick.sky = 1; drawSky(tt, n.sec / 60); }
  };
  tick(); timers.push(setInterval(tick, 1000));
  loadDy();
  loadWeather(Cfg.place()).then(d => { if (d) { const el = $('#wxl'); if (el) el.textContent = ''; drawSky(Cfg.times(nowP().date), nowP().sec / 60); } });
}
// Diyanet-Tabelle im Hintergrund auffrischen; nach einem Fehler erst nach einer Minute erneut
let dyBusy = false, dyFail = 0;
async function loadDy() {
  const p = Cfg.place(), today = D.nowIn(p.zone).date;
  if (Cfg.source !== 'diyanet' || !p.dyId || dyBusy || Date.now() - dyFail < 60000 || !Dy.needs(p.dyId, today)) return;
  dyBusy = true; let ok = false; try { ok = await Dy.refresh(p.dyId, today); } catch (e) { dyFail = Date.now(); }
  dyBusy = false; if (ok && $('#cd') && !$('#dlg').open) render(); else if (ok) dyFail = 0;
}
function drawSky(tt, min) {
  const w = WX.data;
  const c = $('#sky'); if (!c) return; const g = c.getContext('2d'), W = c.width, H = c.height;
  const up = min >= tt.gunes && min <= tt.aksam, dusk = min > tt.aksam && min < tt.yatsi, dawn = min >= tt.imsak && min < tt.gunes;
  const dayF = up ? 1 : dusk ? 1 - (min - tt.aksam) / (tt.yatsi - tt.aksam) : dawn ? (min - tt.imsak) / (tt.gunes - tt.imsak) : 0;
  const mix = (a, b, f) => a.map((x, i) => Math.round(x + (b[i] - x) * f));
  const top = mix([8, 14, 40], [64, 140, 200], dayF), bot = mix([20, 30, 60], [180, 220, 240], dayF);
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, `rgb(${top})`); gr.addColorStop(1, `rgb(${bot})`); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  if (dayF < 0.6) { g.fillStyle = `rgba(255,255,255,${0.9 * (1 - dayF / 0.6)})`; for (let i = 0; i < 40; i++) g.fillRect((i * 97 % W), (i * 53 % (H * .6)), 2, 2); }
  const frac = up ? (min - tt.gunes) / (tt.aksam - tt.gunes) : null, hz = H * 0.72;
  if (frac !== null) { const x = W * (0.1 + 0.8 * frac), y = hz - Math.sin(Math.PI * frac) * H * 0.55; g.fillStyle = '#ffd36b'; g.beginPath(); g.arc(x, y, 22, 0, 7); g.fill(); }
  else { const nf = ((min - tt.aksam + 1440) % 1440) / ((tt.gunes - tt.aksam + 1440) % 1440); const x = W * (0.1 + 0.8 * Math.min(1, nf)), y = hz - Math.sin(Math.PI * Math.min(1, nf)) * H * 0.5; g.fillStyle = '#f1efe0'; g.beginPath(); g.arc(x, y, 16, 0, 7); g.fill(); g.fillStyle = `rgb(${top})`; g.beginPath(); g.arc(x + 7, y - 3, 14, 0, 7); g.fill(); }
  g.fillStyle = dayF > .5 ? '#5f8a62' : '#1b2a33'; g.beginPath(); g.moveTo(0, hz); g.quadraticCurveTo(W * .3, hz - 30, W * .6, hz - 6); g.quadraticCurveTo(W * .85, hz + 8, W, hz - 14); g.lineTo(W, H); g.lineTo(0, H); g.fill();
  const mx = W * .72, my = hz - 14, col = dayF > .5 ? '#f3ead2' : '#cfc7aa'; g.fillStyle = col;
  g.fillRect(mx - 46, my - 34, 92, 34); g.beginPath(); g.arc(mx, my - 34, 30, Math.PI, 0); g.fill();
  g.fillRect(mx + 52, my - 92, 9, 92); g.beginPath(); g.moveTo(mx + 50, my - 92); g.lineTo(mx + 56.5, my - 112); g.lineTo(mx + 63, my - 92); g.fill();
  const lit = !(dayF > .5); g.fillStyle = lit ? '#ffd36b' : '#7aa4c0'; for (const dx of [-30, -8, 14]) g.fillRect(mx + dx, my - 26, 10, 16);
  g.fillStyle = '#e6c575'; g.fillRect(mx - 1, my - 70, 2, 8);
  if (w) {
    const k = w.kind, cl = ['clear', 'fair'].includes(k) ? (k === 'fair' ? 0.25 : 0) : k === 'partly' ? 0.5 : 1, n = Math.round(cl * 7), sh = dayF > .5 ? [250, 250, 252] : [70, 80, 100];
    for (let i = 0; i < n; i++) { const cx = (i * 163 + 40) % W, cy = 40 + (i * 47) % 90, a = (k === 'cloudy' || k === 'rain' || k === 'heavyrain' || k === 'thunder') ? 0.85 : 0.7; g.fillStyle = `rgba(${sh},${a})`;
      [[0, 0, 26], [28, 6, 20], [-26, 8, 18], [10, -10, 20]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(cx + dx, cy + dy, r, 0, 7); g.fill(); }); }
    if (/rain|sleet|thunder/.test(k)) { g.strokeStyle = 'rgba(190,210,235,.8)'; g.lineWidth = 1.5; const cnt = k === 'heavyrain' ? 90 : k === 'lightrain' ? 30 : 55, ph = (Date.now() / 20) % 40; for (let i = 0; i < cnt; i++) { const x = (i * 71) % W, y = ((i * 37) % H + ph * 3) % (hz); g.beginPath(); g.moveTo(x, y); g.lineTo(x - 4, y + 12); g.stroke(); } }
    if (/snow|sleet/.test(k)) { g.fillStyle = '#fff'; for (let i = 0; i < 60; i++) { g.beginPath(); g.arc((i * 59) % W, ((i * 31) % H + (Date.now() / 40)) % hz, 2.2, 0, 7); g.fill(); } }
    if (k === 'fog') { g.fillStyle = 'rgba(220,225,230,.55)'; g.fillRect(0, hz - 70, W, 110); }
    if (w.temp != null) { const tx2 = Math.round(w.temp) + '°C · ' + (WX_TXT[k][TR() ? 1 : 0]); g.font = 'bold 20px sans-serif'; const bw = g.measureText(tx2).width + 24; g.fillStyle = 'rgba(15,20,35,.6)'; g.beginPath(); g.roundRect ? g.roundRect(10, 10, bw, 34, 16) : g.rect(10, 10, bw, 34); g.fill(); g.fillStyle = '#fff'; g.fillText(tx2, 22, 34); }
  }
}
function monthTable(sel) {
  const place = Cfg.place(), y = sel.getUTCFullYear(), mo = sel.getUTCMonth(), n = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate(), today = D.str(nowP().date);
  let h = `<div class="card"><h3>${new Intl.DateTimeFormat(TR() ? 'tr' : 'de', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(sel)}</h3><table><tr><th></th>${NAMES.map(x => `<th>${x[1]}</th>`).join('')}</tr>`;
  for (let d = 1; d <= n; d++) { const dt = D.utc(y, mo + 1, d); h += `<tr class="${D.str(dt) === today ? 'today' : ''}"><td>${d}</td>${Cfg.times(dt, place).list().map(v => `<td>${Calc.hm(v)}</td>`).join('')}</tr>`; }
  return h + '</table></div>';
}
function placesDialog() {
  const cur = Cfg.placeId, custom = Cfg.customPlaces(), andr = Cfg.androidPlaces();
  const land = new Intl.DisplayNames([TR() ? 'tr' : 'de'], { type: 'region' }), ln = c => { try { return land.of(c); } catch (e) { return c; } };
  const chip = p => `<button class="chip ${cur === p.id ? 'on' : ''}" data-p="${esc(p.id)}">${esc(p.name)}</button>`;
  dlg(`<h3>${t('Ort wählen', 'Konum seç')}</h3><button class="btn" id="pGps" style="width:100%">📍 ${t('Aktueller Standort (GPS)', 'Mevcut konum (GPS)')}</button>
  <label for="pCc">${t('Land', 'Ülke')}</label><select id="pCc"><option value="">${t('Alle Länder', 'Bütün ülkeler')}</option></select>
  <label for="pQ">${t('Ort suchen', 'Yer ara')}</label><input id="pQ" type="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="${t('z. B. Wetzlar, Bursa, Medina', 'ör. Bursa, Köln, Medine')}">
  <div class="small mut" id="pMsg" role="status"></div><div id="pRes"></div>
  ${custom.length || andr.length ? `<label>${t('Meine Orte', 'Konumlarım')}</label><div>${custom.map(p => chip(p) + `<button class="chip" data-del="${esc(p.id)}" aria-label="${t('Löschen', 'Sil')}: ${esc(p.name)}">🗑</button>`).join('') + andr.map(p => chip(p) + `<button class="chip" data-del="${esc(p.id)}" aria-label="${t('Löschen', 'Sil')}: ${esc(p.name)}">🗑</button>`).join('')}</div>` : ''}
  <label>${t('Schnellwahl', 'Hızlı seçim')}</label><div>${PLACES.map(chip).join('')}</div>
  <details id="dyBox"><summary class="small">${t('Aus der Diyanet-Liste (wie Android)', 'Diyanet listesinden (Android gibi)')}</summary><label for="dy0">${t('Land', 'Ülke')}</label><select id="dy0"></select><label for="dy1">${t('Region', 'Bölge / il')}</label><select id="dy1" disabled></select><label for="dy2">${t('Stadt', 'Şehir / ilçe')}</label><select id="dy2" disabled></select><div class="small mut" id="dyM" role="status"></div></details>
  <details><summary class="small">${t('Koordinaten selbst eingeben', 'Koordinatı kendin gir')}</summary><input id="cn" placeholder="${t('Name', 'Ad')}"><div class="row" style="margin-top:6px"><input id="cla" placeholder="50.58"><input id="clo" placeholder="8.67"></div><div class="small mut" id="cMsg"></div><button class="btn s g" id="cadd" style="margin-top:6px">${t('Hinzufügen', 'Ekle')}</button></details>
  <div class="xs mut" style="margin-top:8px">${t('Ortsdaten', 'Yer verileri')}: GeoNames (CC BY 4.0)</div>`, d => {
    const $$ = q => d.querySelector(q), msg = $$('#pMsg'), q = $$('#pQ'), cc = $$('#pCc'), res = $$('#pRes');
    const pick = id => { Cfg.setPlace(id); d.close(); render(); };
    const add = p => { const id = 'g' + p.cc + '_' + p.lat + '_' + p.lng; Cfg.addCustom({ id, name: p.name, lat: p.lat, lng: p.lng, zone: Geo.zone(p), cc: p.cc }); pick(id); };
    d.querySelectorAll('[data-p]').forEach(b => b.onclick = () => pick(b.dataset.p));
    d.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { (b.dataset.del.startsWith('dy:') ? Cfg.removeDy : Cfg.removeCustom)(b.dataset.del); if (Cfg.placeId === b.dataset.del) Cfg.setPlace('giessen'); render(); placesDialog(); });
    let ready = false, hits = [], tm;
    const search = () => {
      if (!ready) return;
      hits = Geo.find(q.value, cc.value);
      const typed = Geo.key(q.value).length > 1;
      msg.textContent = hits.length ? (hits.length === 40 ? t('Die 40 besten Treffer – tippe weiter, um einzugrenzen.', 'İlk 40 sonuç – daraltmak için yazmaya devam et.') : '') : typed ? t('Kein Ort gefunden. Prüfe Schreibweise und Land.', 'Yer bulunamadı. Yazımı ve ülkeyi kontrol et.') : '';
      res.innerHTML = hits.map((p, i) => { const n = Geo.near(p); return `<button class="pr" data-h="${i}"><b>${esc(p.name)}</b><span class="small mut">${esc(ln(p.cc))}${n ? ' · ' + t('bei ', 'yakını: ') + esc(n) : ''}</span></button>`; }).join('');
    };
    res.onclick = e => { const b = e.target.closest('[data-h]'); if (b) add(hits[+b.dataset.h]); };
    q.oninput = () => { clearTimeout(tm); tm = setTimeout(search, 150); }; cc.onchange = search;
    const start = () => { msg.textContent = t('Ortsliste wird geladen …', 'Yer listesi yükleniyor …');
      return Geo.load().then(() => { cc.insertAdjacentHTML('beforeend', Geo.countries().map(c => [c, ln(c)]).sort((a, b) => a[1].localeCompare(b[1], TR() ? 'tr' : 'de')).map(c => `<option value="${c[0]}">${esc(c[1])}</option>`).join('')); ready = true; msg.textContent = ''; search(); })
        .catch(() => { msg.innerHTML = t('Ortsliste nicht geladen. Beim ersten Mal brauchst du Internet.', 'Yer listesi yüklenemedi. İlk seferde internet gerekir.') + ` <button class="chip" id="pRe">${t('Nochmal', 'Tekrar')}</button>`; $$('#pRe').onclick = start; }); };
    start();
    // Land → Region → Stadt aus der Diyanet-Liste
    const S = [0, 1, 2].map(i => $$('#dy' + i)), L = [[], [], []], loc = TR() ? 'tr' : 'en', dm = $$('#dyM');
    const nice = x => ((TR() ? x.tr : x.en) || x.tr).toLocaleLowerCase(loc).replace(/\u0307/g, '').replace(/(^|[\s\-/(.])(\S)/g, (m, a, b) => a + b.toLocaleUpperCase(loc));
    const fill = async i => {
      for (let k = i; k < 3; k++) { S[k].innerHTML = ''; S[k].disabled = true; } dm.textContent = t('Lädt …', 'Yükleniyor …');
      const parent = i ? S[i - 1].value : '';
      try { const l = await [Dy.countries, Dy.states, Dy.cities][i](parent); if (i && S[i - 1].value !== parent) return;
        L[i] = l; S[i].innerHTML = `<option value="">${t('Bitte wählen', 'Seçiniz')}</option>` + l.map(x => [x.id, nice(x)]).sort((a, b) => a[1].localeCompare(b[1], loc)).map(x => `<option value="${esc(x[0])}">${esc(x[1])}</option>`).join(''); S[i].disabled = false; dm.textContent = '';
      } catch (e) { dm.innerHTML = t('Keine Verbindung zum Diyanet-Dienst.', 'Diyanet hizmetine bağlanılamadı.') + ` <button class="chip">${t('Nochmal', 'Tekrar')}</button>`; dm.querySelector('button').onclick = () => fill(i); }
    };
    $$('#dyBox').ontoggle = e => { if (e.target.open && !L[0].length) fill(0); };
    S[0].onchange = () => S[0].value && fill(1); S[1].onchange = () => S[1].value && fill(2);
    S[2].onchange = async () => { if (!S[2].value) return; const [co, st, ci] = S.map((x, i) => L[i].find(y => y.id === x.value)); dm.textContent = t('Lädt …', 'Yükleniyor …');
      try { await Geo.load(); } catch (e) { dm.textContent = t('Ortsliste nicht geladen. Bitte Internet prüfen.', 'Yer listesi yüklenemedi. İnterneti kontrol et.'); S[2].value = ''; return; }
      const cc = Geo.ccOf(co.en, co.tr), h = Geo.match([ci.en, ci.tr, st.en, st.tr], cc);
      Cfg.addDy({ id: ci.id, name: nice(ci), lat: h ? h.lat : 0, lng: h ? h.lng : 0, zone: h ? Geo.zone(h) : '', cc: h ? h.cc : cc || '' }); dyFail = 0; pick('dy:' + ci.id); };
    $$('#cadd').onclick = () => { const la = parseFloat($$('#cla').value.replace(',', '.')), lo = parseFloat($$('#clo').value.replace(',', '.')), nm = $$('#cn').value.trim();
      if (!nm || !(Math.abs(la) <= 90) || !(Math.abs(lo) <= 180)) { $$('#cMsg').textContent = t('Bitte Name, Breite und Länge eingeben.', 'Lütfen ad, enlem ve boylam gir.'); return; }
      const near = ready ? Geo.nearest(la, lo) : null, id = 'c' + Date.now(); Cfg.addCustom({ id, name: nm, lat: la, lng: lo, zone: near ? Geo.zone(near) : Intl.DateTimeFormat().resolvedOptions().timeZone, cc: near ? near.cc : '' }); pick(id); };
    $$('#pGps').onclick = () => { if (!navigator.geolocation) { msg.textContent = t('GPS nicht verfügbar', 'GPS yok'); return; } msg.textContent = t('Standort wird gesucht …', 'Konum aranıyor …');
      navigator.geolocation.getCurrentPosition(async p => { const la = p.coords.latitude, lo = p.coords.longitude; let n = null; try { await Geo.load(); n = Geo.nearest(la, lo); } catch (e) {}
        Store.set('gps_lat', la, 'f'); Store.set('gps_lng', lo, 'f'); Store.set('gps_name', n ? n.name : t('Mein Standort', 'Konumum')); Store.set('gps_cc', n ? n.cc : ''); if (d.open) pick('gps'); },
        e => { msg.textContent = e.code === 1 ? t('Standort nicht erlaubt. iPhone: Einstellungen → Datenschutz → Ortungsdienste → Safari-Websites.', 'Konum izni yok. iPhone: Ayarlar → Gizlilik → Konum Servisleri → Safari Web Siteleri.') : t('Standort nicht gefunden. Suche den Ort nach Namen.', 'Konum bulunamadı. Yeri adıyla ara.'); }, { timeout: 15000 }); };
  });
}

// ---------- Kaza ----------
const kLabel = ty => KT_LABEL[ty][TR() ? 1 : 0];
function viewKaza() {
  const rem = KT.filter(isPrayer).reduce((a, ty) => a + Kaza.remaining(ty), 0), tot = KT.filter(isPrayer).reduce((a, ty) => a + Kaza.total(ty), 0), done = KT.filter(isPrayer).reduce((a, ty) => a + Kaza.done(ty), 0);
  const today = D.str(nowP().date), tc = Kaza.countOn(today), pct = tot ? Math.min(100, Math.round(done * 100 / tot)) : 0;
  const rows = KT.map(ty => { const r = Kaza.remaining(ty), ys = Kaza.openYears(ty);
    return `<div class="kc"><div class="nm"><div><b>${esc(kLabel(ty))}</b></div><div class="xs mut">${ys.length ? ys.slice(0, 4).map(([y, n]) => (y || t('älter', 'eski')) + ': ' + n).join(' · ') : ''}</div><div class="xs mut">${t('nachgeholt', 'kılınan')}: ${Kaza.done(ty)}</div></div>
    <button class="rb m" data-act="kundo" data-t="${ty}">−</button><div class="num">${r}</div><button class="rb" data-act="kdone" data-t="${ty}">+</button></div>`; }).join('');
  const by = Kaza.doneByYear(), prod = Kaza.produced();
  return `<div class="card"><div class="row"><div class="sp"><div class="xs mut">${t('Offen (Gebete)', 'Açık (namaz)')}</div><div style="font:700 34px Georgia,serif">${rem}</div></div><div style="text-align:right"><div class="xs mut">${t('Heute', 'Bugün')}</div><div style="font:700 26px Georgia">${tc.prayers}</div></div></div>
  <div class="bar" style="margin-top:8px"><i style="width:${pct}%"></i></div><div class="xs mut">${done} / ${tot} (${pct}%)</div></div>
  <div class="card q"><i>${t('„Der schlimmste Diebstahl ist, vom eigenen Gebet zu stehlen.“', '„Hırsızlığın en kötüsü namazından çalandır.“')}</i><div class="xs mut">${t('Der Prophet ﷺ – İbn Hibbân 1888, Ahmed, Hâkim', 'Peygamberimiz ﷺ – İbn Hibbân 1888, Ahmed, Hâkim')}</div></div>
  ${kazaHistory()}
  <div class="card">${rows}<div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px"><button class="btn s" data-act="kadd">${t('Kaza hinzufügen', 'Kaza ekle')}</button><button class="btn s g" data-act="kcalc">${t('Rechner', 'Hesaplayıcı')}</button><button class="btn s o" data-act="kinit">${t('Startbestand', 'Başlangıç')}</button><button class="btn s o" data-act="knote">${t('Aus Notiz', 'Nottan')}</button></div></div>
  <div class="card"><h3>${t('Statistik', 'İstatistik')}</h3><div class="small">${t('Serie', 'Seri')}: <b>${Kaza.streak()}</b> ${t('Tage', 'gün')} · Ø 7 ${t('Tage', 'gün')}: <b>${Kaza.average(7).toFixed(1)}</b> · Ø 30: <b>${Kaza.average(30).toFixed(1)}</b> · ${t('Bester Tag', 'En iyi gün')}: <b>${Kaza.best()}</b></div>
  ${Object.keys(by).sort().reverse().map(y => `<div class="small">${y}: ${by[y][0]} ${t('Gebete', 'namaz')}, ${by[y][1]} ${t('Fastentage', 'oruç')}${prod[y] ? ` · ${t('neu entstanden', 'yeni doğan')}: ${prod[y][0]}/${prod[y][1]}` : ''}</div>`).join('')}</div>
  <div class="card"><h3>${t('Strategien', 'Stratejiler')}</h3>${Content.k2.strategies.map(s => `<details><summary>${s.icon} ${esc(tx(s.name))}</summary><p class="small">${esc(tx(s.text))}</p>${s.src ? `<div class="xs mut">${esc(s.src)}</div>` : ''}</details>`).join('')}</div>
  <div class="card"><h3>FAQ</h3>${Content.k2.faq.map(f => `<details><summary>${esc(tx(f.q))}</summary><p class="small">${esc(tx(f.a))}</p>${f.src ? `<div class="xs mut">${esc(f.src)}</div>` : ''}</details>`).join('')}</div>
  <div class="card"><h3>ⓘ Hayız / Nifas</h3><div class="small">${t('Hayız = Monatsblutung, Nifas = Wochenfluss nach der Geburt. In dieser Zeit wird kein Gebet verrichtet und die ausgefallenen Gebete werden nicht nachgeholt; ausgefallene Fastentage schon. Der Rechner zieht diese Tage ab.', 'Hayız = adet, nifas = lohusalık. Bu günlerde namaz kılınmaz ve kaza edilmez; oruç ise kaza edilir. Hesaplayıcı bu günleri düşer.')}</div></div>`;
}
const kShort = ty => kLabel(ty).split(' (')[0];
let kShown = 5;
function dayName(s) {
  const today = nowP().date, rel = s === D.str(today) ? t('Heute', 'Bugün') + ' · ' : s === D.str(D.add(today, -1)) ? t('Gestern', 'Dün') + ' · ' : '';
  return rel + D.parse(s).toLocaleDateString(TR() ? 'tr' : 'de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
}
function kazaHistory() {
  const keys = Object.keys(Kaza.days()).sort().reverse();
  const items = keys.slice(0, kShown).map(k => {
    const c = Kaza.countOn(k), parts = KT.map(ty => [ty, Kaza.countFor(k, ty)]).filter(e => e[1] > 0).map(([ty, n]) => kShort(ty) + ' ' + n);
    const rest = Kaza.unassigned(k) + Kaza.unassigned(k, true); if (rest) parts.push(t('ohne Angabe', 'diğer') + ' ' + rest);
    return `<div data-act="kday" data-d="${k}" style="padding:8px 0;border-top:1px solid rgba(128,128,128,.25);cursor:pointer"><div class="row"><b class="sp">${esc(dayName(k))}</b><b>${c.prayers + c.fasts} ✎</b></div><div class="small">${esc(parts.join(' · '))}</div></div>`;
  }).join('');
  return `<div class="card" id="khist"><h3>📅 ${t('Verlauf', 'Geçmiş')}</h3>${items || `<div class="small">${t('Noch nichts eingetragen.', 'Henüz kayıt yok.')}</div>`}<div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px"><button class="btn s" data-act="kday" data-d="${D.str(D.add(nowP().date, -1))}">${t('Nachtragen', 'Sonradan ekle')}</button>${keys.length > kShown ? `<button class="btn s o" data-act="kmore">${t('Ältere anzeigen', 'Daha eskileri göster')}</button>` : ''}</div></div>`;
}
function kazaDay(date) {
  const today = D.str(nowP().date); if (!date || date > today) date = today;
  const rows = KT.map(ty => { const n = Kaza.countFor(date, ty);
    return `<div class="kc"><div class="nm"><b>${esc(kShort(ty))}</b></div><button class="rb m" data-k="m" data-t="${ty}" ${Kaza.canRemove(date, ty) ? '' : 'disabled'}>−</button><div class="num">${n}</div><button class="rb" data-k="p" data-t="${ty}" ${Kaza.remaining(ty) > 0 ? '' : 'disabled'}>+</button></div>`; }).join('');
  const rest = Kaza.unassigned(date) + Kaza.unassigned(date, true);
  dlg(`<h3>${esc(dayName(date))}</h3><div class="row" style="gap:6px"><button class="btn s o" data-k="prev">◀</button><input type="date" id="kdate" class="sp" max="${today}" value="${date}"><button class="btn s o" data-k="next" ${date >= today ? 'disabled' : ''}>▶</button></div>${rows}${rest ? `<div class="small">${t(rest + ' ältere Einträge ohne Angabe des Gebets.', 'Hangi vakit olduğu bilinmeyen ' + rest + ' eski kayıt.')}</div>` : ''}<div class="xs mut">${t('+ = an diesem Tag nachgeholt, wird von der offenen Schuld abgezogen. − = Eintrag entfernen.', '+ = o gün kılındı, kalan borçtan düşülür. − = kaydı sil.')}</div>`, d => {
    d.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
      const k = b.dataset.k, ty = b.dataset.t;
      if (k === 'p') Kaza.markDone(ty, null, date); else if (k === 'm') Kaza.removeOn(ty, date);
      kazaDay(k === 'prev' ? D.str(D.add(D.parse(date), -1)) : k === 'next' ? D.str(D.add(D.parse(date), 1)) : date);
    });
    d.querySelector('#kdate').onchange = e => kazaDay(e.target.value);
    d.querySelector('[data-close]').onclick = () => { d.close(); render(); };
  });
}
const yearOpts = () => { const y = nowP().date.getUTCFullYear(), o = [[y, String(y)]]; for (let i = 1; i < 60; i++) o.push([y - i, String(y - i)]); o.push([0, t('älter / unbekannt', 'eski / bilinmiyor')]); return o; };
const typeOpts = () => KT.map(ty => [ty, kLabel(ty)]);
function kazaAdd() {
  ask(t('Kaza hinzufügen', 'Kaza ekle'), [{ id: 't', label: t('Gebet', 'Namaz'), type: 'select', options: typeOpts(), value: 'SABAH' }, { id: 'n', label: t('Anzahl', 'Adet'), type: 'number', value: 1 }, { id: 'y', label: t('Jahr', 'Yıl'), type: 'select', options: yearOpts(), value: nowP().date.getUTCFullYear() }],
    v => { Kaza.addDebt(v.t, Math.max(0, parseInt(v.n) || 0), +v.y); render(); });
}
function kazaInit() {
  const y = nowP().date.getUTCFullYear();
  ask(t('Startbestand (offen) für ein Jahr setzen', 'Bir yıl için başlangıç stoku'), [{ id: 't', label: t('Gebet', 'Namaz'), type: 'select', options: typeOpts(), value: 'SABAH' }, { id: 'y', label: t('Jahr', 'Yıl'), type: 'select', options: yearOpts(), value: y }, { id: 'n', label: t('Offene Anzahl in diesem Jahr', 'Bu yıl açık adet'), type: 'number', value: '' }],
    v => { const ys = Kaza.years(v.t); ys[+v.y] = Math.max(0, parseInt(v.n) || 0); Kaza.setYears(v.t, ys); render(); });
}
function kazaCalc() {
  const y = nowP().date.getUTCFullYear();
  ask(t('Kaza-Rechner (Zeitraum)', 'Kaza hesaplayıcı (dönem)'), [
    { id: 'a', label: t('Von (Datum)', 'Başlangıç'), type: 'date', value: (y - 10) + '-01-01' }, { id: 'b', label: t('Bis (Datum)', 'Bitiş'), type: 'date', value: nowP().date.toISOString().slice(0, 10) },
    { id: 'h', label: t('Abzug pro Monat: Hayız/Nifas-Tage (nur Frauen)', 'Ay başına hayız/nifas günü (yalnız kadınlar)'), type: 'number', value: Cfg.gender === 'f' ? 7 : 0 },
    { id: 'w', label: t('Beten im Zeitraum nicht verrichtet (Anteil in %)', 'Dönemde kılınmayan oran (%)'), type: 'number', value: 100 },
    { id: 'm', label: t('Modus', 'Mod'), type: 'select', options: [['add', t('Zum Bestand dazuzählen', 'Mevcuda ekle')], ['rep', t('Bestand ersetzen', 'Mevcudu değiştir')]], value: 'add' }],
    v => { const a = D.parse(v.a), b = D.parse(v.b); if (!(b >= a)) return; let days = D.diff(a, b) + 1; const months = days / 30.44, hz = Math.min(days, months * (parseFloat(v.h) || 0)); const f = Math.min(100, Math.max(0, parseFloat(v.w) || 0)) / 100;
      const n = Math.round((days - hz) * f), res = {}; const yrs = {};
      for (let d = new Date(a); d <= b; d = D.add(d, 1)) { const yy = d.getUTCFullYear(); yrs[yy] = (yrs[yy] || 0) + 1; }
      ['SABAH', 'OGLE', 'IKINDI', 'AKSAM', 'YATSI', 'VITR'].forEach(ty => { const m = {}; for (const yy in yrs) m[yy] = Math.round(yrs[yy] * (n / days)); if (v.m === 'rep') Kaza.replaceAll(ty, m); else Kaza.addAll(ty, m); });
      render(); dlg(`<p>${t('Übernommen', 'Aktarıldı')}: ${n} ${t('Tage je Gebet (inkl. Vitir)', 'gün / namaz (vitir dahil)')}.</p>`); });
}
function kazaNote() {
  ask(t('Aus Notiz einfügen', 'Nottan yapıştır'), [{ id: 'x', label: t('Text: Jahr, dann Zeilen „Sabah 361“, „Ögle 365“ … „Oruc 30“', 'Metin: yıl, sonra „Sabah 361“ … satırları'), type: 'area' }, { id: 'm', label: t('Modus', 'Mod'), type: 'select', options: [['rep', t('Bestand ersetzen', 'Mevcudu değiştir')], ['add', t('Dazuzählen', 'Ekle')]], value: 'rep' }],
    v => { const p = Kaza.parseNote(v.x); let n = 0; for (const ty in p) { n++; if (v.m === 'rep') Kaza.replaceAll(ty, p[ty]); else Kaza.addAll(ty, p[ty]); } render(); dlg(`<p>${n} ${t('Gebete/Fasten übernommen.', 'kalem aktarıldı.')}</p>`); });
}

// ---------- Zikir ----------
let zSel = null;
function viewZikir() {
  const l = Zikir.list(); if (zSel == null || !l.find(z => z.id === zSel)) zSel = l[0]?.id;
  const z = l.find(x => x.id === zSel); if (!z) return `<p>${t('Kein Zikir.', 'Zikir yok.')}</p><button class="btn" data-act="znew">+ ${t('Neu', 'Yeni')}</button>`;
  return `<div style="overflow-x:auto;white-space:nowrap">${l.map(x => `<button class="chip ${x.id === zSel ? 'on' : ''}" data-act="zsel" data-id="${x.id}">${esc(x.name.length > 22 ? x.name.slice(0, 20) + '…' : x.name)}</button>`).join('')}<button class="chip" data-act="znew">+</button></div>
  <div class="card" style="text-align:center"><div class="ar" style="text-align:center">${esc(z.ar)}</div><div class="small">${esc(TR() ? z.tr : z.de)}</div><div class="xs mut">${esc(z.src || '')}</div>
  <button class="big" id="zbtn" data-act="zinc" data-id="${z.id}">${z.count}${z.target ? `<span style="font-size:22px"> / ${z.target}</span>` : ''}</button>
  <div class="small">${t('Runden', 'Tur')}: <b>${z.rounds}</b> · ${t('Gesamt', 'Toplam')}: <b>${z.life}</b></div>
  <div class="row" style="justify-content:center;margin-top:8px"><button class="btn s o" data-act="zreset" data-id="${z.id}">${t('Zurücksetzen', 'Sıfırla')}</button><button class="btn s o" data-act="zedit" data-id="${z.id}">${t('Bearbeiten', 'Düzenle')}</button><button class="btn s o" data-act="zdel" data-id="${z.id}">🗑</button></div></div>`;
}
function zikirForm(z) {
  ask(z ? t('Zikir bearbeiten', 'Zikir düzenle') : t('Neuer Zikir', 'Yeni zikir'), [{ id: 'name', label: t('Name', 'Ad'), value: z?.name || '' }, { id: 'ar', label: t('Arabisch (optional)', 'Arapça (isteğe bağlı)'), value: z?.ar || '' }, { id: 'mean', label: t('Bedeutung', 'Anlam'), value: z ? (TR() ? z.tr : z.de) : '' }, { id: 'target', label: t('Ziel (0 = unbegrenzt)', 'Hedef (0 = sınırsız)'), type: 'number', value: z?.target ?? 33 }],
    v => { const o = { name: v.name || 'Zikir', ar: v.ar, de: v.mean, tr: v.mean, target: Math.max(0, parseInt(v.target) || 0) }; if (z) Zikir.edit(z.id, o); else { Zikir.add(o); } render(); });
}

// ---------- Kalender / Wissen / Lernen / Duas ----------
function gradeBadge(g) { const x = Content.c.grades[g]; return x ? `<span class="badge b-${g}">${esc(tx(x))}</span>` : ''; }
function practices(list) { return (list || []).map(p => `<div class="small" style="margin:6px 0">${gradeBadge(p.g)}${esc(TR() ? p.tr : p.de)}${p.src ? `<div class="xs mut">${esc(p.src)}</div>` : ''}</div>`).join(''); }
function verse(ref) { const v = Content.c.quran[ref] || Content.c2.quran[ref]; if (!v) return ''; return `<div class="q"><div class="ar">${esc(v.ar)}</div><div class="small">${esc(TR() ? v.tr : v.de)}</div><div class="xs mut">Koran ${esc(ref)}</div></div>`; }
function viewCal() {
  const today = nowP().date, evs = events(today, 400).slice(0, 14);
  return `<div class="card"><div class="mut small">${t('Heute', 'Bugün')}</div><div style="font:700 20px Georgia">${esc(Hijri.label(today))}</div><div class="small">${esc(fmtDate(today, true))}</div></div>` + fastCalCard() +
    evs.map((e, i) => { const days = D.diff(today, e.start); const when = days === 0 ? t('heute', 'bugün') : days < 0 ? t('läuft', 'devam ediyor') : t('in ', '') + days + t(' Tagen', ' gün sonra');
      return `<div class="card" data-act="ev" data-i="${i}" style="cursor:pointer"><div class="row"><b class="sp">${esc(tx(e.info.name || { de: e.info.de, tr: e.info.tr }))}${e.night ? ' 🌙' : ''}</b><span class="small mut">${when}</span></div><div class="xs mut">${esc(fmtDate(e.start, true))} · ${e.hijriYear}</div></div>`; }).join('');
}
function eventDialog(e) {
  const i = e.info; dlg(`<h3>${esc(TR() ? i.tr : i.de)}</h3><div class="small mut">${esc(fmtDate(e.start, true))}${e.night ? ' (' + t('Abend', 'akşam') + ')' : ''}</div><p class="small">${esc(TR() ? i.meaningTr : i.meaningDe)}</p>${practices(i.practices)}${(i.quran || []).map(verse).join('')}${Content.chk[i.id] ? `<h3 style="margin-top:12px">📋 ${t('Checkliste', 'Kontrol listesi')}</h3>${chkBody(i.id, e.night ? D.add(e.start, 1) : e.start)}` : ''}`);
}
function walk(v, depth = 0) {
  if (v == null) return '';
  if (typeof v === 'string') return `<div class="xs mut">${esc(v)}</div>`;
  if (Array.isArray(v)) return v.map(x => Array.isArray(x) ? `<div class="small">${x.map(esc).join(' · ')}</div>` : walk(x, depth + 1)).join('');
  if ('de' in v && 'tr' in v && Object.keys(v).length <= 2) return `<p class="small">${esc(tx(v))}</p>`;
  let h = ''; const name = v.name || v.title; if (name) h += `<div><b>${v.icon ? esc(v.icon) + ' ' : ''}${esc(tx(name))}</b></div>`;
  for (const k of Object.keys(v)) { if (['name', 'title', 'icon', 'id', 'pose', 'say'].includes(k) || typeof v[k] === 'number') continue; const x = v[k]; if (k === 'src') h += walk(x); else h += walk(x, depth + 1); }
  return depth === 0 ? h : `<div style="margin:8px 0">${h}</div>`;
}
const LEARN = [['pillars', '🕌', 'Fünf Säulen', 'Beş şart'], ['kerahat', '⏳', 'Kerahat-Zeiten', 'Kerahat vakitleri'], ['haltung', '🧎', 'Haltung im Gebet', 'Namazda duruş'], ['yeme', '🍽', 'Essen und Trinken', 'Yeme içme'], ['saat', '🌅', 'Die fünf Gebetszeiten (Said Nursi)', 'Beş vakit (Said Nursi)'], ['gleichnis', '📖', 'Gebets-Gleichnis', 'Namaz Hikâyesi'], ['esma', '✨', '99 Namen', 'Esmâ-ül Hüsnâ']];
function viewMore() {
  const hid = [[5, '🕋', 'Gebet lernen', 'Namaz öğren'], [0, '🕌', 'Gebetszeiten', 'Namaz vakitleri'], [1, '📿', 'Kaza', 'Kaza'], [2, '🤲', 'Zikir', 'Zikir'], [3, '📅', 'Kalender', 'Takvim']].filter(h => !Cfg.tabs.includes(h[0])).map(h => ['tab' + h[0], h[1], h[2], h[3]]);
  const hub = [...hid, ['learn', '🌙', 'Lernen', 'Öğren'], ['wissen', '📖', 'Wissen', 'Bilgi'], ['dua', '🤲', 'Duas', 'Dualar'], ['zekat', '💰', 'Zekat-Rechner', 'Zekât'], ['backup', '💾', 'Sicherungen', 'Yedekler'], ['set', '⚙️', 'Einstellungen', 'Ayarlar'], ['about', 'ℹ️', 'Über die Web-Version', 'Web sürümü hakkında']];
  if (!sub) return { title: t('Mehr', 'Diğer'), html: hub.map(h => `<div class="card hub" data-act="sub" data-s="${h[0]}"><span class="e">${h[1]}</span><b>${t(h[2], h[3])}</b></div>`).join('') };
  const back = `<button class="btn s o" data-act="sub" data-s="" style="margin-bottom:10px">← ${t('Zurück', 'Geri')}</button>`;
  if (sub === 'learn') return { title: t('Lernen', 'Öğren'), html: back + LEARN.map(l => `<div class="card hub" data-act="sub" data-s="learn:${l[0]}"><span class="e">${l[1]}</span><b>${t(l[2], l[3])}</b></div>`).join('') };
  if (sub.startsWith('learn:')) { const k = sub.slice(6), l = LEARN.find(x => x[0] === k); const d = Content.c2[k];
    let body = k === 'pillars' ? `<div class="card q">${esc(tx(d.hadith.text))}<div class="xs mut">${esc(d.hadith.src)}</div></div>` + d.items.map(i => `<div class="card"><h3>${i.icon} ${esc(tx(i.name))}</h3><div class="small"><b>${esc(tx(i.short))}</b></div><div class="small">${esc(tx(i.text))}</div>${i.say ? `<div class="ar">${esc(i.say)}</div>` : ''}<div class="xs mut">${esc(i.src)}</div></div>`).join('')
      : k === 'esma' ? `<div class="card">${walk({ hadith: d.hadith })}${verse(d.verse)}<div>${(d.names || []).map(n => `<div class="small">${n.map(esc).join(' – ')}</div>`).join('')}</div></div>`
      : Array.isArray(d) ? d.map(x => `<div class="card">${walk(x)}</div>`).join('') : `<div class="card">${walk(d)}</div>`;
    return { title: t(l[2], l[3]), html: `<button class="btn s o" data-act="sub" data-s="learn" style="margin-bottom:10px">← ${t('Zurück', 'Geri')}</button>` + body }; }
  if (sub === 'wissen') { const c = Content.c; return { title: t('Wissen', 'Bilgi'), html: back +
    c.knowledge.map(k => `<details class="card" data-k="${k.id}"><summary><b>${esc(tx(k))}</b></summary>${practices(k.items)}${(k.phases || []).map(p => `<details><summary>${esc(tx(p.name))}</summary>${practices(p.both)}${practices(Cfg.gender === 'f' ? p.female : p.male)}</details>`).join('')}${(k.quran || []).map(verse).join('')}</details>`).join('')
    + `<div class="card"><h3>${t('Jede Woche', 'Her hafta')}</h3>${c.weekly.map(w => `<p class="small">${esc(tx(w.text || w))}<span class="xs mut"> ${esc(w.src)}</span></p>`).join('')}</div>` }; }
  if (sub === 'dua') { const c = Content.c; return { title: t('Duas', 'Dualar'), html: back + `<h2>${t('Aus dem Koran', 'Kur\'an\'dan')}</h2>` + c.quranDuas.map(q => `<div class="card"><b>${esc(tx(q.title || q))}</b>${verse(q.ref)}</div>`).join('') + `<h2>${t('Aus dem Hadith', 'Hadisten')}</h2>` + c.hadithDuas.map(h => `<div class="card"><div class="ar">${esc(h.ar)}</div><div class="small mut"><i>${esc(h.tl)}</i></div><div class="small">${esc(tx(h.text || h))}</div><div class="xs mut">${esc(h.src)}</div></div>`).join('') }; }
  if (/^tab\d$/.test(sub)) { const n = +sub.slice(3), tt = TABS[n]; const html = n === 5 ? viewNamaz() : n === 1 ? viewKaza() : n === 2 ? viewZikir() : n === 3 ? viewCal() : viewTimes(); return { title: t(tt[1], tt[2]), html: back + html, mount: n === 0 ? mountTimes : null }; }
  if (sub === 'zekat') return { title: t('Zekat', 'Zekât'), html: back + zekatHtml() };
  if (sub === 'backup') return { title: t('Sicherungen', 'Yedekler'), html: back + `<div class="card"><h3>${t('Sicherung', 'Yedek')}</h3><p class="small">${t('Speichert Kaza, Zikir und Einstellungen in einer Datei (gleiches Format wie die Android-App). Lege die Datei über „Sichern“ in iCloud Drive oder Dateien ab.', 'Kaza, zikir ve ayarları tek dosyada saklar (Android uygulamasıyla aynı biçim). Dosyayı „Yedekle“ ile iCloud Drive veya Dosyalar\'a kaydet.')}</p><div class="row" style="flex-wrap:wrap;gap:8px"><button class="btn" data-act="bexp">${t('Sichern', 'Yedekle')}</button><button class="btn o" data-act="bimp">${t('Datei importieren', 'Dosyadan al')}</button><button class="btn o" data-act="bpaste">${t('Text einfügen', 'Metin yapıştır')}</button></div><input type="file" id="bfile" class="hide" accept=".json,application/json,text/plain,*/*"><div class="xs mut" style="margin-top:8px">${t('Letzte Sicherung', 'Son yedek')}: ${esc(Store.get('web_last_backup', t('noch nie', 'hiç')))}</div></div>` };
  if (sub === 'set') { const sel = (cur, arr, act) => arr.map(a => `<button class="chip ${cur == a[0] ? 'on' : ''}" data-act="${act}" data-v="${a[0]}">${esc(a[1])}</button>`).join('');
    return { title: t('Einstellungen', 'Ayarlar'), html: back + `<div class="card"><h3>${t('Darstellung', 'Görünüm')}</h3>${sel(Cfg.theme, [[0, t('Automatisch', 'Otomatik')], [1, t('Hell', 'Açık')], [2, t('Dunkel', 'Koyu')]], 'sTheme')}</div>
    <div class="card"><h3>${t('Reiter unten anzeigen', 'Alttaki sekmeler')}</h3><div class="small mut">${t('Nicht gewählte findest du unter „Mehr“.', 'Seçilmeyenler „Diğer“ altında.')}</div>${[[0, t('Zeiten', 'Vakitler')], [1, 'Kaza'], [5, 'Namaz'], [2, 'Zikir'], [3, t('Kalender', 'Takvim')]].map(a => `<button class="chip ${Cfg.tabs.includes(a[0]) ? 'on' : ''}" data-act="sTab" data-id="${a[0]}">${esc(a[1])}</button>`).join('')}</div>
    <div class="card"><h3>${t('Sprache', 'Dil')}</h3>${sel(Cfg.lang, [['DE', 'Deutsch'], ['TR', 'Türkçe']], 'sLang')}</div>
    <div class="card"><h3>${t('Rechtsschule (İkindi)', 'Mezhep (ikindi)')}</h3>${sel(Cfg.asr, [[1, t('Asr-ı evvel (Diyanet-Kalender)', 'Asr-ı evvel (Diyanet takvimi)')], [2, t('Asr-ı sânî (Imam Abu Hanifa)', 'Asr-ı sânî (İmam-ı Azam)')]], 'sAsr')}</div>
    <div class="card"><h3>${t('Kerahat vor Öğle', 'Öğleden önceki kerahat')}</h3>${sel(Cfg.kerNoon, [[10, t('10 Min. (Diyanet)', '10 dk (Diyanet)')], [30, t('30 Min. (vorsichtig)', '30 dk (ihtiyatlı)')], [45, t('45 Min. (streng)', '45 dk (en ihtiyatlı)')]], 'sKer')}</div>
    <div class="card"><h3>${t('Quelle der Gebetszeiten', 'Vakitlerin kaynağı')}</h3>${sel(Cfg.source, [['calc', t('Eigene Berechnung', 'Kendi hesabı')], ['diyanet', t('Diyanet-Tabelle (online)', 'Diyanet cetveli (internet)')]], 'sSrc')}<div class="small mut">${t('Damit iPhone und Android gleich sind: auf beiden dieselbe Quelle und denselben Ort wählen. Die Tabelle gilt nur für Gießen und Orte „Aus der Diyanet-Liste“.', 'iPhone ve Android aynı olsun diye: ikisinde de aynı kaynağı ve aynı konumu seç. Cetvel yalnız Gießen ve „Diyanet listesinden“ seçilen konumlar içindir.')}</div></div>
    <div class="card"><h3>${t('Berechnungsmethode', 'Hesaplama yöntemi')}</h3>${sel(Cfg.method, Calc.METHODS.map(m => [m, Calc.label(m, TR())]), 'sMethod')}</div>
    <div class="card"><h3>${t('Geschlecht (Kaza-Rechner, Lebensphasen)', 'Cinsiyet (kaza, hayat evreleri)')}</h3>${sel(Cfg.gender, [['m', t('Mann', 'Erkek')], ['f', t('Frau', 'Kadın')]], 'sGender')}</div>` }; }
  if (sub === 'about') return { title: t('Web-Version', 'Web sürümü'), html: back + `<div class="card"><p class="small">${t('Diese Web-Version enthält Gebetszeiten (eigene Berechnung oder Diyanet-Tabelle), Kaza-Tracker, Zikir, Kalender, Wissen, Duas und Zekat. Nicht möglich im Browser: Benachrichtigungen zur Gebetszeit und Widgets. Alle Daten liegen nur auf diesem Gerät – mach regelmäßig eine Sicherung.', 'Bu web sürümünde vakitler, kaza, zikir, takvim, bilgi, dualar ve zekât var. Tarayıcıda yapılamayanlar: vakit bildirimleri ve widget. Veriler yalnız bu cihazdadır – düzenli yedek al.')}</p><p class="small mut">${t('Quellen: Diyanet, Buhârî, Müslim und weitere – siehe Angaben bei den Texten.', 'Kaynaklar: Diyanet, Buhârî, Müslim vb. – metinlerin altında.')}</p></div>` };
  return { title: '', html: '' };
}

// ---------- Zekat (ohne PIN; in der Sicherung enthalten) ----------
const ZK = 'web_zekat';
function zekatData() { try { const o = localStorage.getItem(ZK); if (o && !Store.has(ZK)) { Store.set(ZK, o, 's'); } return JSON.parse(Store.get(ZK, '{}')); } catch (e) { return {}; } }
function zekatHtml() {
  const z = zekatData(), n = k => parseFloat(String(z[k] ?? '').replace(',', '.')) || 0;
  const f = (k, l) => `<label>${l}</label><input data-z="${k}" inputmode="decimal" value="${esc(z[k] ?? '')}">`;
  const gold = n('gp'), gross = n('cash') + n('bank') + n('gg') * gold + n('sg') * n('sp') + n('inv') + n('trade') + n('recv') + n('rent'), net = gross - n('debt'), nisab = 80.18 * gold, liable = gold > 0 && net >= nisab;
  return `<div class="card"><p class="small mut">${t('Wird auf diesem Gerät gespeichert und in der Sicherung mitgesichert (Datei sicher aufbewahren). Nisab nach Diyanet/Hanefi: Wert von 80,18 g Gold; Zekat 2,5 %.', 'Bu cihazda saklanır ve yedeğe dahildir (dosyayı güvende tut). Nisap: 80,18 g altın; zekât %2,5.')}</p>
  ${f('gp', t('Goldpreis pro Gramm', 'Gram altın fiyatı'))}${f('sp', t('Silberpreis pro Gramm', 'Gram gümüş fiyatı'))}${f('cash', t('Bargeld', 'Nakit'))}${f('bank', t('Bankguthaben', 'Banka'))}${f('gg', t('Gold (Gramm)', 'Altın (gram)'))}${f('sg', t('Silber (Gramm)', 'Gümüş (gram)'))}${f('inv', t('Wertpapiere / Fonds', 'Menkul'))}${f('trade', t('Handelswaren', 'Ticaret malı'))}${f('recv', t('Forderungen', 'Alacaklar'))}${f('rent', t('Gespartes aus Miete', 'Kira birikimi'))}${f('debt', t('Schulden (Abzug)', 'Borçlar (düşülür)'))}</div>
  <div class="card" id="zres"><div>${t('Vermögen netto', 'Net varlık')}: <b>${net.toFixed(2)}</b></div><div>Nisab: <b>${nisab.toFixed(2)}</b></div><div style="font:700 22px Georgia;margin-top:6px">${liable ? t('Zekat fällig: ', 'Zekât: ') + (net / 40).toFixed(2) : t('Kein Zekat fällig (unter Nisab oder Goldpreis fehlt)', 'Zekât yok (nisap altında veya altın fiyatı yok)')}</div></div>`;
}

// ---------- Namaz lernen ----------
let nzSel = 'sabah', nzPart = 0, nzAll = false;
function nzT(id) { const x = Content.nz.texts[id]; return x; }
function nzTextHtml(x) { return `<div style="margin-top:8px"><div class="small" style="color:var(--gold);font-weight:600">${esc(TR() ? x.ntr : x.nde)}</div><div style="font-style:italic">${esc(x.tl)}</div><div class="small mut">${esc(TR() ? x.tr : x.de)}</div>${x.src ? `<div class="xs" style="color:var(--gold)">${esc(x.src)}</div>` : ''}</div>`; }
function viewNamaz() {
  const nz = Content.nz, tr = TR(), fem = Cfg.gender === 'f';
  const chips = [...nz.prayers.map(p => [p.id, tr ? p.tr : p.de]), ['basics', t('Grundlagen', 'Temel bilgiler')], ['texts', t('Texte', 'Metinler')]]
    .map(([id, n]) => `<button class="chip ${nzSel === id ? 'on' : ''}" data-act="nzSel" data-v="${id}">${esc(n)}</button>`).join('');
  let h = `<div style="white-space:nowrap;overflow-x:auto;margin-bottom:6px">${chips}</div>`;
  const p = nz.prayers.find(x => x.id === nzSel);
  if (p) {
    h += `<div class="card" style="background:var(--priC)"><div class="small">${esc(tr ? p.itr : p.ide)}</div></div>`;
    if (p.parts.length > 1) h += `<div style="white-space:nowrap;overflow-x:auto;margin-bottom:6px">${p.parts.map((q, i) => `<button class="chip ${nzPart === i ? 'on' : ''}" data-act="nzPart" data-id="${i}">${i + 1}. ${esc(tr ? q.tr : q.de)}${q.rek ? ' · ' + q.rek : ''}</button>`).join('')}</div>`;
    const q = p.parts[nzPart] || p.parts[0], note = tr ? q.ntr : q.nde;
    h += `<div style="margin:4px 0 8px">${gradeBadge(q.g)}<b>${esc(tr ? q.tr : q.de)} · ${q.rek ? q.rek + ' ' + t('Rekat', 'rekât') : t('4 Tekbire', '4 tekbir')}</b>${note ? `<div class="small" style="margin-top:4px">${esc(note)}</div>` : ''}</div>`;
    h += `<button class="chip ${nzAll ? 'on' : ''}" data-act="nzAll">📖 ${nzAll ? t('Texte einklappen', 'Metinleri gizle') : t('Alle Texte zum Mitlesen anzeigen', 'Tüm metinleri göster')}</button>`;
    let last = -1; const firstReal = q.steps.findIndex(s => s.r > 0);
    q.steps.forEach((s, i) => {
      if (s.r !== last) { last = s.r; const head = s.r > 0 ? `${s.r}. ` + (q.rek ? t('Rekat', 'Rekât') : 'Tekbir') : (i < firstReal ? t('Vorbereitung', 'Hazırlık') : t('Nach dem Gebet', 'Namazdan sonra')); h += `<div style="color:var(--gold);font-weight:700;margin:12px 0 6px">${head}</div>`; }
      const how = tr ? s.htr : s.hde, w = tr ? s.wtr : s.wde, xs = (s.x || []).map(nzT).filter(Boolean);
      h += `<div class="card" style="padding:12px;margin-bottom:8px"><div style="display:flex;gap:8px;align-items:center"><b style="color:var(--gold);width:24px">${i + 1}</b><b style="flex:1">${esc(tr ? s.tr : s.de)}</b>${gradeBadge(s.g)}</div>`
        + (how ? `<div class="small" style="margin-top:4px">${esc(how)}</div>` : '') + (fem && w ? `<div class="small" style="margin-top:4px;color:var(--pri)">♀ ${esc(w)}</div>` : '')
        + (xs.length ? `<details ${nzAll ? 'open' : ''} style="margin-top:6px"><summary class="small" style="color:var(--gold);cursor:pointer">📖 ${xs.map(x => esc(tr ? x.ntr : x.nde)).join(' · ')}</summary>${xs.map(nzTextHtml).join('')}</details>` : '') + `</div>`;
    });
  } else if (nzSel === 'basics') {
    h += `<div style="margin-bottom:8px">${['farz', 'vacip', 'sunnet', 'mustehab', 'mubah'].map(gradeBadge).join('')}</div>`;
    h += nz.basics.map(b => `<div class="card"><b>${esc(tr ? b.tr : b.de)}</b>${practices(b.items)}</div>`).join('');
  } else h += nz.order.map(id => nzT(id)).filter(Boolean).map(x => `<div class="card">${nzTextHtml(x)}</div>`).join('');
  return h + `<p class="xs mut">${esc(nz.src)}</p>`;
}

// ---------- Sicherung ----------
async function exportBackup() {
  const json = Store.exportJson(), name = 'ibadet-sicherung-' + D.str(nowP().date) + '.json', file = new File([json], name, { type: 'application/json' });
  Store.set('web_last_backup', new Date().toLocaleString(TR() ? 'tr' : 'de'));
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); render(); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove(); render();
}
function doImport(txt) { const n = Store.importJson(txt); dlg(n < 0 ? t('Ungültige Datei.', 'Geçersiz dosya.') : `${n} ${t('Werte übernommen.', 'değer alındı.')}`); if (n >= 0) { shell(); } }

// ---------- Ereignisse ----------
document.addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.z; if (k) { const z = zekatData(); z[k] = e.target.value; Store.set(ZK, JSON.stringify(z), 's'); const r = $('#zres'); if (r) { const tmp = document.createElement('div'); tmp.innerHTML = zekatHtml(); r.innerHTML = tmp.querySelector('#zres').innerHTML; } } });
document.addEventListener('change', e => { if (e.target.id === 'bfile' && e.target.files[0]) { const fr = new FileReader(); fr.onload = () => doImport(String(fr.result)); fr.readAsText(e.target.files[0]); } });
document.addEventListener('click', e => {
  const nb = e.target.closest('[data-tab]'); if (nb) { tab = +nb.dataset.tab; sub = ''; shell(); return; }
  const el = e.target.closest('[data-act]'); if (!el) return; const a = el.dataset.act, id = +el.dataset.id, v = el.dataset.v;
  switch (a) {
    case 'nzSel': nzSel = v; nzPart = 0; render(); $('#main').scrollTop = 0; break; case 'nzPart': nzPart = id; render(); break;
    case 'nzAll': nzAll = !nzAll; render(); break;
    case 'chkOpen': chkOpen = !chkOpen; render(); break; case 'sunOpen': sunOpen = !sunOpen; render(); break;
    case 'chkTog': case 'chkInc': case 'chkDec': case 'chk10': {
      const box = el.closest('.chk'), cid = box.dataset.cid, date = D.parse(box.dataset.cdate), k = Chk.key(cid, date), done = Chk.done(k), cnt = Chk.counts(k), i = el.dataset.i, it = Content.chk[cid].items[+i], n = cnt[i] || 0;
      if (a === 'chkTog') { done.has(i) ? done.delete(i) : done.add(i); }
      else if (a === 'chkDec') cnt[i] = Math.max(0, n - 1);
      else { const add = a === 'chk10' ? 10 : 1; cnt[i] = n + add; Store.set('zikir_last', Date.now(), 'l'); if (cnt[i] >= it.count) done.add(i); }
      Chk.save(k, done, cnt); const tmp = document.createElement('div'); tmp.innerHTML = chkBody(cid, date); box.replaceWith(tmp.firstChild); break; }
    case 'prev': off--; render(); break; case 'next': off++; render(); break; case 'today': e.stopPropagation(); off = 0; render(); break;
    case 'cal': tab = 3; shell(); break; case 'places': placesDialog(); break;
    case 'month': { const b = $('#monthBox'); b.innerHTML = b.innerHTML ? '' : monthTable(D.add(nowP().date, off)); break; }
    case 'kdone': Kaza.markDone(el.dataset.t); render(); break; case 'kundo': Kaza.undo(el.dataset.t); render(); break;
    case 'kday': kazaDay(el.dataset.d); break; case 'kmore': kShown += 30; render(); break;
    case 'kadd': kazaAdd(); break; case 'kinit': kazaInit(); break; case 'kcalc': kazaCalc(); break; case 'knote': kazaNote(); break;
    case 'zsel': zSel = id; render(); break; case 'zinc': { const r = Zikir.inc(id); if (r && navigator.vibrate) navigator.vibrate(120); render(); break; }
    case 'zreset': Zikir.reset(id); render(); break; case 'znew': zikirForm(null); break; case 'zedit': zikirForm(Zikir.list().find(z => z.id === id)); break;
    case 'zdel': if (confirm(t('Diesen Zikir löschen?', 'Bu zikir silinsin mi?'))) { Zikir.del(id); zSel = null; render(); } break;
    case 'fcL': fcLead = v; render(); break; case 'fcM': fcMt = fcMt ? 0 : 1; render(); break;
    case 'ev': eventDialog(events(nowP().date, 400).slice(0, 14)[+el.dataset.i]); break;
    case 'sub': sub = el.dataset.s; render(); $('#main').scrollTop = 0; break;
    case 'sTheme': Cfg.setTheme(+v); applyTheme(); render(); break; case 'sLang': Cfg.setLang(v); shell(); break; case 'sAsr': Cfg.setAsr(+v); render(); break; case 'sKer': Cfg.setKerNoon(+v); render(); break;
    case 'sTab': Cfg.toggleTab(id); shell(); break;
    case 'sSrc': Cfg.setSource(v); dyFail = 0; render(); break; case 'sMethod': Cfg.setMethod(v); render(); break; case 'sGender': Cfg.setGender(v); render(); break;
    case 'bexp': exportBackup(); break; case 'bimp': $('#bfile').click(); break; case 'bpaste': ask(t('Sicherungs-Text einfügen', 'Yedek metni'), [{ id: 'x', label: 'JSON', type: 'area' }], v2 => doImport(v2.x)); break;
  }
});
$('#bTheme').onclick = () => { const dark = document.documentElement.classList.contains('dark'); Cfg.setTheme(dark ? 1 : 2); applyTheme(); render(); };
$('#bLang').onclick = () => { Cfg.setLang(Cfg.lang === 'DE' ? 'TR' : 'DE'); shell(); };
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

// ---------- Start ----------
(async () => {
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  await loadContent(); shell();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
