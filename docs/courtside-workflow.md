# Courtside recording workflow

The first version should let a parent follow a junior match on an Android phone without losing points while navigating screens. The selected approach is Quick endings with stroke selection, using large controls in portrait orientation and immediate local saves. Stroke statistics are a primary coaching output.

## Match setup

Select your player and enter the opponent’s name. If you haven’t met the opponent yet, select **Name unknown**. The match will show “Opponent” until you enter their name in **Match details**. If you miss a required field, **Save match** takes you to the first one that needs attention.

For observations during warm-up, tap **Add match notes** under Players. **Save match** saves the text even if you collapse the field. After saving, use the notes shortcut on the saved match card, or tap any **Not started** match and choose **Add match notes** or **Edit match notes**. Saving notes leaves the clock stopped and the first server undecided.

These are the same notes you can edit during play and read in the report. They stay with this match when you add another match to the event. Match PDFs include them only when you select **Include personal observations**.

Choose one FAST4 or normal set, two FAST4 or normal sets with a deciding match tie-break, best of three full normal sets, or a single tie-break. For a single tie-break, choose the target and whether to win by two or play sudden death. Show a plain-language summary of the actual rules before starting. A format name alone must not silently determine ambiguous rules.

Choose the recording depth and save the match before play begins. The saved match appears at the top of the library with **Start match**, a notes shortcut and **Details**. Tap **Match format** or **Recording depth** to change the rules or recording options. Both appear on the saved match card, in the **Not started** menu and above **Who serves first?**. Saving changes keeps your first server selection. Only confirming **Start match** starts the clock and locks the rules. You can still change recording depth during play. When the list spans multiple rows, a shortcut opens the most recently updated live or paused match for the selected player. Opening search hides the shortcut. Tournament, round, date, venue, court surface, indoor or outdoor conditions, weather, ball stage, and notes belong to the match but can be added later. Setup should not require completing every optional field.

Remember useful defaults and offer a rematch shortcut that copies relevant setup into a new match. Keep each match's rules and participant details historically stable when presets or player profiles change.

### Recording depth

| Mode | What you record | Stats available |
| --- | --- | --- |
| Point winner | Who won each point | Score, points won by each player and match momentum |
| Point winner & last shot | How the point ended and which stroke was played | Adds winners, unforced errors and forced errors by stroke |
| Serve information, point winner & last shot | Serve attempts, returns and the last shot | Adds serve percentages, points won on first and second serves, and returns by stroke |

In either last-shot mode, **Ask after the point** offers two optional checkboxes. Both start off for a new event. Adding another match to an event carries forward the last match’s choices. During play, open **Recording** to change them and tap **Save settings**.

- **Points by rally length** uses five estimated shot counts. Short is 3–4, normal is 5–10, long is 11–15, very long is 16–20 and extremely long is 21 or more. The prompt and **Details** skip this choice for aces, double faults, missed returns and return winners. Changing a point to one of those outcomes clears the estimate and keeps the other notes.
- **Unforced errors by type** covers your player’s unforced errors, including missed returns and double faults. Choose **Long**, **Wide** or **In the net** for a placement error. Choose **Unknown** if you missed what happened.
  - **Mishit** means a swing that missed the ball or sent it straight into a side or back fence on the player’s side. It can also happen on either serve.
  - **Lack of effort** means your player chose not to chase a ball they could reasonably have reached. It’s unavailable on serves. The behaviour tag of the same name stays separate.

When both questions apply, unforced error type comes first. Tick **Don’t ask again this match** under either question before saving to skip it on future points. You can still answer it for this point. Back cancels the change. To bring the question back, open **Recording**, tick it under **Ask after the point** and save. Skips do not carry over to the next match at the event.

Answering the last applicable question saves the point. You can also save with partial details or none at all. An unanswered question stays blank. Back lets you change the ending. Use **Details** to add or clear these choices later. Reports show wins and losses by rally length and unforced errors by stroke and direction. The **Total** column counts points in each band. **Share** divides that count by all points in the report or set, including points with no length estimate. **Win %** uses only points in that row. Older estimates that span multiple bands appear under **Unknown rally length** and keep their original labels in **Details**.

In **Points by rally length**, the **Serve & return (1–2)** row groups aces, double faults, missed returns and return winners. The app identifies them from the serve and return results, even when rally length recording is off. A missed return counts whether the error is forced, unforced or unclassified. Each point appears once, so these outcomes take priority over any manual length estimate. Won and lost are from your player’s perspective.

In **Unforced errors by type**, **Total** counts your player’s unforced errors for that stroke. **Share** divides that count by all of your player’s unforced errors in the report or set. The **% by type** row shows each type’s share of all unforced errors. The **Mishit** and **Lack of effort** columns appear when those types have been recorded. The **Unknown** column includes both explicit unknowns and missing error types. An unidentified stroke has its own row.

Allow the observer to change depth during a match. Previously unrecorded information remains unknown, and reports show how much of the match each statistic covers.

## Recording a point

Keep the score, current server, and player names visible. Distinguish the official point outcome from the observer's description of the rally.

In **Point winner** mode, tap the player who won. After a point saves, the app ignores a repeat tap on the same scoring choice for 300 milliseconds. You can still choose a different outcome or undo the last point immediately during play.

In **Point winner & last shot** mode, choose who won the point. The selection survives a restart and the score stays unchanged. Tap **Winner** in the progress bar or **Change** beside the name to choose again. On **Last shot**, only the selected player can hit a winner. Only the other player can make an unforced or forced error. Tap **Forehand** or **Backhand** on the appropriate row, then answer any optional questions to save the point.

The cards follow scoreboard order. Lime and blue identify players. Unforced errors use a red cross, winners a green bolt and forced errors an amber shield.

Each row has a three-dot menu for Volley, Overhead, Other and I'm not sure. The last choice preserves the ending and leaves the stroke unknown. Other identifies a stroke outside the list. Serve is available for the server's winner or unforced error when no serve or return observation has been entered. It records an ace or double fault respectively. The menu survives a restart. Close or Android Back dismisses it without scoring or losing serve and return details.

If you only saw who won, tap **Save without last shot**. The point counts towards the score and the ending and stroke stay unknown.

In **Serve information, point winner & last shot** mode, both serves appear on one card. Tap **In** or **Ace** in the appropriate row, or **Double fault**. Any second-serve choice also records a first fault. When recording live, optionally tap **Fault** in the first row to save the first fault and focus on the second serve. **Back** restores both rows. An ace or double fault finishes the point immediately.

Enable **Serve faults by type** in match setup or **Recording** to see **Long**, **Wide**, **Net**, **Mishit** and **Not sure** for your player’s faults. The first row records the miss and leaves the second serve to play. The double fault row awards the opponent the point and records one unforced serve error using the same fault type. **Not sure** records a fault with unknown type. **Serve unknown** skips the serve result. Going straight to any second-serve option records the first fault with an unknown type.

The **Serve faults by type** table appears once a fault has been tracked. The first and second serve percentages each use all of your player’s faults on that attempt, including unknown types. The overall percentages use both attempts together. A double fault contributes one fault to each row.

**In** opens the return choices. In **Rally continues**, tap **Forehand**, **Backhand** or **Stroke unknown** to record a successful return and choose who won the point. **Skip return** leaves both the result and stroke unknown. Serves and returns in play use the player's colour. Aces use the winner bolt and double faults use the unforced-error cross.

Under **Point ends on return**, choose the stroke on the Unforced error, Return winner or Forced error row. The final row records a miss when the type of error is unclear. The outlined **Stroke unknown** button in any row records the result without a stroke. A return winner awards the receiver the point and records a successful return and a winner on that stroke. All misses award the server the point. If you saw the stroke but could not tell which type of error it was, History and the detailed report keep the stroke and mark the error type as unknown. Neither error total increases.

**Not sure** on either serve advances to the return result while keeping the unobserved serve unknown. **Skip to winner** takes you straight to the point winner. Both shortcuts preserve a first fault already entered. Tap a completed step in the progress bar or the pencil on a summary row to revisit that question. Changing the winner keeps the serve and return. Changing the return keeps the serve and prompts for the winner again. Changing the serve prompts for the return again. Android Back revisits the preceding question without saving a point. Save the current question alongside observations so explicit unknown answers survive a restart.

Support both entering serve details as play happens and filling them in after the rally. Save partial observations so an interruption does not erase work. After saving, the scoreboard briefly shows who won and the new score. **Previous point** and **History** identify the winner and describe the ending using the same wording. Check the label on **Undo** before tapping. For example, **Undo notes** reverses the most recent change to a point’s notes and leaves the score alone. **Undo point** removes the point.

### Recording behaviour

Behaviour is optional in all three recording modes. A blank point means no observation was recorded.

- Tap **Behaviour** in the header from any scoring step. **Done** returns to that step with your entries intact. Changes save immediately. Tap the information icon for definitions.
- **Previous point** shows the last saved point, who won and how it ended. Select the player you observed. Record their effort during that point, their reaction and how they prepared for the next point. For example, after point 24, both **Frustration** and **Positive reset** belong to point 24, even if you have already entered the serve for point 25. Tap a selection again to remove it.
- The **Behaviour** card below **Previous point** has one-tap shortcuts for your player. Selected shortcuts keep their icon and show a tick. Other recorded observations appear with the player's name. Use **View all** for either player. Choose up to six shortcuts using the settings icon on this card or **Settings → Quick observations**. Save an empty selection to hide the shortcuts on this device.
- **Ongoing** tracks behaviour across multiple points. It opens by default before the first point. Select the player, then choose a behaviour to start tracking. The badge in the header counts ongoing observations across both players.
- Starting a period after point 24 includes point 25 onwards. Stopping after point 28 includes points 25 through 28. Frustration and distress can each be marked as a single incident, an ongoing period or both. Starting the opposite body language closes the earlier one for that player.
- The Behaviour card shows active observations for both players and when each started. Tap **End** to stop just that observation at the last saved point, even midway through entering the next one. Periods survive pauses, new sets and app restarts. The final point closes any remaining periods. A period covering no points leaves no entry once closed.
- Use **Details → Player observations** for incidents on earlier points. Tap **Save details** to apply those changes.
- In **History**, edit or remove a period during the match. If you forgot to stop it, clear **Still ongoing** and enter the last point to include. **Undo tag** reverses the most recent period change. Check **Report → Behaviour → Show point ranges** for the ranges. Point-by-point PDFs include them only when personal observations are enabled.


### Behaviour & mindset

**Report → Behaviour** appears once a point has a recorded incident or an ongoing observation. Select the whole match, a set or the deciding tie-break. Each incident counts once for the player it belongs to. A point may have several incidents. A zero means none were recorded for that player.

**After an incident** appears when you record an individual incident for your own player in the selection. Choose **After points lost** or **After points won**, then tap an incident. For example, after points lost, **Frustration** compares losses where you recorded frustration with all other losses. An absent tag means only that you didn’t record it. You can review either group and expand any point to see the score, shots, notes and subsequent results.

**Next point** shows how often your player won the following point. **Next 3** counts points won in complete groups of three. A win, a loss and a win contribute 2/3. Groups can overlap. A score adjustment stops a sequence, while a server change lets it continue. Choose **Match** to follow play across sets. Selecting a set or tie-break keeps the analysis within that selection. Incomplete sequences remain available for review. Small samples warrant caution, and the results cannot tell you what caused a win or loss. This analysis is on screen only.

**During a period** compares your player’s points while an ongoing observation was active with all other points in the selection. For example, if you recorded frustration for two periods of three and seven points, **During** combines all ten points. **Outside** includes points with other observations and points with none recorded. If behaviours overlap, each point counts once for each relevant behaviour. Only recorded points count, even after a score adjustment.

Tap a behaviour for service and return results, first serves, double faults, winners and unforced errors. Fractions show the sample behind each percentage. A dash means there were no eligible points. Select **During** or **Outside** and open a range. Tap the results strip to jump to a point or use the arrows to step through its neighbours. The review shows the score before the point, shots, notes and any overlapping observations for your player. This comparison is on screen only.

**Explore behaviour timeline** lines up one player’s observations with the last five recorded points on the momentum chart. Choose a player and tap a bar to inspect a point. Dots mark individual incidents. A dot can represent several incidents of the same colour. Each horizontal band shows how long an observation lasted. Gaps mean no observation was recorded. The chart describes what happened together and cannot establish why a point was won or lost.

Tap a dot or band to find the nearest observation on that row. Use single arrows to move one point at a time or double arrows to jump between incidents and the starts of periods. Switch players to compare the same point. Zoom into a set to spread out crowded dots. The detail card keeps the full period range, including any points in another set.

Each uninterrupted period counts once for the match. A period covering points 48–54 with a set ending at point 49 covers two points in the first set and five in the next. Each set shows one period. **Show point ranges** uses the original match point numbers. Different behaviours can overlap, so their point counts can add up to more than the number of points played.

### Point examples

- For an opponent's backhand unforced error, tap Backhand in the opponent's unforced-error section.
- Tracked player's second serve is in, then opponent hits a return winner: preserve the serve observation and the opponent's winning return.
- Observer sees only the awarded outcome: record the point winner and leave stroke and cause unknown.
- Observer disputes a line call: retain the awarded point, separately attach a disputed-call observation, and allow a note about who made the call.

### Design review for the evaluation branch

The current question sits directly under the point number and progress strip. On a 360 × 740 screen with default text size, all three shot rows and **Save without last shot** fit above the navigation bar. The clock moves to the serving row on short screens and the event name stays available in Details. Break, set and match point alerts sit beside each player so the shot buttons stay in place. At larger text sizes the controls can wrap and scroll.

| Situation | Taps | What to try |
| --- | ---: | --- |
| Point winner | 1 | Tap the winning player. |
| Point winner & last shot | 2 | Choose the winner, then the stroke on the appropriate row. |
| Detailed, ace | 1 | Tap Ace in the first or second serve row. |
| Detailed, double fault | 1 | Tap Double fault. |
| Detailed, either serve in and missed return | 2 | Tap In, then the stroke in the appropriate missed return row. |
| Detailed, either serve in and rally | 4 | Enter serve, return with stroke, point winner and a forehand or backhand ending. |
| Detailed, missed the start | 3 | Tap Skip to winner, choose who won and tap the stroke. |

Three practical questions for a courtside trial

- Can you find the right player and stroke after looking away? Player order stays fixed. Lime and blue identify the player who hit the shot. The previous point names the player who made an error separately from the player who won.
- Can you tell whether the next point has started? The point number advances when the point is saved. Partial answers only move the progress strip.
- Can you correct a return quickly? Tap its row, enter a different result and check the serve remains intact. Try the same after a restart.

## Corrections and interruptions

At the start of each new set, set tie-break or match tie-break, and after a score adjustment, the app names the next server based on the current service order. Check who is preparing to serve on court. Tap **Yes** to confirm the expected player or **They’ve switched serves** to select the other player. You can pause or leave the match and answer when you return.

**Switch server** reverses the service order until you switch it again. Normal game and tie-break rotation continues within that order across set boundaries and app restarts. A switch affects future points only. Confirming the expected server leaves the order unchanged.

Tap **Notes** on the previous point to type immediately. The card previews one line of the saved text. Clear the text and save to remove the note. Use **Details** for rally length, unforced error type, questionable or disputed calls and player observations. Each action keeps the other information intact. Both are also available in History and the match report.

Choose **Back to previous point** to revisit the last saved point. If you’ve started entering the current point, you’ll be asked before its details are discarded. The scoreboard shows the score before the previous point, with its original server. In **Point winner** mode, choose the winner again. In either last-shot mode, the winner is already selected. Use the progress bar to change the winner, serve or return. Choose **Cancel changes** to keep the original point. Saving replaces the point and keeps its notes and observations. If a score adjustment follows the point, undo that adjustment before changing the winner.

Between points, Undo reverses the latest saved action. On Return, Winner and Last shot, use the progress bar to correct earlier choices. The only on-screen Back button during point entry is on the second serve after a first fault. Undo is also hidden in History and Report while a question is in progress to avoid deleting both a draft and a saved action. In History and the match report, **Notes** and **Details** let you annotate any point while keeping the original winner, serve, return and last shot.

Treat a point with a known winner but unknown details differently from a score jump over an unknown number of points. Neither should invent serve or shot statistics.

Use **Adjust score** to follow the score on court. Check the preview with your player first before applying. Changing the game totals keeps both players’ point selections. Tie-break points and ordinary game points are kept separately while the form is open. After applying the adjustment, confirm who serves next. The reason defaults to **Different score on court**. You can also select **Dispute / referee decision**, **I made a mistake** or **Other**. With **Other**, you can type a reason or leave it blank. Match history shows the typed reason if provided, otherwise the selected option.

In **Points → All points**, each adjustment appears where it happened, with the scores before and after and the reason. A **Server change** row shows the expected server, the player selected on court, the score and what prompted the switch. Routine service rotations and confirmations of the existing order leave no extra rows. The **Point by point** and **Full combined report** PDFs include the same entries. Adjustments leave point numbers and statistics unchanged. Undoing an adjustment removes its entry from the report.

Use **Pause** for a temporary interruption. Under **Finish early**, choose the retiring player and check the winner on the confirmation button, or choose **Abandoned · no winner**. Finishing locks the score.

For timed formats, explicitly define duration, whether an ongoing point finishes, how ties are handled, and whether interruptions pause the clock. Recover timing from persisted timestamps and clock actions after the app is closed.

## Match review and reports

**Overview** covers the whole match. **Set stats** is available for multi-set formats. Select a set or the deciding match tie-break, then switch to **Points** to review the same stage. **All points** includes score adjustments and server changes. **Pressure** shows break, set and match points for either player, counting a point once even if several labels apply. **Notable** shows written point notes, calls and player observations. Rally length and error direction alone stay in the full log and the statistics.

Lead with each player's winners, unforced errors, and forced errors broken down by stroke. Include totals and an explicit category for an unseen stroke when needed. Aces count as serve winners. Double faults count as unforced serve errors and also have their own tally. These breakdowns must update after editing or undoing a point and be available across matches as well as in a match report.

Also provide a score summary, point history, serve and return statistics where available, tags, and notes. Reports should offer both chart styles from the existing paper workflow.

A dash on screen or **Not recorded** in a PDF means the relevant serve or return outcomes were unavailable. A zero means there were observations and no instances of that outcome. The coverage line below the table shows how much was recorded across all recording modes. For example, first-serve percentage uses only service points with a known first-serve outcome. A score override can preserve the official result while leaving point-based statistics incomplete.

Long-term views should filter by player, tournament, date, opponent, surface, ball stage, and format. Compare like-for-like data and show sample size before suggesting patterns. Coaching observations should remain distinguishable from measured counts.

## First implementation scope

Start with singles, multiple saved players, a small selection of explicit formats, all three recording depths, undo and corrections, local history, a basic match report, and restorable export and import. Singles is a proposed first-release boundary; the user has not excluded doubles from the longer-term product.

Cloud backup, device synchronization, coach invitations, and richer longitudinal reports can follow. Public release requires testing the full setup, recovery, backup, and recording workflows with people beyond the first family.

## Decisions to resolve through examples

- Which additional stroke categories and serve or return details are needed beyond the initial choices.
- The preferred balance between input during the rally and after the point.
- Whether doubles is needed in the first usable version.

## Returns

Open **Returns** in a match, set, event or player summary. **All serves**, **First serve** and **Second serve** filter both receivers. Tap **Show returns by stroke** to compare forehands and backhands. If a return stroke is unknown, its attempt still counts towards the total. A player may run around a backhand, so the stroke alone cannot establish where the serve was aimed.

- Attempts include recorded misses, outright return winners and returns that started a rally. Aces, double faults and skipped return results are excluded. A known first fault identifies a second serve. Attempts without a known serve number appear only under **All serves**.
- **Returns in** includes return winners. **Points won** includes those winners and any rallies the receiver won. **Rallies won** uses only the rallies that started. For example, two winners, three misses and five rallies with three won give 5/10 points won and 3/5 rallies won.
- In the stroke tables, the percentage beside attempts is the share of all recorded attempts for that receiver and serve selection. Each other percentage uses attempts for that stroke, except for the rally win rate.
- Statistics PDFs include the serve splits automatically. **Include match insights** highlights larger differences between strokes when both strokes have at least eight attempts and stroke coverage reaches 70%. Point-by-point PDFs omit the tables.

## Event stats and player performance

Open **Event stats** beside a tournament. If only one tracked player is visible, the report includes their whole tournament, even when you searched for a single opponent. If multiple tracked players are visible, choose whose results to review. On a phone you can switch between the event’s players without expanding the filters. Tap a result to open its match report. A paused match stays paused. Back returns to the expanded results with the same player and dates. Returning to the library keeps your search. **Report filters** changes the player, event or date range. **Match results** shows the opponents, rounds, scores and recorded points behind the totals. Matches that have started count, including unfinished matches. A match saved before play starts is excluded.

The comparison shows your player alongside all opponents combined. Serve and return percentages use all observed attempts across the selection. Fault and unforced error directions refer to your player. The report includes observation counts and keeps free-text notes in individual match reports.

For a period spanning several tournaments, use **Performance** and select **All events**.

### Points by serve

In match, set, player and event statistics, **Points by serve** shows wins and losses from the tracked player’s perspective. Read **Own 1st serve** as “How often did my player win the point after getting their first serve in?” Read **Opp. 2nd serve** as “How often did my player win the point when receiving a second serve?” Double faults count as second-serve points won by the receiver. A recorded first fault identifies a second-serve point even if you skipped the next prompt. Points with no known serve number are excluded. The table appears when at least one serve number is known.

### Player trends

Open **Performance → Trends**. Tap the player’s name to change player or period. Choose 5 or 10 completed matches, or 4, 12, 26 or 52 weeks ending on the latest completed match day. Trends covers all events. Retirements, abandoned and unfinished matches stay out of the comparison. Match tie-breaks count towards the match result and point statistics but are excluded from sets won.

Tap the statistic to choose a category and measure. **Recent** and **Previous** compare adjacent periods. Tap either to explore its matches, starting with the most recent page. Use the arrows for earlier or later matches. Select a bar to see the exact counts and open **Report**. Back returns to the selected match in Trends.

Each percentage uses combined counts across the period. Winning 2 of 3 break points in one match and 1 of 1 in another gives 3 of 4, or 75%. A dash means there was no sample. Check **Recording coverage** before drawing conclusions from changes. Trends for individual unforced error types use all errors with a known type. The unknown share uses all unforced errors. Observation percentages show how often you added a tag. Several positive tags on a point count once towards positive observations. A point without a tag tells you nothing about the player’s behaviour.

Trends stays on screen. Choose **Summary** for a printable player report.

### Behaviour across matches

Open **Player performance → Behaviour**. Choose a player and the last 5 or 10 completed matches, a number of weeks, or all matches. Weekly ranges end on the player’s latest completed match. Tap **Previous** to compare the preceding group when available. The coverage card counts matches with at least one incident or ongoing period recorded for your player.

**After an incident** separates points lost and won. For example, the frustration row after lost points compares the next point after a tagged loss with the next point after other losses in those same matches. The detail shows the next three points too. Sequences stop at score adjustments and match boundaries. An incident on the final point still counts as an observation.

**During a period** compares points played while a particular observation was active with other points in those matches. Tap a row for service, return and shot statistics. A point can belong to more than one behaviour.

Each row pools counts from matches containing that observation. A tag you didn’t record gives no evidence of how the player felt. Check the sample sizes and note-taking coverage before comparing periods. Tap a contributing match to review the individual points. Close the match analysis and tap **Performance** to return to the same comparison.

### Behaviour insights

Open **Behaviour** in a match or in **Player performance**. Tap a finding to review its evidence. Select the whole match, a set or the deciding tie-break to see findings for that selection. Player performance follows the selected group of completed matches. These insights concern your player alone.

The app highlights up to three of the largest differences, one per behaviour. After an incident it compares next points following the same result. During an ongoing observation it compares points won, serve and return results, first serves in, double faults, winners and unforced errors with the rest of play. Known endings provide the denominator for winners and unforced errors.

- Each difference must reach 10 percentage points, with at least 8 results on each side for an individual match or set and 30 on each side across matches.
- Across matches, at least three matches and 60% of contributing matches must support the direction. A supporting match needs at least three results per side. Removing any one match must leave at least five percentage points in the same direction.
- Serve and shot details must be recorded on at least 70% of the relevant points on both sides, with coverage differing by no more than 15 percentage points.

These thresholds guide which comparisons appear. They do not establish cause. A missing tag means there was no recorded observation. Small samples remain visible in the tables.

### Match and event insights

Open **Match report → Overview** or **Event stats**. Tap **Show all** to expand the highlights. A finding needs at least eight relevant observations per rate and at least 70% coverage. When there is too little evidence, the section stays hidden.

- Tap a match highlight to see the counts behind it. For multi-set matches, tap a set to open its statistics. For pressure, recovery and momentum, **View in Situations** opens the corresponding comparison.
- Event insights use the current player, event and date filters. They pool the recorded points, including play before a pause or retirement. Tap a highlight to see the contributing matches. Opening a report and returning keeps your place in the list.

#### Comparing players in a match

For completed matches with at least 16 recorded points, tap **Compare players** in Match insights. The overview highlights the leader in each comparison. Ties have no highlight. Select **Match insights** when exporting a PDF to include the same comparisons at the end.

- **First serve battle** compares the percentage of first serves in and the gap in percentage points. Check the points won on first and second serve to see what that meant in this match. Each player needs eight observed first serves and 70% serve coverage. The coaching guide rates up to 55% as very low, above 55% to below 65% as low, 65% to below 75% as average, 75% to 80% as good and over 80% as very good. These are suggested reference points.
- **Unforced errors battle** compares counts across all strokes, including double faults. It needs an ending for at least 70% of points.
- **Shotmaking quality battle** compares winners minus unforced errors on those same points. Aces count as winners. Forced errors are excluded from the balance and remain in the shot breakdown.
- **Forehand battle** compares forehand unforced errors and the balance of forehand winners minus forehand unforced errors. It needs the last stroke for at least 70% of points and at least eight forehand winners or unforced errors across both players. These are point endings. The app does not count every forehand attempted.

**Other differences** can highlight serve, return, pressure points and rally length when a gap reaches 12 percentage points and represents at least three points in the smaller sample. Other stroke balances need eight relevant endings, at least three for each player and a gap of four or more. A point with several pressure labels counts once. Rows can overlap, so avoid adding the differences together.

### Player insights

Open **Performance → Insights** to review the latest ten completed matches. Tap the player and period to change the selection or focus on **Serve & return**, **Shots & errors**, **Rally length**, **Pressure**, **Recovery** or **Momentum**. Tap a finding to see the counts, coverage and contributing matches. In a comparison, use **Recent** and **Previous** to switch match lists. Opening a match and coming back keeps the selected finding and page.

The app calculates up to six findings on the device. Findings describe the recorded results only. Opponents and conditions can vary, so a change in results alone cannot explain why it happened.

- Each percentage needs at least 30 relevant observations and 70% recording coverage. At least three matches and 60% of contributing matches must support the finding. A match needs three relevant observations to contribute a supporting vote. Removing any single match must leave the pattern in place.
- Score-only records can show overall service and return results. A share of 60% or more highlights a strength, and 40% or less suggests a discussion. First and second serves are compared only when the gap reaches 12 percentage points. Double faults are second-serve points. Return attempts exclude aces and double faults.
- The app looks for double faults on at least 10% of known service outcomes, missed returns on at least 25% of observed returns, and repeated fault directions on at least 60% of faults with known direction. Missing observations stay out of the percentages.
- For winners, unforced errors and forced errors, a leading stroke can appear when it accounts for at least 45% of that player's recorded endings of that kind. This includes returns and excludes serves and unknown strokes. We only know which stroke ended the point, so we cannot calculate how often each attempted shot succeeded.
- The app highlights a direction when at least 60% of this player's unforced errors with a known direction go long, wide or into the net. It checks each stroke first, then combines non-serve strokes if no single stroke qualifies. Serve faults stay in **Serve & return**.
- Rally results use **3–4**, **5–10** and **11+** shots. The last group combines all three longer bands. Aces, double faults, missed returns and return winners are outside these groups and their coverage calculation. Unknown lengths lower coverage. We compare short and long rallies when win rates differ by at least 12 percentage points. Individual groups can appear at 60% or more or 40% or less.
- Changes use adjacent periods and pooled counts, with at most a 15 percentage point difference in coverage. The minimum change is eight percentage points, five for the share of points with a known final stroke ending in the player's non-serve winners or errors, and four for double faults and return winners. Match-count comparisons require two full periods.

The **Pressure**, **Recovery** and **Momentum** findings compare two groups of points in the selected period. Both groups must meet the sample and coverage requirements and the gap must be at least 12 percentage points. Tap **View evidence** to see how each match contributed, or use **Situations** for the underlying counts even when no finding appears.

- **Pressure** compares break points faced with other service points and break opportunities with other return points. It also compares all break, set and match points with other points, and tie-break points with regular games. Overlapping stakes count once.
- **Recovery** compares the very next point after an unforced error, double fault, missed break point or loss of serve with the next point after other relevant losses. Unforced errors and double faults need known endings. The score alone is enough for missed break points and loss of serve.
- **Momentum** compares the next point after losing three in a row with the next point after winning three in a row. Each run contributes once when it reaches three. Another comparison uses points played ahead and behind in games, excluding level scores and tie-breaks. Runs and next-point sequences stop at score adjustments and match boundaries.

These thresholds control which topics appear on screen. They are neither age benchmarks nor technical assessments.

### Recovery and pressure

Open **Performance → Situations**. Tap the player and period to select the last 5 or 10 completed matches, 4 to 52 weeks ending on the latest completed match, or all completed matches. Tap the situation to see the available choices and counts. Select a match to see the points behind the comparison. Back returns to that comparison. **Match report → Situations** also works during play, using just the points recorded so far.

**Recovery** shows how often the player won the next point and how many points they won over the next three. For example, two complete sequences of three give six point outcomes. Sequences may overlap if two setbacks happen close together. The next point can count even if there are fewer than three left. Sequences stop at a score adjustment or the end of a match. **Same game only** also stops at a game boundary or change of server and excludes tie-breaks.

- Double faults are compared with other known losses on serve. The unforced error category here excludes double faults so you can examine them separately.
- A missed break point is a lost chance to break the opponent. Losing serve is a separate category, and the response necessarily starts in another game.
- Disputes and frustration depend on recorded tags. An untagged point gives no evidence of what the player felt. The comparison describes what followed each tag and cannot explain why it happened.

**Pressure** counts each break, set or match point once in the combined figure, even when several apply. Select individual chances or points faced, advantage-game deuce, deciding points at deuce, tie-breaks, or points serving for the set or match. Closing-game results use the actual server on the last point of the game. Other points provide the comparison, restricted to the same serving or receiving role when the situation requires one.

Counts are pooled across the selected matches. Check the denominators, especially when recording modes vary. A dash means no sample. These comparisons are on screen only.

### Momentum

Open **Situations → Momentum** in player performance or a match report. Tap a row to see the matches and points behind it. Score-only matches count too.

- **Streaks** shows the longest winning and losing runs. Select either side to see how often a run reached 2, 3, 4, 5 or 7 points and how often the player won the very next point. Five losses in a row count once in each of the 2, 3, 4 and 5 rows. The next point can cross games and sets. Runs stop at score adjustments and match boundaries. A run with no next point still counts as a run.
- **Games** shows how often the player held after breaking or broke back after losing serve in the same set. It also shows opening games after winning or losing a set. Only completed regular games with no intervening score adjustment count. To include the start of a deciding match tie-break, use **Recovery → Lost set tie-break**.
- **Set score** uses the game score before each point. A player ahead 1–0 after holding serve is ahead in games but level on breaks. Breaks use the actual server on game point. If the game score is adjusted, break comparisons resume at the next set. Select a row to compare serve, return and shot results against all regular games. Missing observations stay out of the relevant percentages.

### Match momentum chart

In a match report, tap the chart in **Overview** or use **Situations → Momentum → View momentum chart**. Green bars above the line favour your player. Blue bars below favour their opponent. Each bar compares points won over the five points ending there. For example, winning four and losing one gives a green bar three units high. The point at the end of that stretch may still be a loss.

The first few bars use however many points are available. The count continues across games and sets. An amber line marks a score adjustment and starts a fresh count. Switching servers alone keeps the count going.

Choose a set to zoom in. Tap the chart or use the arrows for the exact point, its score beforehand, the recorded shots and any notes. **Pressure** and **Notes** restrict navigation to matching points. The other bars fade so the surrounding play stays visible. The chart is available on screen in all recording modes.

## PDF reports

Choose **PDF report** from a match, event or player report. On Android, prepare the PDF to view or share it. Browsers download the file and can also share event or player PDFs when supported.

**Include momentum chart** starts on for each match export with recorded points. All four formats show the match chart below the score and any match notes. The full combined report for a multi-set match also shows a larger chart before the point log for each played set and deciding match tie-break. The numbers along the bottom match the point log. The five-point count carries across sets and resets at an amber score adjustment marker. Turn this option off to omit all charts.

**Include match insights** adds the same highlights shown in Overview and any player comparison to the end of all four match PDF formats. It starts off for each export and is unavailable when there are no findings. You can share the figures while keeping your notes private.

**Include behaviour analysis** adds your player's comparison tables for incidents and ongoing observations. **Include behaviour insights** adds the findings and their supporting figures. Both switches start off, appear only when data is available and work independently of personal observations. Neither switch includes written notes, calls or the opponent's behaviour.

Match exports use the whole match in all four formats. From **Player performance → Behaviour**, **PDF report** uses exactly the selected recent, previous or all matches group. Check the dates in the export dialog. From **Summary** or **Event stats**, the behaviour section uses completed matches within the report filters. Other totals can include unfinished matches.

**Include personal observations** starts off for each export. Names, match details, measurements, scores and server changes still appear where relevant. Custom score adjustment reasons appear as **Other** unless included. The setting affects PDFs only. CSV files and backups can contain personal notes.

In match PDFs, **Include personal observations** adds incident counts and the number of periods and points covered by each ongoing behaviour wherever statistics appear. The set tables count only the points in that set. A period spanning two sets counts once in the match total.

With both **Include personal observations** and **Include momentum chart** selected, the behaviour timeline appears under each chart that has observations. Follow the same point number across the momentum bars and player rows. A dot marks a point with one or more incidents of that colour. A band shows an ongoing observation. Gaps mean nothing was recorded. Turn momentum off to keep the tables without the charts.

For player and event reports, opting in adds observation and call totals. Written notes stay in the individual match reports. In all four match PDFs, opting in puts any match notes just below the score summary, before the statistics or point log.

- **Match stats summary** includes statistics for both players.
- **Match & set stats summaries** adds statistics for each set played and any deciding match tie-break. It is available from the first set of a multi-set format.
- **Point by point** shows scores, shots and adjustments in order, without the match and set statistics tables. Opt in to include point notes, behaviour, calls and custom adjustment reasons.
- **Full combined report** includes the match summary and the point log with set statistics. For a single-set format, the match and set statistics are identical and appear once.
