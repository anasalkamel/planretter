// PlanRetter engine: repair an appointment plan with the fewest changed appointments.
// Times are minutes (day * 1440 + minute). Appointment: {start, len, lead, room, staff:[name], cands:[name]}.
// lead: minutes before the start in which only the candidate is busy (preparation).
// world: {step, windows:[[from, to]], gap, rest, rooms:[name], away:[{who, from, to}], shut:[{room, from, to}],
//         now, fixed:[index], past:[index]}. away can carry subs:[names] for this absence. gap: pause of staff, rest: pause of a candidate between two appointments.

const over = (a0, a1, b0, b1, gap) => a0 < b1 + gap && b0 < a1 + gap;

const leadOf = (q, k) => q.leads?.[k] ?? q.lead; // in a group everybody has their own preparation

function clash(a, b, w) {
  if (a.past && b.past) return false; // both are over, nothing to repair
  if (!over(a.start - a.lead, a.start + a.len, b.start - b.lead, b.start + b.len, Math.max(w.gap, w.rest))) return false;
  const ea = a.start + a.len, eb = b.start + b.len;
  if (a.room && a.room === b.room && over(a.start, ea, b.start, eb, 0)) return true;
  if (a.staff.some(p => b.staff.includes(p)) && over(a.start, ea, b.start, eb, w.gap)) return true;
  // a teacher can be somebody else's parent or candidate
  if (a.cands.some((p, k) => b.staff.includes(p) && over(a.start - leadOf(a, k), ea, b.start, eb, w.gap))) return true;
  if (b.cands.some((p, k) => a.staff.includes(p) && over(b.start - leadOf(b, k), eb, a.start, ea, w.gap))) return true;
  return a.cands.some((p, k) => { const l = b.cands.indexOf(p); return l >= 0 && over(a.start - leadOf(a, k), ea, b.start - leadOf(b, l), eb, w.rest); });
}

// Everything appointment q can become without looking at the others: nearest first, unmoved ones at the front.
// What is over has exactly one form: the one it had.
function choices(q, w, past) {
  const base = { start: q.start, len: q.len, lead: q.lead, leads: q.leads, room: q.room, staff: q.staff, cands: q.cands, swapped: 0, moved: false, cost: 0 };
  if (past) return [{ ...base, past: true }];
  const out = [], starts = new Set([q.start]), gone = (who, a, b) => w.away.filter(x => x.who === who && over(a, b, x.from, x.to, 0));
  for (const [a, b] of w.windows) for (let t = a; t + q.len <= b; t += w.step) starts.add(t);
  for (const start of starts) {
    const end = start + q.len;
    if (start !== q.start && start - q.lead < w.now) continue;
    if (q.cands.some((p, k) => gone(p, start - leadOf(q, k), end).length)) continue;
    const rooms = (q.room ? [q.room, ...w.rooms.filter(r => r !== q.room)] : [q.room]).filter(r => !w.shut.some(s => s.room === r && over(start, end, s.from, s.to, 0)));
    if (!rooms.length) continue;
    // a substitute steps in only where the person is missing, and only the one named for that absence
    let teams = [[]];
    for (const who of q.staff) {
      const miss = gone(who, start, end), can = miss.length ? [...new Set(miss.flatMap(x => x.subs ?? w.subs?.[who] ?? []))].filter(s => !gone(s, start, end).length && !q.cands.includes(s) && !q.staff.includes(s)) : [who];
      teams = teams.flatMap(t => can.filter(s => !t.includes(s)).map(s => [...t, s]));
      if (teams.length > 300) throw new RangeError("teams");
    }
    const shift = Math.abs(start - q.start), day = Math.floor(start / 1440) !== Math.floor(q.start / 1440);
    for (const staff of teams) for (const room of rooms) {
      const swapped = staff.filter((s, k) => s !== q.staff[k]).length;
      out.push({ ...base, start, room, staff, swapped, moved: start !== q.start || room !== q.room, cost: (day ? 600 : 0) + Math.min(shift, 600) + (room !== q.room ? 4 : 0) + swapped });
    }
  }
  return out.sort((a, b) => a.moved - b.moved || a.cost - b.cost);
}

const value = p => p.reduce((s, c) => c ? s + (c.moved ? 1e6 : 0) + c.cost : s + 1e9, 0);
const sound = (p, w) => p.every((a, i) => p.every((b, j) => j <= i || !a || !b || !clash(a, b, w)));

// Quick search: take some appointments out and put them back better. Finds good repairs, proves nothing.
function sketch(opts, w, fixed, until, seed = 1) {
  const n = opts.length, rnd = k => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff, (seed >>> 8) % k);
  const cur = Array(n).fill(null), fits = c => cur.every(b => !b || !clash(c, b, w));
  const place = (i, loose) => { for (const c of opts[i]) if (fits(c) && (!loose || rnd(4) || c === opts[i].at(-1))) { cur[i] = c; return; } };
  const order = [...Array(n).keys()].sort((a, b) => fixed.has(b) - fixed.has(a) || opts[a].filter(c => !c.moved).length - opts[b].filter(c => !c.moved).length);
  for (const i of order) { const c = opts[i].find(c => !c.moved && fits(c)); if (c) cur[i] = c; }
  for (const i of order) if (!cur[i] && !fixed.has(i)) place(i, false);
  let best = [...cur], bestV = value(cur), now = bestV;
  const loose = [...Array(n).keys()].filter(i => !fixed.has(i));
  for (let round = 0; Date.now() < until && loose.length; round++) {
    if (bestV < 1e6) break; // nobody moves and nobody is missing
    const keep = [...cur], out = new Set(loose.filter(i => !cur[i] || (cur[i].moved && rnd(2))));
    // whoever stands in the way of a wish has to step aside
    const pool = [...out], hot = pool.length ? pool[rnd(pool.length)] : loose[rnd(loose.length)];
    const wish = opts[hot].length ? opts[hot][Math.min(rnd(opts[hot].length), rnd(opts[hot].length), rnd(opts[hot].length))] : null;
    if (wish) for (const i of loose) if (cur[i] && i !== hot && clash(wish, cur[i], w)) out.add(i);
    out.add(hot);
    for (let k = rnd(3); k > 0; k--) out.add(loose[rnd(loose.length)]);
    for (const i of out) cur[i] = null;
    if (wish && fits(wish)) { cur[hot] = wish; out.delete(hot); }
    const list = [...out].map(i => [rnd(1000) + opts[i].length * 3, i]).sort((a, b) => a[0] - b[0]);
    for (const [, i] of list) place(i, rnd(3) === 0);
    const v = value(cur);
    if (v <= now || rnd(400) === 0) now = v; else { cur.length = 0; cur.push(...keep); }
    if (v < bestV) { bestV = v; best = [...cur]; }
    if (round % 3000 === 2999) { cur.length = 0; cur.push(...best); now = bestV; }
  }
  return best;
}

// Complete search: is there a repair in which at most `limit` appointments get a new time or room?
// Returns the closest one better than `best`, null if there is none, or undefined if the time ran out.
function exact(opts, w, fixed, limit, best, until) {
  const n = opts.length, stays = opts.map(o => o.filter(c => !c.moved)), moves = opts.map(o => o.filter(c => c.moved));
  const set = Array(n).fill(null);
  let late = false, steps = 0, found = null, top = best ? best.reduce((s, c) => s + c.cost, 0) : Infinity;
  const free = (i, c) => { for (let j = 0; j < n; j++) if (set[j] && j !== i && clash(c, set[j], w)) return false; return true; };
  (function go(used, cost) {
    if (++steps && Date.now() > until) late = true;
    if (late || cost >= top) return;
    const need = [];
    let open = -1, openList = null;
    for (let j = 0; j < n; j++) if (!set[j]) {
      const l = stays[j].filter(c => free(j, c));
      if (!l.length) { if (fixed.has(j)) return; need.push(j); if (used + need.length > limit) return; }
      else if (!openList || l.length < openList.length) { open = j; openList = l; }
    }
    if (need.length) { // whoever has the fewest places left goes first
      let pick = -1, list = null;
      for (const j of need) { const l = moves[j].filter(c => free(j, c)); if (!list || l.length < list.length) { list = l; pick = j; } if (!l.length) return; }
      for (const c of list) { if (cost + c.cost >= top) break; set[pick] = c; go(used + 1, cost + c.cost); set[pick] = null; if (late) return; }
      return;
    }
    if (open < 0) { found = [...set]; top = cost; return; }
    // Everybody left could stay beside the decided ones. If they also get along with each other, this branch is finished.
    const rest = set.map((c, j) => c ?? stays[j].find(q => free(j, q))), pair = [];
    outer: for (let i = 0; i < n; i++) if (!set[i]) for (let j = i + 1; j < n; j++) if (!set[j] && clash(rest[i], rest[j], w)) { pair.push(i, j); break outer; }
    const total = rest.reduce((s, c) => s + c.cost, 0);
    if (!pair.length && total < top) { found = rest; top = total; }
    // Appointments that stay in any case and disturb nobody need no branching.
    const loud = pair.length ? pair[0] : rest.findIndex((c, j) => !set[j] && c.cost > 0);
    if (loud < 0) return;
    for (const c of opts[loud]) {
      if (c.moved && (fixed.has(loud) || used >= limit)) break;
      if (!free(loud, c)) continue;
      set[loud] = c; go(used + c.moved, cost + c.cost); set[loud] = null;
      if (late) return;
    }
  })(0, 0);
  return found ?? (late ? undefined : null);
}

// Reasons that rule out every complete repair, found without searching.
function dead(plan, opts, w) {
  const none = opts.map((o, i) => o.length ? -1 : i).filter(i => i >= 0);
  return none;
}

// The whole answer: {plan (null = no place found), count, atLeast, proven, open:[index], alone:[index], closest}
function repair(plan, w, { quick = 1500, ms = 8000 } = {}) {
  const t0 = Date.now(), past = new Set(w.past), fixed = new Set([...w.fixed, ...past]), all = plan.map((q, i) => choices(q, w, past.has(i)));
  const opts = all.map((o, i) => fixed.has(i) ? o.filter(c => !c.moved) : o), alone = dead(plan, opts, w);
  const live = opts.map((o, i) => alone.includes(i) ? null : i).filter(i => i !== null), sub = live.map(i => opts[i]), subFixed = new Set(live.map((i, k) => fixed.has(i) ? k : -1).filter(k => k >= 0));
  let got = sketch(sub, w, subFixed, t0 + quick);
  let open = got.filter(c => !c).length, count = got.filter(c => c?.moved).length, atLeast = 0, proven = false, closest = false, never = false;
  const until = t0 + quick + ms, cap = open ? live.length : count;
  for (let k = 0; k <= cap; k++) {
    const full = !open && k === count, r = exact(sub, w, subFixed, k, full ? got : null, until);
    if (r === undefined) break;
    if (r) { got = r; open = 0; count = k; atLeast = k; proven = true; closest = Date.now() < until; break; }
    if (full) { proven = true; closest = true; break; }
    atLeast = k + 1;
    if (k === cap) never = true; // even with everybody moving there is no complete repair
  }
  const out = plan.map(() => null);
  live.forEach((i, k) => { out[i] = got[k]; });
  return { plan: out, count, atLeast: Math.min(atLeast, open ? Infinity : count), proven: proven && !open, closest, open: live.filter((i, k) => !got[k]), alone, never: never || alone.length > 0, ms: Date.now() - t0 };
}

// Which appointments of the plan as it stands cannot take place, and why.
function broken(plan, w) {
  const out = [], past = new Set(w.past);
  plan = plan.map((q, i) => ({ ...q, past: past.has(i) }));
  plan.forEach((q, i) => {
    const e = q.start + q.len;
    if (!q.past) {
    for (const p of q.staff) if (w.away.some(a => a.who === p && over(q.start, e, a.from, a.to, 0))) out.push({ i, why: "staff", who: p });
    q.cands.forEach((p, k) => { if (w.away.some(a => a.who === p && over(q.start - leadOf(q, k), e, a.from, a.to, 0))) out.push({ i, why: "cand", who: p }); });
    if (w.shut.some(s => s.room === q.room && over(q.start, e, s.from, s.to, 0))) out.push({ i, why: "room", who: q.room });
    }
    for (let j = i + 1; j < plan.length; j++) {
      const b = plan[j]; if (!clash(q, b, w)) continue;
      const room = q.room && q.room === b.room && over(q.start, e, b.start, b.start + b.len, 0), staff = q.staff.find(p => b.staff.includes(p) && over(q.start, e, b.start, b.start + b.len, w.gap));
      out.push({ i, j, why: "double", who: room ? q.room : staff ?? q.cands.find(p => b.cands.includes(p) || b.staff.includes(p)) ?? b.cands.find(p => q.staff.includes(p)) });
    }
  });
  return out;
}

// The simple way: one broken appointment after the other goes to the nearest free place, nobody else is touched.
function byHand(plan, w) {
  const opts = plan.map(q => choices(q, w)), out = opts.map(o => o.find(c => !c.moved && !c.swapped) ?? null);
  let count = 0;
  for (let i = 0; i < plan.length; i++) if (!out[i]) {
    const c = opts[i].find(c => out.every(b => !b || !clash(c, b, w)));
    if (!c) return { plan: null };
    out[i] = c; count += c.moved;
  }
  return { plan: out, count };
}

if (typeof module !== "undefined") module.exports = { over, clash, choices, sound, sketch, exact, repair, broken, byHand };
