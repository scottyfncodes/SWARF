# SWARF

Hose out a ski and snowboard belt edge grinder at the end of the shift.

The machine is drawn from photos of the real one with its lid open and the belt off for cleaning: the contact wheel front right, the ribbed tension pulley and its lever at the back, the clamp block and shaft front left with the crank and support roller out front, the green C-frame and motor box at the back right, the dimpled stainless table across the front and the adjuster knobs down the left wall.

Eight shifts. The store closes at 9:00; the clock starts at 8:40. Tap DONE when you think it is clean and the machine gets inspected with a flashlight.

## Controls

| | Touch (iPad) | Mouse / keyboard |
|---|---|---|
| Aim | Right thumb, below the machine: drag to move the aim mark | Move the mouse |
| Spray | The right thumb sprays a gentle stream while it is down. For more, slide the pressure lever (bottom left) up with the left thumb: higher is harder and uses more water | Hold left button |
| Move in close | Hold the aim still while spraying | Same |
| Pattern | Tap the dial (right edge) | Click the dial, `1`–`4`, or `Space` to cycle |
| Jog the wheel a quarter turn | JOG WHEEL arrows below the machine, or twist two fingers | `Q` / `E` |
| Zoom | Pinch the machine, or the `+` / `−` buttons on the right (tap the level to reset). The view follows the aim mark | Scroll wheel or trackpad pinch at the cursor, `+` / `−` / `0`; push the cursor against an edge to pan |
| Full screen | Asked for on the first tap of the lid where the browser allows it, or from the title screen and the pause menu. On iPhone, Share › Add to Home Screen | `F` |
| Pause | Menu button, top left | `Esc` |

## The job

- **JET** is narrow and strong but short-ranged. It strips swarf paste and knocks steel burr curls off the rods and pulley, and it is the only thing that lifts rust, at close range.
- **FLAT** is the wide fan for covering ground.
- **SHOWER** is gentle and uses the most water. It floats loose abrasive grit to the drain and clears a clogged hose when held on the outlet.
- **MIST** rinses thin film for very little water.
- Nothing vanishes. Runoff carries what you wash off down the pan to the outlet and leaves a film where it slows or pools. Work top to bottom, back to front.
- Hidden spots (inside the wheel holes, behind the pulley, under the clamp block) need the nozzle close in, or a jet driven into the open right side of the clamp block. A jet only gets down a wheel hole from steeply above: jog the wheel to bring a hole at the back round to the front. They only matter for a PERFECT.
- Keep water off the green motor box in the back right corner. Fill the moisture meter and the breaker trips.
- Less water and an early finish grade higher. CLEAN or better opens the next shift.

## Score, credits and the workbench

Every shift scores out of 1,000: cleaning quality 450, coverage 200, water 150, time 100, safe operation 100. Water, time and safety points only count in proportion to how clean the machine is, so finishing fast and dry never beats finishing clean. A PERFECT grade adds 100 and every main zone at 100% adds 50.

- **Targets.** Each shift has bronze, silver and gold scores (one to three stars) and a PERFECT tier. Stars need at least CLEAN.
- **Mastery medals.** Water Saver, Clock Puncher, No Corners Cut and Shop-Clean, per shift.
- **Shop Credits.** Paid for passing (more with more stars), for beating your record (on the improvement only), for first stars, medals and challenges, and for career milestones. Replaying the same result earns only the small shift wage.
- **Equipment** (WORKBENCH › EQUIPMENT): pressure head, flow restrictor, spray wand, degreaser doser, drain hose bore and inspection light. Every level changes the simulation, several carry tradeoffs, higher levels open as the campaign goes on, and any owned level (stock included) can be fitted.
- **Sprayer** (WORKBENCH › SPRAYER): body skins (banana, cow, camo, leopard, double rainbow, galaxy, neon, disco ball and more), accents, nozzle head, grip, hose, decals, hats, faces and charms, plus themed sets. Googly eyes, propellers and charms swing with the sprayer; the disco ball throws light. Visual only. Prestige finishes are earned through milestones, never bought.
- **Leaderboard** (title › LEADERBOARD): a board per shift and a career board of every shift's best added up. Nothing is sent until you choose a name; after that, new bests post after each shift and the score card shows where you landed.
- **Challenges** (SHIFTS › a passed shift): Rationed, Closing Bell, Fan Seized, White Glove, District Manager and Lean Shift. Optional, unlocked by campaign progress, and worth a score multiplier when beaten.

## Development

```
npm install
npm run dev      # local server
npm test         # simulation, scoring, progression, save and leaderboard tests (the SQL runs on in-process Postgres)
npm run build    # type-check and build to dist/
```

Vite, TypeScript and Canvas 2D. Progress is kept in `localStorage`. The leaderboard is one Vercel Function, `api/board.ts`, over a Neon Postgres database (`DATABASE_URL`, schema in `db/schema.sql`); without it the game plays as before and the board shows as offline. `npm run dev` has no `/api`: use `vercel dev` to try the board locally. Sound is synthesised with Web Audio. Fonts are Saira Stencil One, Barlow Condensed and IBM Plex Mono (SIL Open Font License).
