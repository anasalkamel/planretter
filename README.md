# PlanRetter

A plan for oral exams or a parents' evening is finished. Then a teacher calls in sick, or a room is closed. PlanRetter repairs the plan so that as few appointments as possible get a new time or room, and it says whether fewer changes are impossible.

![Result for the built-in example: four appointments move](docs/screenshot.png)

The interface is in German. **This is a test version: please use invented data only.**

## Try it

Download `release/PlanRetter.html`, open it in a browser and choose "Erfundenes Beispiel laden", then "Plan reparieren". It is one file. It makes no network requests; a content security policy blocks them.

## How it works

1. `table.js` reads a table pasted from a spreadsheet and guesses which column holds the time, the room and the people. If rows are ambiguous (group exam or double booking?), the page asks instead of guessing.
2. `core.js` first looks for a good repair with a quick search. Then a complete search tries 0, 1, 2 ... changes until one works. The page only claims "fewer is not possible" if every smaller number was ruled out. If time runs out, it says so.
3. The result can be exported as CSV, printed, or copied as messages to the people affected.

## Tests

| Command | What it does |
| --- | --- |
| `npm test` | Engine against trying every combination on 300 small random plans, plus reading and writing tables |
| `npm run test:browser` | Built file in Microsoft Edge, desktop and phone size, offline. Needs `playwright-core` |
| `node test/sim.cjs` | Invented exam days. Takes several minutes |

In the simulation, with plans 75 % full and one teacher arriving late, a repair was found in 25 of 25 cases. Moving each affected appointment to the nearest free slot, without touching the others, got stuck in 17 of them. A person who also swaps other appointments does better than that simple rule.

## Limits

- Tested with invented plans only. No school has used it.
- Browser tests ran in Microsoft Edge only.
- Large, very full plans can stay undecided.
- It knows nothing about exam regulations, subjects, room equipment or notice periods.
- It reads pasted tables and CSV, not Excel files.

## Made with AI assistance

Code, tests and texts were written with AI assistants (Claude and Codex). One wrote, the other reviewed; the review findings became tests.

## License

No license has been chosen yet, so the usual copyright applies.
