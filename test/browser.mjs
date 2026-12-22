// Runs the released file offline in Edge, desktop and phone. Usage: node test/browser.mjs <folder for pictures>
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright-core');
import path from 'node:path'; import fs from 'node:fs'; import { pathToFileURL } from 'node:url'; import { createRequire } from 'node:module';
const need = createRequire(import.meta.url), T = need('../table.js'), E = need('../core.js');
const dir = process.argv[2] ?? 'test', url = pathToFileURL(path.resolve('release/PlanRetter.html')).href, b = await chromium.launch({ channel: 'msedge' });
let ok = 0, bad = 0; const t = (n, a, e) => { JSON.stringify(a) === JSON.stringify(e) ? ok++ : (bad++, console.log('FAIL', n, JSON.stringify(a), 'expected', JSON.stringify(e))); };
const planOf = text => { const r = T.cells(text); return T.read(r, T.guess(r)).plan; };
for (const [name, w, h] of [['desk', 1240, 900], ['phone', 390, 844]]) {
  const c = await b.newContext({ offline: true, viewport: { width: w, height: h }, hasTouch: name === 'phone', colorScheme: name === 'phone' ? 'dark' : 'light', acceptDownloads: true }), p = await c.newPage(), err = [], req = [];
  p.on('pageerror', e => err.push(String(e))); p.on('console', m => m.type() === 'error' && err.push(m.text())); p.on('request', r => /^(http|ws)/.test(r.url()) && req.push(r.url()));
  const over = () => p.evaluate(() => document.documentElement.scrollWidth > innerWidth), at = q => `[data-at="${q}"]`, paste = async s => { await p.fill('#text', s); await p.waitForTimeout(450); };
  const run = async () => { await p.evaluate(() => { delete document.body.dataset.done; }); await p.click('#go'); await p.waitForFunction(() => document.body.dataset.done || document.querySelector('#wrong').textContent || document.querySelector('#result .big'), null, { timeout: 20000 }); };
  const file = async () => { const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-out=csv]')]); return fs.readFileSync(await d.path(), 'utf8'); };
  await p.goto(url); t(name + ' start', [await p.isVisible('#rest'), await over()], [false, false]);
  await p.click('#demo'); t(name + ' demo read', [(await p.innerText('#report')).split('\n')[0], await p.isVisible('#rest'), await over()], ['20 Termine gelesen.', true, false]); await p.screenshot({ path: `${dir}/${name}_1.png`, fullPage: true });
  await run(); t(name + ' repaired', [await p.innerText('.big'), (await p.innerText('#result')).includes('Weniger geht nicht'), await over()], ['4 Termine bekommen eine neue Zeit oder einen neuen Raum.', true, false]);
  await p.screenshot({ path: `${dir}/${name}_2.png`, fullPage: true });
  { const old = planOf(await p.inputValue('#text')), neu = planOf(await file()), W = { gap: 0, rest: 0 }; t(name + ' new file has no clash, Celik is not needed before 9:30, four changed', [neu.length, E.sound(neu, W), neu.some(q => q.staff.includes('Celik') && q.start < 570), neu.filter(q => { const o = old.find(x => x.cands[0] === q.cands[0]); return o.start !== q.start || o.room !== q.room; }).length], [20, true, false, 4]); }
  t(name + ' nothing undefined', /undefined|NaN|\[object/.test(await p.innerText('body')), false);
  // the messages: replace the clipboard to see them
  await p.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async s => { window.got = s; } } }); }); await p.click('[data-out=tell]'); await p.waitForTimeout(100); { const s = await p.evaluate(() => window.got); t(name + ' messages', [s.includes('Ihr Termin ist jetzt'), s.includes('Vorbereitung ab'), s.includes('undefined')], [true, true, false]); }
  // substitute: nobody has to move
  await p.fill(at('events.0.subs'), 'Neumann'); t(name + ' old result is gone after a change', await p.locator('#result .card').count(), 0); await run(); t(name + ' substitute', [await p.innerText('.big'), /Neumann/.test(await file())], ['Kein Termin bekommt eine neue Zeit oder einen neuen Raum.', true]);
  // wrong names and times are named
  await p.fill(at('events.0.who'), 'Celick'); await run(); t(name + ' unknown name', (await p.innerText('#wrong')).startsWith('„Celick“ steht nicht im Plan'), true);
  await p.fill(at('events.0.who'), 'Celik'); await p.fill(at('events.0.to'), 'halb zehn'); await run(); t(name + ' unreadable time', await p.innerText('#wrong'), 'bis: „halb zehn“ ist keine Uhrzeit.');
  // nothing missing
  await p.fill(at('events.0.who'), ''); await p.fill(at('events.0.to'), ''); await run(); t(name + ' fine plan', await p.innerText('.big'), 'Der Plan geht auf, es muss sich nichts ändern.');
  // all day without substitute: these exams have no place, the rest is fine
  await p.fill(at('events.0.who'), 'Celik'); await p.fill(at('events.0.subs'), ''); await run(); t(name + ' no place', [await p.locator('#result .bad').count(), (await p.innerText('#result')).includes('nicht möglich')], [1, true]);
  // what is over stays: from 10:00 on, only later exams may move
  await p.fill(at('F.now'), '10:00'); await p.click('[data-add=room]'); await p.fill(at('events.0.who'), ''); await p.fill(at('events.1.who'), 'A 101'); await p.fill(at('events.1.from'), '11:00'); await run(); { const old = planOf(await p.inputValue('#text')), neu = planOf((await file()).split('\r\n').filter(l => !l.endsWith('OHNE PLATZ')).join('\n')); t(name + ' the past stays, one without a place is marked', [old.length - neu.length, neu.filter(q => q.start - q.lead < 600 && !old.some(o => o.cands[0] === q.cands[0] && o.start === q.start && o.room === q.room)).length, neu.some(q => q.room === 'A 101' && q.start >= 660)], [1, 0, false]); }
  await p.screenshot({ path: `${dir}/${name}_3.png`, fullPage: true });
  // own tables
  await paste('Uhrzeit;Eltern;Lehrkraft\n14:00;Fam. A;Roth\n14:10;Fam. B;Roth'); t(name + ' asks for the length', await p.locator('#len').count(), 1); await p.fill('#len', '10'); await p.waitForTimeout(700); t(name + ' length given', (await p.innerText('#report')).split('\n')[0], '2 Termine gelesen.');
  await paste('Datum;Beginn;Ende;Name;Lehrer;Raum\n1.6.;8:00;8:30;<img src=x onerror=alert(1)>;X;1\n1.6.;8:00;8:30;B;Y;1\n2.6.;9:00;9:30;C;X;1'); await run(); t(name + ' double booking, two days, markup is text', [await p.innerText('.big'), await p.locator('#result img').count(), (await p.innerText('#result')).includes('Schon im alten Plan doppelt belegt'), await p.locator('.day').count()], ['1 Termin bekommt eine neue Zeit oder einen neuen Raum.', 0, true, 2]);
  // questions that only a person can answer
  const H = 'Beginn;Ende;Prüfling;Prüfer;Raum\n', ask = (k, v) => p.selectOption(`[data-ask=${k}]`, v);
  await paste(H + '9:00;9:30;Anna;M;A\n9:00;9:30;Ben;M;A\n10:00;10:30;Cem;M;A'); await run(); t(name + ' asks before merging', (await p.innerText('#wrong')).startsWith('Bitte zuerst oben beantworten'), true);
  await ask('group', 'one'); await run(); t(name + ' group is fine', [await p.innerText('.big'), (await p.innerText('#report')).startsWith('2 Termine')], ['Der Plan geht auf, es muss sich nichts ändern.', true]);
  await ask('group', 'two'); await run(); t(name + ' double booking is repaired', await p.innerText('.big'), '1 Termin bekommt eine neue Zeit oder einen neuen Raum.');
  await paste(H + '9:00;9:30;Anna;Müller;A\n9:00;9:30;Müller;Schmidt;B\n10:00;10:30;Cem;Roth;A'); await ask('same', 'two'); await run(); t(name + ' only the same name', await p.innerText('.big'), 'Der Plan geht auf, es muss sich nichts ändern.');
  await ask('same', 'one'); await run(); t(name + ' the same person', await p.innerText('.big'), '1 Termin bekommt eine neue Zeit oder einen neuen Raum.');
  await paste(H + '9:00;9:30;Anna;Müller;A\n0930;10:00;Ben;Müller;A\n10:00;10:30;Cem;Roth;A'); await run(); t(name + ' unread row stops', await p.locator('#result .big').count(), 0);
  await ask('faults', 'skip'); await p.fill(at('events.0.who'), 'Müller'); await p.fill(at('events.0.subs'), 'Weber'); await run(); t(name + ' unread row marked', (await file()).includes('0930;10:00;Ben;Müller;A;NICHT GEPRÜFT'), true);
  await p.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async s => { window.got = s; } }, configurable: true }); }).catch(() => 0); await p.click('[data-out=tell]'); await p.waitForTimeout(100); t(name + ' everybody hears of the substitute', await p.evaluate(() => window.got), 'Anna\n  Ihr Termin bleibt 09:00–09:30, Raum A. Weber ist statt Müller dabei.\n\nMüller\n  Weber übernimmt für Sie: 09:00–09:30, Raum A (Anna).\n\nWeber\n  Sie übernehmen für Müller: 09:00–09:30, Raum A (Anna).');
  await p.click('summary >> nth=0'); await p.fill(at('events.0.subs'), ''); await p.fill(at('F.pFrom'), '7:00'); await p.fill(at('F.pTo'), '8:00'); await run(); t(name + ' pause outside the frame opens nothing', (await p.innerText('#result')).includes('nicht möglich'), true);
  await paste('nur ein Wort'); t(name + ' not a table', [await p.isVisible('#rest'), await p.locator('#report .bad').count()], [false, 1]);
  await p.setInputFiles('#file', { name: 'x.xlsx', mimeType: 'x', buffer: Buffer.from([0x50, 0x4b, 3, 4]) }); await p.waitForTimeout(200); t(name + ' excel file', ((await p.innerText('#report')).split('\n')[0]).startsWith('Das ist eine Excel-Datei'), true);
  await p.setInputFiles('#file', { name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('Beginn;Ende;Sch\xfcler;Pr\xfcfer;Raum\n8:00;8:30;J\xf6rg;M\xfcller;1', 'latin1') }); await p.waitForTimeout(200); t(name + ' old Windows file', [(await p.innerText('#report')).split('\n')[0], (await p.inputValue('#text')).includes('Jörg')], ['1 Termin gelesen.', true]);
  if (name === 'desk') { await p.click('#demo'); await run(); await p.emulateMedia({ media: 'print' }); fs.writeFileSync(`${dir}/print.pdf`, await p.pdf({ preferCSSPageSize: true, landscape: true, printBackground: true })); await p.emulateMedia({ media: null }); }
  t(name + ' no error, no request', [err, req], [[], []]); await c.close();
}
await b.close(); console.log(ok, 'ok', bad, 'failed'); process.exit(bad ? 1 : 0);
