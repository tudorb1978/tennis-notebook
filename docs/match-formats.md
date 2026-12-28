# Match formats

The six presets cover single sets, best-of-three matches and standalone tie-breaks. Each match stores a complete versioned rules snapshot, allowing later preset changes without changing historical results.

## Presets

| Preset | Ordinary sets | Deuce | Set tie break | Deciding stage |
| --- | --- | --- | --- | --- |
| One FAST4 set | First to four games | Deciding point | At 3–3, first to seven, two clear | None |
| Two FAST4 sets and a deciding match tie break | First two stages use FAST4 rules | Deciding point | At 3–3, first to seven, two clear | At 1–1 in sets, first to ten points, two clear |
| One normal set | First to six games, two clear | Advantage | At 6–6, first to seven, two clear | None |
| Two normal sets and a deciding match tie break | First two stages are first to six games, two clear | Advantage | At 6–6, first to seven, two clear | At 1–1 in sets, first to ten points, two clear |
| Best of 3 normal sets | Every set is first to six games, two clear | Advantage | At 6–6 in every set, first to seven, two clear | At 1–1 in sets, a full normal set |
| Single tie-break | No games | — | — | First to 7, 10 or a custom number of points |

A single tie-break defaults to seven points, two clear. Choose **Other** for a positive whole-number target. With **Sudden death**, the first player to reach the target wins. At 6–6 in a tie-break to seven, both players have match point. With **Two points clear**, play continues until someone leads by two after reaching the target. Standalone tie-breaks have no set or break points. Adding another match to the event copies the target and margin from the latest match.

All best-of-three formats finish as soon as a player wins two sets. In the match tie-break formats, a deciding match tie-break replaces the third set. Its points are stored separately from ordinary games; a result can be rendered as `4–2 2–4 10–8`. Best of 3 normal sets uses a full third set, with the same advantage games and 6–6 tie-break as the first two sets.

## Defaults and local variations

The FAST4 scoring defaults follow the [LTA junior matchplay definition](https://www.lta.org.uk/support-centre/competing/junior-competitions/lta-youth-competitions/matchplay/what-is-fast4-tennis/). The [2026 LTA organiser manual](https://www.lta.org.uk/4a7821/siteassets/roles/officials/files/fast4-open-tour-2026-organiser-manual.pdf) also describes no-ad games, set tie-breaks to seven with two clear, and deciding match tie-breaks to ten with two clear.

The user has confirmed the junior match structures and requested the additional full-set best-of-three option. Normal sets use advantage games. Service lets default to replay, with a separate play-on option in the format model. None of the tie-breaks in these presets has a point cap.

The model also supports alternative point targets, winning margins, and tie-break caps. A five-point sudden-death short-set tie-break is a distinct configuration, not an implicit consequence of the name FAST4.

## Service order

Ordinary games alternate server. Tie-breaks use one serve by the first server, then two serves by each player in turn. After a set tie-break, its first receiver serves the first game of the next set. Entering the deciding match tie-break preserves the service order from the preceding set.

Score adjustments require the next server. For a tie-break adjustment, the engine reconstructs the position in the service sequence from the point total and specified next server.

## Current implementation boundaries

The app implements the six presets, scoring and service transitions, active-stage adjustments, editing earlier point observations, detailed serve observations, suspension and resumption, retirement, abandonment, replay, and undo. Correcting an earlier completed set, timed formats, doubles service order, and change-of-ends reminders remain future implementation work.

Stroke is required for observed winners and errors. Explicit unseen strokes and winner-only records remain distinguishable. Aces count as serve winners. Double faults count as unforced serve errors and also have their own tally. Manual score adjustments flag incomplete point coverage and do not invent shot observations.
