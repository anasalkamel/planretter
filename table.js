// Reads a pasted plan (Excel, CSV), guesses the columns, writes changes back into the same cells.

const ROLES = ["skip", "date", "start", "end", "dur", "prep", "lead", "cand", "first", "staff", "room"];

function cells(text) {
  text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const head = text.split("\n").find(l => l.trim()) ?? "", count = c => head.split(c).length;
  const sep = head.includes("\t") ? "\t" : count(";") >= count(",") ? ";" : ",";
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (quoted && c !== undefined) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ""; }
    else if (c === sep || c === "\n" || c === undefined) { row.push(cell.trim()); cell = ""; if (c !== sep) { if (row.some(Boolean)) rows.push(row); row = []; } }
    else cell += c;
  }
  const w = Math.max(0, ...rows.map(r => r.length));
  return rows.map(r => [...r, ...Array(w - r.length).fill("")]);
}

const CLOCK = /(?<![\d.:])([01]?\d|2[0-3])[:.]([0-5]\d)(:[0-5]\d)?(?![\d:.]|\s*[ap]\.?m\b)|(?<![\d.:])([01]?\d|2[0-3])(?=\s*(?:Uhr|h)\b)/gi;
const DATE = /\d{4}-\d\d?-\d\d?|\d\d?\.\s*\d\d?\.(?:\s*\d{4}|\s*\d\d(?![\d:.]))?/;
const dateIn = s => String(s).match(DATE)?.[0] ?? "";
const clocks = s => [...String(s).matchAll(CLOCK)].map(m => 60 * +(m[1] ?? m[4]) + +(m[2] ?? 0));
function minutes(s) { const c = clocks(s); if (c.length) return c[0]; return NaN; }
const lasting = s => { let m = String(s).trim().match(/^(\d{1,3})(?:\s*(?:min\.?|minuten|\'))?$/i); if (m) return +m[1]; m = String(s).trim().match(/^(\d\d?):([0-5]\d)(?::00)?(?:\s*(?:h|std\.?))?$/i); return m ? 60 * +m[1] + +m[2] : NaN; };
const clock = m => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
// puts new times into the cell, everything else in it stays
function retime(cell, times) {
  let k = 0;
  return String(cell).replace(CLOCK, (m, h, mi, sec, bare) => {
    if (k >= times.length) return m;
    const t = times[k++], hour = String(Math.floor(t / 60) % 24), pad = (h ?? bare).length === 2 ? hour.padStart(2, "0") : hour;
    return h === undefined ? pad + (t % 60 ? ":" + String(t % 60).padStart(2, "0") : "") : pad + m[h.length] + String(t % 60).padStart(2, "0") + (sec ?? "");
  });
}

function guess(rows) {
  const [head, ...body] = rows, used = new Set();
  const roles = head.map((h, i) => {
    const s = h.toLowerCase(), some = body.map(r => r[i]).filter(Boolean), time = some.length && some.filter(v => clocks(v).length).length >= some.length * 0.6;
    const one = r => { if (used.has(r)) return "skip"; used.add(r); return r; };
    if (/vorber|prep/.test(s)) return time && !some.every(v => lasting(v) < 180) ? one("prep") : some.length && some.every(v => lasting(v) >= 0) ? one("lead") : "skip";
    if (/dauer|minuten|duration/.test(s)) return one("dur");
    if (/^(prüfungs)?(datum|tag|date|day)\b/.test(s)) return one("date");
    if (time && /ende|bis|end\b|until/.test(s) && !/beginn|von|start/.test(s)) return one("end");
    if (time) return used.has("start") ? one("end") : one("start");
    if (/raum|room|zimmer|saal/.test(s)) return one("room");
    if (/vorname|first ?name/.test(s) && !/prüfer|lehr/.test(s)) return one("first");
    if (/prüfer|pruefer|lehr|vorsitz|protokoll|beisitz|examiner|teacher|kommission|berater|therapeut/.test(s)) return "staff";
    if (/prüfling|pruefling|schüler|schueler|kandidat|candidate|student|teilnehm|eltern|kunde|patient|^(nach)?name$|^familie/.test(s)) return "cand";
    return "skip";
  });
  return roles;
}

// Titles above the table: the first line that names a time column and people is the header.
function headline(rows) {
  for (let k = 0; k < Math.min(8, rows.length - 1); k++) { const g = guess(rows.slice(k)); if (g.includes("start") && (g.includes("staff") || g.includes("cand"))) return k; }
  return 0;
}

const names = s => String(s).split(/\s*[;/+&\n]\s*/).map(v => v.replace(/\s+/g, " ").trim()).filter(v => v && !/^[-–.]+$/.test(v));
const dayKey = s => { let m = s.match(/(\d{4})-(\d\d?)-(\d\d?)/); if (m) return +m[1] * 10000 + +m[2] * 100 + +m[3]; m = s.match(/(\d\d?)\.\s*(\d\d?)\.\s*(\d{2,4})?/); return m ? (m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : 0) * 10000 + +m[2] * 100 + +m[1] : NaN; };

// rows (with header) and roles -> {plan, days, faults}. plan[i] also has rows: [row numbers], day.
// group: rows with the same time, room and staff are one appointment (null: not decided yet, twins counts them)
function read(rows, roles, len = 0, group = false) {
  const body = rows.slice(1), col = r => roles.indexOf(r), cols = r => roles.map((q, i) => q === r ? i : -1).filter(i => i >= 0), faults = [];
  const inside = col("date") < 0 && col("start") >= 0 && body.some(r => dateIn(r[col("start")])), dayOf = r => inside ? dateIn(r[col("start")]) : col("date") < 0 ? "" : r[col("date")]; // date and time can share a cell
  const raw = [...new Set(body.map(dayOf))].filter(Boolean), years = [...new Set(raw.map(l => Math.floor(dayKey(l) / 10000)).filter(y => y > 0))];
  const dayId = l => { const k = dayKey(l); return Number.isNaN(k) ? l.toLowerCase().replace(/\s+/g, " ") : k < 10000 && years.length === 1 ? k + years[0] * 10000 : k; }; // 1.7.2026 and 01.07.2026 are one day
  const labels = raw.filter((l, i) => raw.findIndex(m => dayId(m) === dayId(l)) === i), alone = new Set(body.flatMap(r => cols("staff").flatMap(i => names(r[i]))).filter(n => !n.includes(",")));
  const crew = s => names(s).flatMap(n => { const l = n.split(/\s*,\s*/); return l.length > 1 && l.some(v => alone.has(v)) ? l.filter(Boolean) : [n]; }); // "Roth, Kaya" is two people if Roth also stands alone somewhere
  if (labels.every(l => !Number.isNaN(dayKey(l)))) labels.sort((a, b) => dayKey(a) - dayKey(b));
  if (!labels.length) labels.push("");
  const plan = [], seen = new Map();
  let label = labels[0], twins = 0;
  body.forEach((r, k) => {
    const line = k + 2, fault = f => faults.push({ line, f, row: k + 1 });
    if (dayOf(r)) label = dayOf(r); // an empty cell under a date means the same day
    const c = clocks(r[col("start")] ?? ""), from = c[0] ?? NaN;
    const to = col("end") >= 0 && r[col("end")] ? minutes(r[col("end")]) : c.length > 1 ? c[1] : from + (col("dur") >= 0 && r[col("dur")] ? lasting(r[col("dur")]) : len);
    const given = col("first") >= 0 ? r[col("first")] : "", cands = cols("cand").flatMap(i => names(r[i])).map((n, i) => given && !i ? `${given} ${n}` : n), staff = [...new Set(cols("staff").flatMap(i => crew(r[i])))], room = col("room") >= 0 ? r[col("room")].replace(/\s+/g, " ") : "";
    if (!cands.length && !staff.length && Number.isNaN(from)) return; // a heading or an empty line
    if (Number.isNaN(from)) return fault("start");
    if (!(to > from)) return fault("end");
    if (!staff.length && !cands.length) return; // a break
    const prep = col("prep") >= 0 && r[col("prep")] ? minutes(r[col("prep")]) : col("lead") >= 0 && r[col("lead")] ? from - lasting(r[col("lead")]) : from, day = labels.findIndex(l => dayId(l) === dayId(label));
    if (!(prep <= from)) return fault("prep");
    const q = { start: day * 1440 + from, len: to - from, lead: from - prep, leads: cands.map(() => from - prep), room, staff, cands, rows: [k + 1] };
    // two candidates in the same room, at the same time, with the same people: one appointment
    const key = JSON.stringify([q.start, q.len, room, [...staff].sort()]), twin = room && staff.length ? seen.get(key) : null;
    if (twin) twins++;
    if (twin && group) { cands.forEach(c => { if (!twin.cands.includes(c)) { twin.cands.push(c); twin.leads.push(q.lead); } }); twin.lead = Math.max(twin.lead, q.lead); twin.rows.push(k + 1); return; }
    if (!twin) seen.set(key, q); plan.push(q);
  });
  return { plan, days: labels, faults, twins };
}

// Suggestions for the hours, the pause and the grid
function frame(plan) {
  const of = q => q.start % 1440, from = Math.min(...plan.map(of)), to = Math.max(...plan.map(q => of(q) + q.len));
  const gcd = (a, b) => b ? gcd(b, a % b) : a;
  let step = plan.reduce((g, q) => gcd(g, of(q) - from), 0) || 30;
  if (step < 5) step = 5;
  if (step > 30) step = step % 30 ? step % 15 ? 5 : 15 : 30;
  const busy = plan.map(q => [of(q), of(q) + q.len]).sort((a, b) => a[0] - b[0]);
  let end = from, pause = null;
  for (const [a, b] of busy) { if (a - end >= 30 && a > 660 && end < 870 && (!pause || a - end > pause[1] - pause[0])) pause = [end, a]; end = Math.max(end, b); }
  return { from, to, step, pause };
}

// Names in a cell replaced all at once (A by B and B by C), separators stay. A whole cell may be "Lenz, Uwe".
function swapNames(cell, map) {
  const own = v => v.replace(/\s+/g, " ").trim(), same = v => map.has(own(v));
  for (const cut of [/(\s*[;\/+&\n]\s*)/, /(\s*[;\/+&\n,]\s*)/]) { const l = cell.split(cut); if (l.some(same)) return l.map(v => map.get(own(v)) ?? v).join(""); }
  return cell;
}

// The table with the new plan in it and a last column saying what is new. out[i] null: no place, the row keeps its old entry.
function write(rows, roles, plan, out, days, faults = []) {
  const next = rows.map(r => [...r]), col = r => roles.indexOf(r);
  let label = null;
  const shown = rows.map((r, k) => { if (k && col("date") >= 0) { if (r[col("date")]) label = r[col("date")]; return label; } return null; });
  plan.forEach((q, i) => {
    const n = out[i]; if (!n) return;
    for (const k of q.rows) {
      const r = next[k], t = n.start % 1440;
      if (n.start !== q.start) {
        r[col("start")] = retime(r[col("start")], [t, t + n.len]);
        if (col("end") >= 0 && r[col("end")]) r[col("end")] = retime(r[col("end")], [t + n.len]);
        if (col("prep") >= 0 && r[col("prep")]) { const own = minutes(rows[k][col("start")]) - minutes(rows[k][col("prep")]); r[col("prep")] = retime(r[col("prep")], [t - own]); }
      }
      if (n.room !== q.room) r[col("room")] = n.room;
      if (n.swapped) roles.forEach((role, c) => { if (role === "staff") r[c] = swapNames(r[c], new Map(q.staff.map((p, s) => [p, n.staff[s]]).filter(([p, s]) => p !== s))); });
    }
  });
  if (col("date") < 0) plan.forEach((q, i) => { const n = out[i]; if (n && Math.floor(n.start / 1440) !== Math.floor(q.start / 1440)) for (const k of q.rows) for (const c of ["start", "end", "prep"].map(col)) if (c >= 0) next[k][c] = next[k][c].replace(DATE, days[Math.floor(n.start / 1440)]); });
  // empty date cells depend on the row above, so all of them are filled as soon as a day changes
  if (col("date") >= 0 && plan.some((q, i) => out[i] && Math.floor(out[i].start / 1440) !== Math.floor(q.start / 1440))) {
    next.forEach((r, k) => { if (k) r[col("date")] = shown[k] ?? ""; });
    plan.forEach((q, i) => { if (out[i]) for (const k of q.rows) next[k][col("date")] = days[Math.floor(out[i].start / 1440)]; });
  }
  if (rows[0].at(-1) === "Änderung") next.forEach((r, k) => { if (k) r[r.length - 1] = ""; }); else next.forEach((r, k) => r.push(k ? "" : "Änderung")); // a second repair starts from the first one
  plan.forEach((q, i) => { const n = out[i], note = !n ? "OHNE PLATZ" : [n.moved ? "neu" : "", n.swapped ? "Ersatz" : ""].filter(Boolean).join(", "); for (const k of q.rows) next[k][next[k].length - 1] = note; });
  for (const f of faults) next[f.row][next[f.row].length - 1] = "NICHT GEPRÜFT";
  return next;
}
const csv = rows => "\uFEFF" + rows.map(r => r.map(v => /[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v).join(";")).join("\r\n");
const tsv = rows => rows.map(r => r.map(v => /["\t\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v).join("\t")).join("\n");

if (typeof module !== "undefined") module.exports = { lasting, ROLES, headline, cells, clocks, clock, retime, guess, names, read, frame, write, csv, tsv };
