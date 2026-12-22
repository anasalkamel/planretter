// Page. build_single.mjs joins core.js, table.js and this file; the engine also runs as text in a worker.
const DEMO = `Vorbereitung;Beginn;Ende;Prüfling;Fach;Prüfer;Vorsitz;Protokoll;Raum
07:30;08:00;08:30;Hugo P.;Mathe;Ilic;Celik;Farah;A 101
07:30;08:00;08:30;Emil S.;Biologie;Krause;Ehlers;Jung;A 102
08:00;08:30;09:00;Jonas R.;Mathe;Ilic;Hansen;Celik;A 101
08:00;08:30;09:00;Milan V.;Biologie;Ehlers;Brandt;Farah;A 102
08:30;09:00;09:30;Amira B.;Englisch;Jung;Ilic;Krause;A 102
08:30;09:00;09:30;Quirin Z.;Deutsch;Hansen;Dorn;Gruber;A 103
09:00;09:30;10:00;Clara W.;Englisch;Dorn;Brandt;Gruber;A 102
09:00;09:30;10:00;Karim H.;Mathe;Ilic;Hansen;Ehlers;A 103
09:30;10:00;10:30;Fatma Y.;Deutsch;Brandt;Dorn;Ilic;A 102
09:30;10:00;10:30;Rana E.;Englisch;Jung;Hansen;Gruber;A 103
10:00;10:30;11:00;Greta L.;Physik;Gruber;Brandt;Dorn;A 102
10:00;10:30;11:00;Lea T.;Mathe;Celik;Krause;Jung;A 103
10:30;11:00;11:30;Ben K.;Physik;Gruber;Hansen;Krause;A 101
10:30;11:00;11:30;Oskar G.;Mathe;Ilic;Farah;Dorn;A 103
11:00;11:30;12:00;Nora F.;Biologie;Krause;Brandt;Hansen;A 101
11:00;11:30;12:00;Tilda N.;Mathe;Celik;Gruber;Ilic;A 102
11:00;11:30;12:00;Deniz A.;Englisch;Dorn;Ehlers;Jung;A 103
11:30;12:00;12:30;Paula D.;Mathe;Ilic;Gruber;Celik;A 101
11:30;12:00;12:30;Samuel O.;Biologie;Ehlers;Krause;Jung;A 102
11:30;12:00;12:30;Ida M.;Deutsch;Hansen;Brandt;Dorn;A 103`;
const ROLE = { skip: 'nicht nötig', date: 'Datum', start: 'Beginn', end: 'Ende', dur: 'Dauer in Minuten', prep: 'Beginn der Vorbereitung', lead: 'Minuten Vorbereitung', cand: 'Prüfling, Eltern, Kunde', first: 'Vorname des Prüflings', staff: 'Prüfer, Lehrkraft', room: 'Raum' };
const $ = q => document.querySelector(q), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
let intro = [], rows = [], roles = [], data = null, events = [], locks = new Set(), F = {}, asks = {}, clock25 = 0, worker = null, shown = null;

// ---------- 1. the table ----------
function take(text) {
  $('#text').value = text; rows = cells(text); intro = rows.splice(0, headline(rows)); roles = rows.length > 1 ? guess(rows) : []; events = []; locks = new Set(); F = {}; asks = {};
  $('#clear').hidden = !text.trim(); understand(true);
}
function understand(first) {
  stopSearch(); clearResult(); $('#wrong').textContent = '';
  const report = $('#report'), cols = $('#columns');
  if (!$('#text').value.trim()) { rows = []; cols.innerHTML = report.innerHTML = ''; $('#rest').hidden = true; data = null; return; }
  if (rows.length < 2) { cols.innerHTML = ''; report.innerHTML = '<p class="bad">Ich brauche eine Zeile mit Überschriften und darunter mindestens einen Termin.</p>'; $('#rest').hidden = true; data = null; return; }
  if (first) cols.innerHTML = `<div class="cols">${rows[0].map((h, i) => `<label>${esc(h || 'Spalte ' + (i + 1))}<select data-col="${i}">${ROLES.map(r => `<option value="${r}"${r === roles[i] ? ' selected' : ''}>${ROLE[r]}</option>`).join('')}</select></label>`).join('')}</div><p class="hint">Bitte kurz prüfen, ob die Spalten richtig erkannt sind.</p>`;
  const has = r => roles.includes(r), single = ['date', 'start', 'end', 'dur', 'prep', 'lead', 'first', 'room'].filter(r => roles.filter(q => q === r).length > 1), miss = [];
  if (!has('start')) miss.push('Welche Spalte enthält den Beginn?');
  if (!has('staff') && !has('cand')) miss.push('Welche Spalten enthalten Personen? Jeder Termin braucht eine eigene Zeile, eine Tabelle mit einer Spalte je Lehrkraft geht nicht.');
  for (const r of single) miss.push(`„${ROLE[r]}“ darf nur einmal vorkommen.`);
  data = miss.length ? null : read(rows, roles, +F.len || 0, asks.group === 'one');
  const both = data ? [...new Set(data.plan.flatMap(q => q.cands))].filter(c => data.plan.some(q => q.staff.includes(c))) : [];
  if (data) { data.open = []; if (asks.same === 'two') for (const q of data.plan) q.cands = q.cands.map(c => both.includes(c) ? c + ' (Prüfling)' : c); }
  if (data && !data.plan.length && data.faults.every(f => f.f === 'end') && data.faults.length) { report.innerHTML = `<label class="hint">Wie viele Minuten dauert ein Termin? <input id="len" inputmode="numeric" style="width:6em" value="${esc(F.len ?? '')}"></label>`; $('#rest').hidden = true; return; }
  const text = { start: 'Beginn nicht lesbar', end: 'Ende fehlt oder liegt nicht nach dem Beginn', prep: 'Vorbereitung nicht lesbar oder nach dem Beginn' };
  const ask = (key, question, list) => { if (!asks[key]) data.open.push(question); return `<label class="ask">${question}<select data-ask="${key}"><option value="">Bitte wählen</option>${list.map(([v, s]) => `<option value="${v}"${asks[key] === v ? ' selected' : ''}>${s}</option>`).join('')}</select></label>`; };
  report.innerHTML = miss.map(m => `<p class="bad">${m}</p>`).join('') + (data ? `<p>${many(data.plan.length, 'Termin', 'Termine')} gelesen${data.days.length > 1 ? ` an ${data.days.length} Tagen` : ''}.</p>` + (data.faults.length ? `<p class="bad">Nicht lesbar: ${data.faults.slice(0, 8).map(f => `Zeile ${f.line + intro.length} (${text[f.f]})`).join(', ')}${data.faults.length > 8 ? ' und ' + (data.faults.length - 8) + ' weitere' : ''}.</p>` + ask('faults', 'Was sind diese Zeilen?', [['skip', 'Keine Termine, weglassen']]) + '<p class="hint">Sind es Termine, bitte oben im Text berichtigen. Sonst könnte der neue Plan mit ihnen zusammenstoßen.</p>' : '')
    + (data.twins ? ask('group', `${many(data.twins, 'Zeile hat', 'Zeilen haben')} dieselbe Zeit, denselben Raum und dieselben Lehrkräfte wie eine andere. Was ist das?`, [['one', 'Gruppe: zusammen ein Termin'], ['two', 'Versehentlich doppelt belegt']]) : '')
    + (both.length ? ask('same', `${both.slice(0, 5).map(esc).join(', ')}${both.length > 5 ? ' und weitere' : ''}: steht als Lehrkraft und als Prüfling oder Eltern im Plan. Ist das dieselbe Person?`, [['one', 'Ja, dieselbe Person'], ['two', 'Nein, nur derselbe Name']]) : '') : '');
  if (data && data.plan.length > 400) { report.innerHTML += '<p class="bad">Mehr als 400 Termine schafft PlanRetter nicht. Bitte nur die betroffenen Tage einfügen.</p>'; data = null; }
  $('#rest').hidden = !data?.plan.length; if (!data?.plan.length) { data = null; return; }
  const f = frame(data.plan), p = data.plan, crew = [...new Set(p.flatMap(q => q.staff))].sort((a, b) => a.localeCompare(b, 'de'));
  report.innerHTML += `<p class="hint">${p.some(q => q.cands.length) ? '' : 'Keine Prüflinge oder Eltern erkannt, ihre Überschneidungen werden nicht geprüft. '}${crew.length ? `Erkannte Lehrkräfte (${crew.length}): ${crew.map(esc).join(' · ')}. Jede Person muss überall gleich geschrieben sein.` : 'Keine Lehrkräfte erkannt.'}</p>`;
  F = { from: clock(f.from), to: clock(f.to), step: f.step, gap: 0, rest: 0, pFrom: f.pause ? clock(f.pause[0]) : '', pTo: f.pause ? clock(f.pause[1]) : '', more: '', now: '', nowDay: 0, len: F.len };
  const all = k => [...new Set(p.flatMap(k))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'de'));
  $('#people').innerHTML = all(q => [...q.staff, ...q.cands]).map(n => `<option value="${esc(n)}">`).join(''); $('#rooms').innerHTML = all(q => [q.room]).map(n => `<option value="${esc(n)}">`).join('');
  if (!events.length) events = [{ kind: 'person', who: '', day: -1, from: '', to: '', subs: '' }];
  locks = new Set(); drawEvents(); drawFrame(); drawLocks();
}

// ---------- 2. what happened ----------
const dayPick = (at, v, any) => data.days.length < 2 ? '' : `<label>Tag<select data-at="${at}">${any ? `<option value="-1">alle Tage</option>` : ''}${data.days.map((d, i) => `<option value="${i}"${+v === i ? ' selected' : ''}>${esc(d)}</option>`).join('')}</select></label>`;
const box = (label, at, v, more = '') => `<label>${label}<input data-at="${at}" value="${esc(v ?? '')}" ${more}></label>`;
function drawEvents() {
  $('#events').innerHTML = events.map((e, i) => `<div class="event${data.days.length > 1 ? ' days' : ''}">${box(e.kind === 'person' ? 'Wer fehlt?' : 'Welcher Raum ist gesperrt?', `events.${i}.who`, e.who, `list="${e.kind === 'person' ? 'people' : 'rooms'}" autocomplete="off"`)}${dayPick(`events.${i}.day`, e.day, true)}${box('von (leer: ganzer Tag)', `events.${i}.from`, e.from, 'placeholder="8:00"')}${box('bis', `events.${i}.to`, e.to, 'placeholder="10:00"')}${e.kind === 'person' ? box('Ersatz, falls vorhanden', `events.${i}.subs`, e.subs, 'placeholder="Name; Name" class="subsIn"').replace('<label>', '<label class="subs">') : '<span class="subs"></span>'}<button type="button" class="x" data-drop="${i}" aria-label="Eintrag entfernen">×</button></div>`).join('');
}
function drawFrame() {
  $('#frame').innerHTML = box('Früheste Zeit', 'F.from', F.from) + box('Späteste Zeit', 'F.to', F.to) + box('Pause von', 'F.pFrom', F.pFrom) + box('Pause bis', 'F.pTo', F.pTo) + box('Raster in Minuten', 'F.step', F.step, 'inputmode="numeric"') + box('Pause zwischen zwei Terminen einer Lehrkraft (Min.)', 'F.gap', F.gap, 'inputmode="numeric"') + box('Pause zwischen zwei Terminen eines Prüflings (Min.)', 'F.rest', F.rest, 'inputmode="numeric"') + box('Weitere freie Räume', 'F.more', F.more, 'placeholder="A 104; A 105"');
  $('#now').innerHTML = box('Am Tag selbst: Wie spät ist es? Alles davor bleibt, wie es ist.', 'F.now', F.now, 'placeholder="leer: noch nichts gelaufen"') + dayPick('F.nowDay', F.nowDay, false).replace('>Tag<', '>an diesem Tag<');
}
const when = (m, len) => `${data.days.length > 1 ? data.days[Math.floor(m / 1440)] + ', ' : ''}${clock(m % 1440)}${len ? '–' + clock(m % 1440 + len) : ''}`, title = q => q.cands.join(', ') || q.staff.join(', ');
const drawLocks = () => { $('#locks').innerHTML = data.plan.map((q, i) => `<label><input type="checkbox" data-lock="${i}"${locks.has(i) ? ' checked' : ''}>${esc(when(q.start))} ${esc(title(q))}</label>`).join(''); };

// form -> world for the engine; returns a text if something is wrong
function world() {
  const time = (s, name) => { const c = clocks(s); if (!String(s).trim()) return null; if (c.length !== 1) throw `${name}: „${s}“ ist keine Uhrzeit.`; return c[0]; }, num = (s, name, lo, hi) => { if (!/^\d+$/.test(String(s).trim()) || +s < lo || +s > hi) throw `${name}: Bitte eine Zahl von ${lo} bis ${hi}.`; return +s; };
  if (data.open.length) throw 'Bitte zuerst oben beantworten: ' + data.open[0];
  const p = data.plan, D = data.days.length, known = new Set(p.flatMap(q => [...q.staff, ...q.cands])), places = [...new Set(p.map(q => q.room))].filter(Boolean), staff = new Set(p.flatMap(q => q.staff));
  const from = time(F.from, 'Früheste Zeit'), to = time(F.to, 'Späteste Zeit'), a = time(F.pFrom, 'Pause von'), b = time(F.pTo, 'Pause bis');
  if (from === null || to === null || from >= to) throw 'Die späteste Zeit muss nach der frühesten liegen.';
  if ((a === null) !== (b === null) || (a !== null && a >= b)) throw 'Bitte bei der Pause Anfang und Ende prüfen.';
  const pa = a === null ? 0 : Math.max(a, from), pb = a === null ? 0 : Math.min(b, to), cut = pb > pa;
  const w = { step: num(F.step, 'Raster', 5, 120), gap: num(F.gap, 'Pause einer Lehrkraft', 0, 240), rest: num(F.rest, 'Pause eines Prüflings', 0, 600), windows: [], rooms: [...new Set([...places, ...names(F.more)])], away: [], shut: [], past: [], now: -1e9, fixed: [...locks] };
  for (let d = 0; d < D; d++) for (const [x, y] of cut ? [[from, pa], [pb, to]] : [[from, to]]) if (y > x) w.windows.push([d * 1440 + x, d * 1440 + y]);
  for (const e of events) {
    const who = e.who.replace(/\s+/g, ' ').trim(); if (!who) continue;
    const room = e.kind === 'room'; if (room ? !places.includes(who) && !w.rooms.includes(who) : !known.has(who)) throw `„${who}“ steht nicht im Plan. Bitte genau so schreiben wie in der Tabelle.`;
    const x = time(e.from, 'von') ?? 0, y = time(e.to, 'bis') ?? 1440; if (x >= y) throw `Bei „${who}“ liegt „bis“ nicht nach „von“.`;
    const subs = room ? [] : names(e.subs).filter(n => n !== who); if (subs.length && !staff.has(who)) throw `Für „${who}“ kann es keinen Ersatz geben, weil es keine Lehrkraft ist.`; if (subs.length > 8) throw 'Bitte höchstens 8 Namen als Ersatz.';
    for (let d = 0; d < D; d++) if (+e.day < 0 || +e.day === d) (room ? w.shut : w.away).push({ [room ? 'room' : 'who']: who, from: d * 1440 + x, to: d * 1440 + y, subs });
  }
  const now = time(F.now, 'Schon gelaufen'); if (now !== null) { w.now = +F.nowDay * 1440 + now; w.past = p.map((q, i) => q.start - q.lead < w.now ? i : -1).filter(i => i >= 0); }
  return w;
}

// ---------- 3. search and result ----------
const source = URL.createObjectURL(new Blob([ENGINE + '\nonmessage = e => postMessage(repair(e.data.plan, e.data.w));'], { type: 'text/javascript' }));
function stopSearch() { clearTimeout(clock25); worker?.terminate(); worker = null; $('#busy').hidden = true; $('#go').disabled = false; }
function clearResult() { shown = null; $('#result').innerHTML = ''; }
function start() {
  $('#wrong').textContent = ''; clearResult(); let w;
  try { w = world(); } catch (e) { if (typeof e !== 'string') throw e; $('#wrong').textContent = e; return; }
  const plan = data.plan.map(({ rows: r, ...q }) => q), hurt = broken(plan, w);
  if (!hurt.length) { $('#result').innerHTML = '<div class="card"><p class="big">Der Plan geht auf, es muss sich nichts ändern.</p><p>Keine Person und kein Raum ist doppelt belegt, und kein Termin fällt in eine eingetragene Fehlzeit.</p></div>'; $('#result').focus(); return; }
  $('#busy').hidden = false; $('#go').disabled = true; delete document.body.dataset.done;
  worker = new Worker(source);
  worker.onmessage = e => { stopSearch(); show(e.data, w, hurt); document.body.dataset.done = '1'; };
  worker.onerror = e => { stopSearch(); e.preventDefault(); $('#wrong').textContent = /teams/.test(e.message) ? 'Zu viele Möglichkeiten für den Ersatz. Bitte weniger Namen eintragen.' : 'Die Suche ist abgebrochen: ' + e.message; };
  clock25 = setTimeout(() => { stopSearch(); $('#wrong').textContent = 'Der Plan ist zu groß für die Suche. Bitte nur die betroffenen Tage einfügen oder das Raster vergrößern.'; }, 25000);
  worker.postMessage({ plan, w });
}
const many = (n, one, more) => n === 1 ? '1 ' + one : n + ' ' + more;
function reason(q, w) { // why a single appointment has no place at all
  if (locks.has(data.plan.indexOf(q))) return 'Er ist als nicht verschiebbar markiert.';
  return `Zu keiner Zeit sind ${[...q.staff, ...q.cands].map(esc).join(', ')} und ein Raum innerhalb der Rahmenzeiten frei.`;
}
function show(r, w, hurt) {
  const p = data.plan, list = p.map((q, i) => ({ q, n: r.plan[i], i })), moved = list.filter(x => x.n?.moved).sort((a, b) => a.n.start - b.n.start), swap = list.filter(x => x.n && x.n.swapped), none = list.filter(x => !x.n);
  const full = !none.length, head = !moved.length ? (full ? 'Kein Termin bekommt eine neue Zeit oder einen neuen Raum.' : 'Kein Termin lässt sich sinnvoll verschieben.') : `${many(moved.length, 'Termin bekommt', 'Termine bekommen')} eine neue Zeit oder einen neuen Raum.`;
  const proof = !full ? (r.never ? 'Ein Plan, in dem alle Termine Platz finden, ist mit diesen Angaben nicht möglich.' : 'Vielleicht gibt es einen vollständigen Plan, in der Suchzeit wurde keiner gefunden.') : !moved.length ? '' : r.proven ? 'Weniger geht nicht: PlanRetter hat alle Möglichkeiten mit weniger Änderungen ausgeschlossen.' : `Ausgeschlossen sind Pläne mit weniger als ${many(r.atLeast, 'Änderung', 'Änderungen')}. Dazwischen könnte es noch einen besseren geben.`;
  const cell = (a, b) => a === b ? esc(a) : `<s>${esc(a)}</s> <mark>${esc(b)}</mark>`, team = x => x.q.staff.map((s, k) => cell(s, x.n.staff[k])).join(', '), hasRoom = p.some(q => q.room);
  const table = l => `<div class="scroll" tabindex="0"><table><tr><th>${p.some(q => q.cands.length) ? 'Termin' : 'Personen'}</th><th>Zeit</th>${hasRoom ? '<th>Raum</th>' : ''}<th>Beteiligte</th></tr>${l.map(x => `<tr><td>${esc(title(x.q))}</td><td>${cell(when(x.q.start, x.q.len), when(x.n.start, x.n.len))}</td>${hasRoom ? `<td>${cell(x.q.room || '–', x.n.room || '–')}</td>` : ''}<td>${team(x)}</td></tr>`).join('')}</table></div>`;
  const only = swap.filter(x => !x.n.moved), why = [...new Set(hurt.filter(b => b.why === 'double').map(b => `${b.who} (${title(p[b.i])} und ${title(p[b.j])})`))];
  shown = { r, moved, swap, none };
  $('#result').innerHTML = `<div class="card"><p class="big">${head}</p>${none.length ? `<p class="bad">Ohne Platz: ${none.map(x => `${esc(title(x.q))} (${esc(when(x.q.start))})`).join(', ')}</p>` : ''}<p>${proof}</p>
    ${none.length ? r.alone.map(i => `<p>${esc(title(p[i]))}: ${reason(p[i], w)}</p>`).join('') + '<p>Was helfen kann: Ersatz eintragen, die späteste Zeit nach hinten legen oder einen weiteren Raum angeben.</p>' : ''}
    ${why.length ? `<p>Schon im alten Plan doppelt belegt: ${why.slice(0, 5).map(esc).join('; ')}${why.length > 5 ? ' und ' + (why.length - 5) + ' weitere' : ''}.</p>` : ''}
    ${moved.length ? `<h3>Neue Zeit oder neuer Raum</h3>${table(moved)}` : ''}${only.length ? `<h3>Nur Ersatz, Zeit und Raum bleiben</h3>${table(only)}` : ''}
    <div class="row noprint"><button type="button" class="btn" data-out="csv">Neuen Plan als CSV</button><button type="button" class="btn ghost" data-out="copy">Neuen Plan kopieren (für Excel)</button><button type="button" class="btn ghost" data-out="tell">Nachrichten kopieren</button><button type="button" class="btn ghost" data-out="print">Drucken</button><span id="said" role="status"></span></div></div>
    <div class="card"><h2>Der neue Plan</h2>${lanes(r.plan)}<ul class="legend"><li><i></i>unverändert</li><li><i class="n"></i>neu</li><li><i class="g"></i>alter Platz</li></ul></div>`;
  $('#result').focus();
}
function lanes(out) {
  const p = data.plan, hasRoom = p.some(q => q.room), key = q => hasRoom ? q.room || 'ohne Raum' : q.staff[0] ?? 'ohne Person', used = out.filter(Boolean), all = [...p, ...used], from = Math.floor(Math.min(...all.map(q => q.start % 1440)) / 60) * 60, to = Math.ceil(Math.max(...all.map(q => q.start % 1440 + q.len)) / 60) * 60, x = m => (m - from) / (to - from) * 100;
  const block = (q, c) => `<div class="block ${c}" style="left:${x(q.start % 1440)}%;width:calc(${q.len / (to - from) * 100}% - 3px)" title="${esc(when(q.start, q.len) + ' ' + title(q) + ' · ' + q.staff.join(', '))}">${esc(title(q))}<br>${esc(clock(q.start % 1440))}</div>`;
  return data.days.map((d, k) => { const on = q => Math.floor(q.start / 1440) === k, keys = [...new Set(all.filter(on).map(key))].sort((a, b) => a.localeCompare(b, 'de', { numeric: true })); if (!keys.length) return '';
    const hours = []; for (let h = from; h <= to; h += to - from > 600 ? 120 : 60) hours.push(`<span style="left:${x(h)}%">${h / 60} Uhr</span>`);
    return `<div class="day">${data.days.length > 1 ? `<h3>${esc(d)}</h3>` : ''}<div class="scroll" tabindex="0"><div class="lanes"><div class="lane"><b></b><div class="hours">${hours.join('')}</div></div>${keys.map(r => `<div class="lane"><b>${esc(r)}</b><div class="track">${p.map((q, i) => (!out[i] || out[i].moved) && on(q) && key(q) === r && !used.some(o => on(o) && key(o) === r && o.start < q.start + q.len && q.start < o.start + o.len) ? block(q, 'ghost') : '').join('')}${used.filter(o => on(o) && key(o) === r).map(o => block(o, o.moved || o.swapped ? 'new' : '')).join('')}</div></div>`).join('')}</div></div></div>`; }).join('');
}
function letters() { // one line per person who has to know something
  const box = new Map(), tell = (n, s) => { if (!box.has(n)) box.set(n, []); box.get(n).push(s); };
  for (const { q, n } of [...shown.moved, ...shown.swap.filter(x => !x.n.moved)]) {
    const at = x => when(x.start, x.len) + (x.room ? `, Raum ${x.room}` : ''), what = q.cands.length ? ` (${title(q)})` : '', old = n.moved ? ` Bisher: ${at(q)}.` : '';
    const swaps = q.staff.map((s, k) => [s, n.staff[k]]).filter(([a, b]) => a !== b), team = swaps.map(([a, b]) => ` ${b} ist statt ${a} dabei.`).join('');
    q.cands.forEach((c, k) => { const l = leadOf(q, k); tell(c, `${n.moved ? 'Ihr Termin ist jetzt' : 'Ihr Termin bleibt'} ${at(n)}${l ? `, Vorbereitung ab ${clock((n.start - l) % 1440)}` : ''}.${old}${team}`); });
    q.staff.forEach((s, k) => { if (n.staff[k] === s) tell(s, `${n.moved ? 'Neu' : 'Bleibt'}: ${at(n)}${what}.${old}${team}`); });
    for (const [a, b] of swaps) { tell(b, `Sie übernehmen für ${a}: ${at(n)}${what}.`); tell(a, `${b} übernimmt für Sie: ${at(n)}${what}.${old}`); }
  }
  for (const { q } of shown.none) for (const c of [...q.cands, ...q.staff]) tell(c, `Der Termin ${when(q.start, q.len)}${q.cands.length ? ` (${title(q)})` : ''} kann nicht wie geplant stattfinden. Ein neuer Termin folgt.`);
  return [...box].sort((a, b) => a[0].localeCompare(b[0], 'de')).map(([n, l]) => `${n}\n${l.map(s => '  ' + s).join('\n')}`).join('\n\n');
}
async function copyText(text) { try { await navigator.clipboard.writeText(text); return true; } catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok; } }

// ---------- actions ----------
let typing = 0;
$('#text').oninput = () => { clearTimeout(typing); typing = setTimeout(() => take($('#text').value), 300); };
$('#demo').onclick = () => { take(DEMO); events = [{ kind: 'person', who: 'Celik', day: -1, from: '', to: '9:30', subs: '' }]; drawEvents(); };
$('#clear').onclick = () => take('');
$('#file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > 2e6) { $('#report').innerHTML = '<p class="bad">Diese Datei ist zu groß.</p>'; return; } const b = await f.arrayBuffer(); if (new Uint8Array(b)[0] === 0x50 && new Uint8Array(b)[1] === 0x4b) { $('#report').innerHTML = '<p class="bad">Das ist eine Excel-Datei. Bitte in Excel öffnen, die Tabelle kopieren und oben einfügen.</p>'; return; } let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { t = new TextDecoder('windows-1252').decode(b); } take(t); };
$('#columns').onchange = e => { asks = {}; roles[+e.target.dataset.col] = e.target.value; understand(false); };
$('#report').onchange = e => { const k = e.target.dataset.ask; if (k) { asks[k] = e.target.value; understand(false); } };
$('#report').oninput = e => { if (e.target.id !== 'len') return; clearTimeout(typing); const v = e.target.value; typing = setTimeout(() => { if (/^\d+$/.test(v) && +v > 0 && +v <= 600) { F.len = v; understand(false); } }, 500); };
$('#rest').addEventListener('input', e => {
  const at = e.target.dataset.at, lock = e.target.dataset.lock;
  if (lock !== undefined) e.target.checked ? locks.add(+lock) : locks.delete(+lock); else if (at) { const k = at.split('.'); if (k[0] === 'F') F[k[1]] = e.target.value; else events[+k[1]][k[2]] = e.target.value; } else return;
  stopSearch(); clearResult(); $('#wrong').textContent = '';
});
$('#frame').onsubmit = e => e.preventDefault();
$('#go').onclick = start;
document.addEventListener('click', async e => {
  const add = e.target.closest('[data-add]'), drop = e.target.closest('[data-drop]'), out = e.target.closest('[data-out]');
  if (add || drop) { if (add) events.push({ kind: add.dataset.add, who: '', day: -1, from: '', to: '', subs: '' }); else events.splice(+drop.dataset.drop, 1); stopSearch(); clearResult(); drawEvents(); if (add) $('#events .event:last-child input').focus(); return; }
  if (!out || !shown) return;
  const kind = out.dataset.out, said = t => { $('#said').textContent = t; };
  if (kind === 'print') return print();
  if (kind === 'tell') return said(await copyText(letters()) ? 'Nachrichten kopiert.' : 'Kopieren ging nicht.');
  const next = [...intro, ...write(rows, roles, data.plan, shown.r.plan, data.days, data.faults)], warn = shown.none.length ? ' Achtung: Termine ohne Platz stehen darin noch an der alten Stelle, mit dem Vermerk OHNE PLATZ.' : '';
  if (kind === 'copy') return said((await copyText(tsv(next)) ? 'Kopiert. In Excel einfügen.' : 'Kopieren ging nicht.') + warn);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv(next)], { type: 'text/csv' })); a.download = 'plan-neu.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); said('Gespeichert als plan-neu.csv.' + warn);
});
