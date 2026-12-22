// Made-up but ordinary oral exam days: 3 rooms, 30 minute slots, three teachers per exam, one of them drops out.
const { repair, byHand, clash } = require("../core.js");
let seed = 3; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648, Math.floor(seed / 65536) % n);
const wins = [[480, 720], [780, 960]], slots = []; for (const [a, b] of wins) for (let t = a; t + 30 <= b; t += 30) slots.push(t);
const day = (rooms, fill, teachers) => { // random plan without clashes
  const plan = [], want = Math.round(rooms * slots.length * fill);
  for (let c = 0, tries = 0; plan.length < want && tries < 20000; tries++) {
    const people = []; while (people.length < 3) { const t = "T" + rnd(teachers); if (!people.includes(t)) people.push(t); }
    const q = { start: slots[rnd(slots.length)], len: 30, lead: 0, room: "R" + rnd(rooms), staff: people, cands: ["S" + (rnd(4) ? c : rnd(c + 1))] };
    if (plan.every(p => !clash(p, q, { gap: 0, rest: 0 }))) { plan.push(q); c++; }
  }
  return plan;
};
for (const [fill, teachers] of [[0.6, 14], [0.75, 14], [0.9, 16]]) for (const kind of ["late until 10:00", "gone from 13:00", "all day, 2 substitutes", "room shut from 11:00"]) {
  let hand = 0, stuck = 0, more = 0, none = 0, unsure = 0, solved = 0, n = 0, slow = 0, open = 0; const extra = {}, gap = {};
  for (let i = 0; i < 25; i++) {
    const plan = day(3, fill, teachers), T = plan[rnd(plan.length)].staff[0], w = { step: 30, windows: wins, gap: 0, rest: 0, rooms: ["R0", "R1", "R2"], away: [], shut: [], subs: {}, now: 0, fixed: [] };
    if (kind[0] === "l") w.away.push({ who: T, from: 0, to: 600 }); else if (kind[0] === "g") w.away.push({ who: T, from: 780, to: 1440 });
    else if (kind[0] === "a") { w.away.push({ who: T, from: 0, to: 1440 }); w.subs[T] = ["T" + ((+T.slice(1) + 1) % teachers), "T" + ((+T.slice(1) + 2) % teachers)]; } else w.shut.push({ room: "R0", from: 660, to: 1440 });
    const h = byHand(plan, w), t0 = Date.now(), r = repair(plan, w, { quick: 1000, ms: 4000 }), full = r.plan.every(Boolean); slow = Math.max(slow, Date.now() - t0); n++;
    if (!full) { r.never ? none++ : unsure++; if (h.plan) console.log('BY HAND BETTER'); continue; }
    solved++; if (!r.proven) { open++; gap[r.count - r.atLeast] = (gap[r.count - r.atLeast] || 0) + 1; }
    if (!h.plan) stuck++; else { hand++; if (h.count > r.count) more++; extra[h.count - r.count] = (extra[h.count - r.count] || 0) + 1; }
  }
  console.log(`fill ${fill} ${kind.padEnd(24)} solved ${solved}/${n}, impossible ${none}, unknown ${unsure}, solved but not proven ${open} (distance to bound ${JSON.stringify(gap)}) | by hand stuck though solvable ${stuck}, by hand extra changes ${JSON.stringify(extra)} | slowest ${slow} ms`);
}
