# Color Commute

A 3D bus-jam color puzzle. Buses are packed into a parking lot and passengers wait in a
colored line. Tap a bus to drive it out (only if nothing is in front of it) to one of the
bays, where passengers of the same color hop on. Full buses leave, freeing the bay.
Run out of bays with nobody to board and the level is lost.

**Twists on the formula**

- **Rush Hour:** board passengers fast and back-to-back to fill the meter. When it peaks you get
  7 seconds of faster boarding, double coins and sometimes a free Airlift.
- **Bus combos:** fill buses in quick succession for DOUBLE / TRIPLE / MEGA chains and bonus coins.
- **Bumps cost stars:** tapping a blocked bus makes it crash into the one in front. 0 bumps = 3 stars.
- **Mystery buses** hide their color until their path is clear. **Frozen buses** thaw as buses leave.
  **Planters** never move.
- **Boosters:** Line Up (sorts the queue for your parked buses), Airlift (a helicopter lifts any bus
  straight to a bay), +1 Bay (opens the locked fifth bay).
- **Five districts** (Sunny Suburbs, Beach Boulevard, Snowy Peaks, Neon Nights, Autumn Park),
  each 10 levels with saw-tooth difficulty and a HARD level every 5th level. Daily streak bonus.

Every level is generated so that it is provably solvable with the starting bays
(see `src/levelgen.js`), and levels are deterministic, so a retry is always the same puzzle.

## Develop

```bash
npm install
npm run build   # bundles src/ into the self-contained index.html
npm test        # generates 300 levels and checks each one is solvable
```

`tools/greedy-bot.mjs` plays levels with a naive strategy to check the difficulty curve.
