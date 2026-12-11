# SWARF

Hose out a ski and snowboard edge-grinding machine at the end of the shift.

Eight shifts. The store closes at 9:00; the clock starts at 8:40. Tap DONE when you think it is clean and the machine gets inspected with a flashlight.

## Controls

| | Touch (iPad) | Mouse / keyboard |
|---|---|---|
| Aim | Right thumb, below the machine: drag to move the aim mark | Move the mouse |
| Spray | Left thumb on the pressure bar, bottom left. Higher is harder and uses more water | Hold left button |
| Move in close | Hold the aim still while spraying | Same |
| Pattern | Tap the dial (right edge) | Click the dial, `1`–`4`, or `Space` to cycle |
| Jog the disc a quarter turn | JOG DISC arrows below the machine, or twist two fingers | `Q` / `E` |
| Pause | Menu button, top left | `Esc` |

## The job

- **JET** is narrow and strong but short-ranged. It strips swarf paste and knocks P-tex ribbons loose, and it is the only thing that lifts rust, at close range.
- **FLAT** is the wide fan for covering ground.
- **SHOWER** is gentle and uses the most water. It floats loose debris to the drain and clears a clogged hose when held on the outlet.
- **MIST** rinses thin film for very little water.
- Nothing vanishes. Runoff carries what you wash off down the pan to the outlet and leaves a film where it slows or pools. Work top to bottom, back to front.
- Hidden spots (inside the disc holes, the rim under the guard, behind the pulley, under the carriage) need the nozzle close in, a disc jog, or a jet along the front lip of the carriage. They only matter for a PERFECT.
- Keep water off the stainless motor housing. Fill the moisture meter and the breaker trips.
- Less water and an early finish grade higher. CLEAN or better opens the next shift.

## Development

```
npm install
npm run dev      # local server
npm test         # simulation and save tests
npm run build    # type-check and build to dist/
```

Vite, TypeScript and Canvas 2D. No backend; progress is kept in `localStorage`. Sound is synthesised with Web Audio. Fonts are Saira Stencil One, Barlow Condensed and IBM Plex Mono (SIL Open Font License).
