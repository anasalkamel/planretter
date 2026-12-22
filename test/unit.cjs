// node test/unit.cjs : the engine against trying everything, on small plans.
const { clash, choices, sound, repair, broken } = require("../core.js");
let ok = 0, bad = 0; const t = (n, a, e) => { JSON.stringify(a) === JSON.stringify(e) ? ok++ : (bad++, console.log("FAIL", n, JSON.stringify(a), "expected", JSON.stringify(e))); };
let seed = 9; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648, Math.floor(seed / 65536) % n);
const W = o => ({ step: 30, windows: [[480, 660]], gap: 0, rest: 0, rooms: ["R0", "R1"], away: [], shut: [], subs: {}, now: 0, fixed: [], ...o });
const A = (start, room, staff, cands, o = {}) => ({ start, len: 30, lead: 0, room, staff, cands, ...o });

// every combination, no cleverness
function all(plan, w) {
  const opts = plan.map((q, i) => choices(q, w).filter(c => !c.moved || !w.fixed.includes(i))); let best = [Infinity, Infinity];
  (function go(i, set, moved, cost) {
    if (i === plan.length) { if (moved < best[0] || (moved === best[0] && cost < best[1])) best = [moved, cost]; return; }
    for (const c of opts[i]) if (set.every(b => !clash(c, b, w))) go(i + 1, [...set, c], moved + c.moved, cost + c.cost);
  })(0, [], 0, 0);
  return best;
}
let wrong = [], solved = 0, never = 0;
for (let i = 0; i < 300; i++) {
  const w = W({ gap: rnd(3) ? 0 : 10, rest: rnd(3) ? 0 : 30 }), plan = [], n = 3 + rnd(3);
  while (plan.length < n) plan.push(A(480 + 30 * rnd(6), "R" + rnd(2), ["T" + rnd(4)], ["S" + rnd(5)], { lead: rnd(4) ? 0 : 30 }));
  if (rnd(2)) w.away.push({ who: "T" + rnd(4), from: 480, to: 480 + 30 * (1 + rnd(6)) });
  if (rnd(3) === 0) w.shut.push({ room: "R0", from: 540, to: 2000 });
  if (rnd(3) === 0) w.subs.T1 = ["T2", "T9"];
  if (rnd(4) === 0) w.fixed = [rnd(n)];
  if (rnd(4) === 0) w.now = 540;
  const e = all(plan, w), r = repair(plan, w, { quick: 15, ms: 4000 }), full = r.plan.every(Boolean);
  if (full) { solved++; const cost = r.plan.reduce((s, c) => s + c.cost, 0); if (!sound(r.plan, w) || r.count !== e[0] || !r.proven || (r.closest && cost !== e[1])) wrong.push([i, e, r.count, cost, r.proven, r.closest]); }
  else { never++; if (e[0] !== Infinity || !r.never) wrong.push([i, e, "open", r.open, r.alone, r.never]); }
}
t("300 small plans equal to trying everything", wrong.slice(0, 5), []); console.log("solved", solved, "impossible", never);

// by hand
{ const p = [A(480, "R0", ["Ada"], ["x"]), A(510, "R0", ["Ada"], ["y"])], w = W({ rooms: ["R0"], away: [{ who: "Ada", from: 0, to: 510 }] }), r = repair(p, w, { quick: 20 });
  t("late teacher: one moves behind the other", [r.count, r.plan.map(c => c.start), r.proven], [1, [540, 510], true]); }
{ const p = [A(480, "R0", ["Ada"], ["x"])], w = W({ away: [{ who: "Ada", from: 0, to: 2000 }], subs: { Ada: ["Bob"] } }), r = repair(p, w, { quick: 20 }); t("substitute: nobody has to move", [r.count, r.plan[0].staff, r.plan[0].start], [0, ["Bob"], 480]); }
{ const p = [A(480, "R0", ["Ada"], ["x"])], w = W({ away: [{ who: "Ada", from: 0, to: 2000 }] }), r = repair(p, w, { quick: 20 }); t("nobody there", [r.plan, r.alone, r.never, r.proven], [[null], [0], true, true]); }
{ const p = [A(480, "R0", ["Ada"], ["x"]), A(480, "R0", ["Bob"], ["y"])]; t("double booking is named", broken(p, W()).map(b => [b.i, b.j, b.why, b.who]), [[0, 1, "double", "R0"]]); t("double booking is repaired", repair(p, W(), { quick: 20 }).count, 1); }
{ const p = [A(480, "R0", ["Ada"], ["x"]), A(540, "R1", ["Bob"], ["x"], { lead: 30 })]; t("preparation counts for the candidate", [clash(p[0], { ...p[1], start: 510 }, W()), clash(p[0], p[1], W())], [true, false]); }
{ const p = [A(480, "R0", ["Ada"], ["x"]), A(480 + 1440, "R0", ["Ada"], ["y"])], w = W({ windows: [[480, 540], [1920, 1980]], away: [{ who: "Ada", from: 0, to: 1000 }], rooms: ["R0"] }), r = repair(p, w, { quick: 20 }); t("next day", [r.count, r.plan[0].start], [1, 1950]); }
// findings of review 321
{ const p = [A(540, "A", ["M"], ["Anna"]), A(555, "B", ["M"], ["Ben"])], w = W({ step: 15, windows: [[480, 630]], rooms: ["A", "B"], now: 555, past: [0] }), r = repair(p, w, { quick: 20 }); t("a running appointment keeps its people busy", [r.count, r.plan[0].start, r.plan[1].start >= 570], [1, 540, true]); }
{ const p = [A(480, "A", ["M"], ["Anna"]), A(660, "A", ["M"], ["Ben"])], away = [{ who: "M", from: 0, to: 1440, subs: ["S"] }], w = W({ windows: [[480, 720]], rooms: ["A"], away, now: 600, past: [0] }), r = repair(p, w, { quick: 20 }); t("what is over stays as it was", [r.plan.map(c => c.staff[0]), r.count, r.never], [["M", "S"], 0, false]); t("what is over is not broken", broken(p, w).map(b => b.i), [1]); }
t("teacher is also a parent", clash(A(540, "A", ["M"], ["Anna"]), A(540, "B", ["S"], ["M"]), W()), true);
{ const p = [A(540, "A", ["M"], ["S"])], w = W({ away: [{ who: "M", from: 0, to: 1440, subs: ["S"] }] }); t("nobody examines themselves", repair(p, w, { quick: 20 }).plan, [null]); }
{ const p = [A(480, "A", ["M"], ["x"]), A(1920, "A", ["M"], ["y"])], w = W({ windows: [[480, 510], [1920, 1950]], away: [{ who: "M", from: 0, to: 1440, subs: ["S"] }, { who: "M", from: 1440, to: 2880, subs: ["Web"] }] }); t("substitutes belong to their absence", repair(p, w, { quick: 20 }).plan.map(c => c.staff[0]), ["S", "Web"]); }
{ const p = [A(540, "A", ["M"], ["Anna", "Ben"], { lead: 30, leads: [30, 10] })], w = W({ windows: [[540, 570]], away: [{ who: "Ben", from: 0, to: 525 }] }); t("own preparation in a group", [broken(p, w).length, repair(p, w, { quick: 20 }).count], [0, 0]); }
{ const names = [..."abcdefghij"], w = W({ away: names.map(n => ({ who: n, from: 0, to: 1440, subs: [1, 2, 3, 4, 5].map(k => n + k) })) }); let e = ""; const t0 = Date.now(); try { repair([A(480, "R0", names, ["x"])], w); } catch (x) { e = x.message; } t("too many teams stop at once", [e, Date.now() - t0 < 500], ["teams", true]); }
console.log(ok, "ok", bad, "failed"); process.exit(bad ? 1 : 0);
