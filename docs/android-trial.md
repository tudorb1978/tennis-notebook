# Android practice match trial

The first Android build is for a practice-match trial of the courtside recording workflow. It works without an account and stores records on the device.

## Install and start

Copy `output/android/tennis-notebook-preview.apk` to your Android phone and open it. Android may ask you to allow installation from the app you used to open the file. Once installed, open Tennis Notebook.

The display name is Tennis Notebook. The Expo slug remains `tennis-notebook` and the Android package remains `uk.tennisnotebook.app`. Previews with the older `uk.tennistracker.app` package install separately. To transfer records from those older previews, create a JSON backup there, restore it in Tennis Notebook, and verify the imported records before removing the old app.

Tap Start recording your first match in an empty library or New match once you have saved matches. Enter your player's name and the opponent, add event details below Players, select a format and recording depth, then save the match. Open it and choose Start match when play is about to begin; only then select the first server. To reuse the event details, match format and recording depth from the latest match in an event, tap Add to event and pick the event. The six match formats and their scoring rules are described in [Match formats](match-formats.md).

Use Match details in the match header to correct the opponent's name or update the event, date, round, venue, surface, indoor or outdoor setting, and conditions during or after the match. This also works from a saved match's Match details option before it starts. Correcting a name keeps the recorded score, points and notes.

In **Point winner & last shot** mode, choose who won the point. Check the name above the shot choices and tap **Change** if needed. Tap Forehand or Backhand on the appropriate winner or error row to save the point. Use the three-dot button for Volley, Overhead, Other or an unknown stroke. Serve is also available for the server's winner or unforced error if no serve or return result has been entered. It records an ace or double fault respectively. Close returns to the shot choices without saving. Tap **Save without last shot** if you only know who won.

## What to try

1. Record several forehand and backhand winners and errors. Check both players' breakdowns in Report.
2. Close and reopen the app during a game. Try the same while the More shot types menu is open.
3. Use **Back to previous point** to correct the last stroke. In History or the match report, add a note or use **Details** to record a disputed call. Check that the score stays the same. Undo reverses the latest saved change during play.
4. Switch to **Serve information, point winner & last shot**. Follow the single active question from serve to return, then finish the point. Try Not sure on a serve to enter the return, then try **Skip to winner** on another point to skip both questions. Use Back to revisit a choice, and reopen the app during an unfinished return to check recovery.
5. If the players have the service order wrong, tap Switch server once. The switched order stays in place across points, games, sets and tie-breaks, including after reopening the app. Tap it again to switch back. Tap Adjust score to match the score in use on court and choose who serves next. Only recorded points contribute to statistics.
6. Use Pause and Resume recording for a break in play. The clock starts at Start match, and the finished match report shows playing time with pauses deducted. Use Finish early for retirement or abandonment.
7. Return to Matches. Open Event stats beside an event or Performance from the match list. Choose a player and date range, then export the filtered report as a PDF.

The most useful feedback is whether you can record a full match while keeping your attention on play, and where input slows you down. Check sunlight readability, accidental taps, access to Undo, and whether the right stroke choices are available.

## Keep a backup

Open Settings in the home screen header and choose Back up all records to make a JSON backup, then save or share it to a location outside the app. The backup contains restorable profiles, match history, observations, and unfinished entry drafts.

For a large library, save **every numbered file** from the same export. Use **Restore backup** in Settings once per file, in any order. Check the preview before importing. Tennis Notebook keeps existing records, skips identical matches and leaves conflicting versions unchanged. Verify the restored matches before removing the original app.

If the home screen warns about unreadable records, open **Settings → Backup and restore**. Choose **Back up readable records** and **Save recovery file**. Keep both private. The records backup can be restored normally. The recovery file contains the original unreadable rows for manual repair. Keep the original installation until those records are recovered. If the app says a newer version is needed, update it and check again.

PDF report and Export points CSV are available from a match's Report tab. Personal observations are off by default for each PDF. Names and match details still appear. Check the PDF before sharing. CSV files may include notes. Sharing opens the device’s chooser.

## Current scope

The first build supports singles and the six match formats, profiles for tracked players, opponents stored with each match, tournament/date grouping, surface and conditions, three recording depths, stroke statistics, serve/return observations, notes and call tags, history, edits, undo, active-stage score adjustments, suspension, retirement, abandonment, backups, and report exports.

It does not yet include accounts, cloud synchronization, coach access, timed formats, doubles service order, editing completed set scores, automatic change-of-ends reminders, or a custom format editor. Those remain separate work from testing the core recording experience.

The APK uses local preview signing. A public store release will need production signing, release packaging, privacy/support information, and broader device testing.
