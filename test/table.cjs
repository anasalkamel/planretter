// node test/table.cjs : reading and writing tables as people really type them.
const X = require("../table.js"), { cells, clocks, retime, guess, names, read, frame, write, csv, tsv } = X;
let ok = 0, bad = 0; const t = (n, a, e) => { JSON.stringify(a) === JSON.stringify(e) ? ok++ : (bad++, console.log("FAIL", n, JSON.stringify(a), "expected", JSON.stringify(e))); };
t("tabs, quotes, line break in a cell", cells('A\tB\n"x ""y"""\t"1\n2"\n\n'), [["A", "B"], ['x "y"', "1\n2"]]);
t("semicolon before comma", cells("A;B\nMüller, Anna;2"), [["A", "B"], ["Müller, Anna", "2"]]);
t("short rows are filled", cells("A;B;C\n1"), [["A", "B", "C"], ["1", "", ""]]);
t("clocks", ["8:00", "08.30 Uhr", "8 Uhr", "8:00-8:30", "8.00–8.30", "12.05.2026", "3", "24:10", "Raum 8.12a", "10:15:00"].map(clocks), [[480], [510], [480], [480, 510], [480, 510], [], [], [], [492], [615]]);
t("retime keeps the look", [retime("8:00", [545]), retime("08.00 Uhr", [545]), retime("8:00-8:30", [600, 630]), retime("9 Uhr", [600]), retime("Mo 08:00", [780]), retime("08:00:00", [545])], ["9:05", "09.05 Uhr", "10:00-10:30", "10 Uhr", "Mo 13:00", "09:05:00"]);
t("names", names("Müller, A. / Kaya;  Dr.  Roth\n-"), ["Müller, A.", "Kaya", "Dr. Roth"]);
const S = "Datum;Zeit;Prüfling;Fach;Prüfer/in;Protokoll;Raum\n12.05.2026;8:00-8:30;Ada;M;Roth;Kaya;12\n;8:30-9:00;Ben;D;Roth;Kaya;12\n13.05.2026;8:00-8:30;Cem;D;Lenz;Kaya;12", r = cells(S), g = guess(r), d = read(r, g);
t("columns", g, ["date", "start", "cand", "skip", "staff", "staff", "room"]);
t("plan with days", [d.days, d.plan.map(q => [q.start, q.len, q.cands[0], q.staff, q.room]), d.faults], [["12.05.2026", "13.05.2026"], [[480, 30, "Ada", ["Roth", "Kaya"], "12"], [510, 30, "Ben", ["Roth", "Kaya"], "12"], [1920, 30, "Cem", ["Lenz", "Kaya"], "12"]], []]);
{ const out = d.plan.map(q => ({ ...q, swapped: 0 })); out[1] = { ...out[1], start: 1950, room: "14", moved: true }; out[0] = { ...out[0], staff: ["Neu", "Kaya"], swapped: 1 }; const n0 = write(r, g, d.plan, out, d.days), n = n0.map(v => v.slice(0, -1)); t("what is new stands in the last column", n0.map(v => v.at(-1)), ["Änderung", "Ersatz", "neu", ""]); t("second repair keeps one such column", write(n0, [...g, "skip"], d.plan, out, d.days)[0].length, n0[0].length); t("no place", write(r, g, d.plan, [null, out[1], out[2]], d.days)[1].at(-1), "OHNE PLATZ");
  t("written back", n, [r[0], ["12.05.2026", "8:00-8:30", "Ada", "M", "Neu", "Kaya", "12"], ["13.05.2026", "8:30-9:00", "Ben", "D", "Roth", "Kaya", "14"], r[3]]);
  t("read again gives the same plan", read(n, g).plan.map(q => [q.start, q.room, q.staff]).sort(), out.map(q => [q.start, q.room, q.staff]).sort());
  t("nothing changed, nothing written", write(r, g, d.plan, d.plan.map(q => ({ ...q, swapped: 0 })), d.days).map(v => v.slice(0, -1)), r); }
{ const q = cells("Vorbereitung;Beginn;Ende;Name;Lehrer;Raum\n7:40;8:00;8:20;A;X;1\n8:00;8:20;8:40;B;X;1\n8:00;8:20;8:40;C;X;1\nPause\n;25 Uhr;;D;X;1\n9:00;8:40;9:00;E;X;1"), g = guess(q), d = read(q, g, 0, true);
  t("preparation, group, faults", [g, d.plan.map(p => [p.start, p.len, p.lead, p.cands, p.rows]), d.faults], [["prep", "start", "end", "cand", "staff", "room"], [[480, 20, 20, ["A"], [1]], [500, 20, 20, ["B", "C"], [2, 3]]], [{ line: 6, f: "start", row: 5 }, { line: 7, f: "prep", row: 6 }]]);
  const o = d.plan.map(p => ({ ...p, swapped: 0 })); o[1] = { ...o[1], start: 600 }; t("group and preparation written", write(q, g, d.plan, o, d.days).slice(2, 4).map(v => v.slice(0, 4)), [["9:40", "10:00", "10:20", "B"], ["9:40", "10:00", "10:20", "C"]]); }
{ const q = cells("Uhrzeit;Dauer;Eltern;Lehrkraft\n14:00;10;Fam. A;Roth\n14:10;10;Fam. B;Roth"), g = guess(q); t("parents' evening without rooms", [g, read(q, g).plan.map(p => [p.start, p.len, p.room])], [["start", "dur", "cand", "staff"], [[840, 10, ""], [850, 10, ""]]]); }
t("frame with a pause", frame([[480, 30], [510, 30], [540, 150], [690, 30], [780, 30]].map(([start, len]) => ({ start, len, lead: 0 }))), { from: 480, to: 810, step: 30, pause: [720, 780] });
t("csv and back", cells(csv([["a", 'b "c"'], ["d;e", "f\ng"]])), [["a", 'b "c"'], ["d;e", "f\ng"]]); t("tsv and back", cells(tsv([["a", "b"], ["c\nd", "e"]])), [["a", "b"], ["c\nd", "e"]]);
{ const T = X, go = s => { const r = T.cells(s), k = T.headline(r), b = r.slice(k), g = T.guess(b); return { b, g, k, d: T.read(b, g) }; };
  let x = go("Beginn;Ende;Schüler;Lehrer;Raum\n12.05.2026 08:00;12.05.2026 08:30;A;X;1\n13.05.2026 08:00;13.05.2026 08:30;B;X;1"); t("date inside the time cell", [x.d.days, x.d.plan.map(q => q.start)], [["12.05.2026", "13.05.2026"], [480, 1920]]);
  { const o = x.d.plan.map(q => ({ ...q, swapped: 0 })); o[0] = { ...o[0], start: 1980, moved: true }; t("date inside the cell written back", T.write(x.b, x.g, x.d.plan, o, x.d.days)[1].slice(0, 2), ["13.05.2026 09:00", "13.05.2026 09:30"]); }
  x = go("Zeit;Schüler;Lehrer\n12.05. 08:00-08:30;A;X"); t("date without year", [x.d.days, x.d.plan[0].start, x.d.plan[0].len], [["12.05."], 480, 30]);
  t("am and pm are not guessed", T.clocks("1:00 PM"), []);
  x = go("Prüfungsplan 2026\n\nBeginn;Ende;Schüler;Lehrer;Raum\n8:00;8:30;A;X;1"); t("title line above", [x.k, x.d.plan.length], [1, 1]);
  x = go("Beginn;Ende;Nachname;Vorname;Lehrer\n8:00;8:30;Roth;Ada;X\n8:00;8:30;Kaya;Ada;Y"); t("first and last name", x.d.plan.map(q => q.cands[0]), ["Ada Roth", "Ada Kaya"]);
  x = go("Beginn;Ende;Schüler;Lehrer\n8:00;8:30;A;Roth, Kaya\n9:00;9:30;B;Kaya\n9:00;9:30;C;Lenz, Uwe"); t("commas", x.d.plan.map(q => q.staff), [["Roth", "Kaya"], ["Kaya"], ["Lenz, Uwe"]]);
  { const o = x.d.plan.map(q => ({ ...q, swapped: 0 })); o[0] = { ...o[0], staff: ["Roth", "Neu"], swapped: 1 }; o[2] = { ...o[2], staff: ["Neu"], swapped: 1 }; t("commas written back", T.write(x.b, x.g, x.d.plan, o, x.d.days).slice(1).map(r => r[3]), ["Roth, Neu", "Kaya", "Neu"]); } }
{ const go = (s, ...a) => { const r = cells(s), g = guess(r); return { r, g, d: read(r, g, ...a) }; }; // findings of review 321
  const two = "Beginn;Ende;Prüfling;Fach;Prüfer;Raum\n9:00;9:30;Anna;Mathe;M;A\n9:00;9:30;Ben;Deutsch;M;A"; t("equal rows are not merged unasked", [go(two).d.plan.length, go(two).d.twins, go(two, 0, true).d.plan.length], [2, 1, 1]);
  t("one day written in three ways", go("Datum;Beginn;Ende;Prüfling;Prüfer\n1.7.2026;9:00;9:30;A;M\n01.07.2026;9:00;9:30;B;M\n1.7.;9:00;9:30;C;M").d.plan.map(q => q.start), [540, 540, 540]);
  t("durations", ["30", "30 min", "1:30", "0:30", "-30", "1,5 h", "ca. 20"].map(X.lasting), [30, 30, 90, 30, null, null, null].map(v => v ?? NaN));
  { const x = go("Beginn;Ende;Vorbereitung (Minuten);Prüfling;Prüfer\n9:00;9:30;30;A;M\n9:30;10:00;20;A;S"); t("preparation in minutes", [x.g[2], x.d.plan.map(q => q.lead)], ["lead", [30, 20]]); }
  { const x = go("Beginn;Ende;Prüfling;Prüfer;Vorsitz;Raum\n9:00;9:30;Anna;A;B;R"), o = [{ ...x.d.plan[0], staff: ["B", "C"], swapped: 2 }]; t("replacements at the same time", write(x.r, x.g, x.d.plan, o, x.d.days)[1].slice(3, 5), ["B", "C"]); }
  { const x = go("Beginn;Ende;Prüfling;Prüfer\n9:00;9:30;A;M\n0930;10:00;B;M"); t("unread row is marked", write(x.r, x.g, x.d.plan, [{ ...x.d.plan[0], swapped: 0 }], x.d.days, x.d.faults)[2].at(-1), "NICHT GEPRÜFT"); } }
console.log(ok, "ok", bad, "failed"); process.exit(bad ? 1 : 0);
