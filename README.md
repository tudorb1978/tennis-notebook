# Tennis Notebook

A courtside tennis recording app for parents and coaches, targeting iPhones, iPads, Android phones, and Android tablets. Match recording must work without an internet connection and support both quick point outcomes and more detailed serve and return observations.

The app should eventually be usable by other families. Player and match records are private by default; making the app public does not publish its users' data.

## Tournament feedback review

Phase 7 is on hold. Work through these areas with the parent before adding new analysis.

1. **Complete** — Before play, you can add match notes and review or change the format and recording depth.
2. **Complete** — Previous point previews the saved note and provides separate Notes and Details actions.
3. **Complete** — The Behaviour card and header button separate actions during and immediately after the previous point from observations that continue across points.
4. **Complete** — Use Back to previous point to change the last result. History and match reports offer Notes and Details only for each point.
5. **Complete** — Back to previous point handles recording mistakes. Undo still reverses the latest saved action.
6. **Next** — Review match statistics and reports after the next tournament.

After the sixth review, remind the parent to revisit Phase 7. The focus is progress over time on serve, forehand and backhand, including returns with their respective strokes, and helping parents understand the four battles.

## Proposed feature freeze after Phase 7

Phase 7 is the last planned feature phase before a pause for real-world testing. Agree its scope before implementation. Keep further ideas in a backlog during the pause.

- Test with families and coaches at real matches. Check whether a new user can set up a match, record points, recover from mistakes and share an appropriate report without guidance.
- Prioritise faults affecting saved data, scoring, offline use, privacy and usability. Verify backup and restore across upgrades.
- Use pilot feedback to decide publishing readiness, supported devices and pricing before adding more features.

## App identity

- Android display name **Tennis Notebook**
- The Expo slug, npm package and local folder use `tennis-notebook`.
- Android application ID and iOS bundle identifier: `uk.tennisnotebook.app`.
- URL scheme: `tennis-notebook`.

Android application IDs cannot contain hyphens, so the platform identifiers use `tennisnotebook`. The existing visual wordmark uses the stylized spelling “Tennis Notebook”.

Builds using this identifier install separately from earlier `uk.tennistracker.app` previews. Back up records in the old app and restore them in the renamed app before removing the old installation. The SQLite filename and backup format marker retain `tennis-tracker` for data compatibility.

## Technology decisions

- React Native and Expo for the mobile app.
- TypeScript for the app and independent tennis scoring and statistics logic.
- SQLite through expo-sqlite for local storage.
- Restorable backups and portable exports in the first usable release.
- Accounts, cloud synchronization, and coach access as later additions to the same architecture.

The first native trial device is an Android phone. Phone and tablet layouts share the application operations; native iOS and tablet verification are tracked separately.

## Design documents

- [Courtside workflow](docs/courtside-workflow.md) describes setup, recording, corrections, and reports.
- [Technical design](docs/technical-design.md) describes scoring, persistence, and a path to public use.
- [Application structure](docs/architecture.md) explains the boundaries between rules, application operations, layouts, and platform adapters.
- [Phone and tablet support](docs/tablet-readiness.md) describes rotation, window resizing, adaptive layouts, and native verification still required.
- [iPhone/iPad build preparation](docs/ios-release.md) covers local preflight, EAS profiles, individual account setup, and the first TestFlight trial.
- [Match formats](docs/match-formats.md) records the six supported presets and their explicit scoring rules.
- [Android trial](docs/android-trial.md) explains installation and what to try during a practice match.
- [Development](docs/development.md) covers builds, tests, storage, and remaining public-release work.

## Current stage

The Android application implements Quick endings with stroke selection, six match presets, player profiles, offline match history and recovery, serve and return observations, stroke statistics, point notes and details, previous-point corrections, undo, active-stage score adjustments, suspension, retirement, and abandonment. It includes JSON backup/restore and PDF/CSV report exports.

SQLite saves each recording action before the app advances the score. Pending stroke selections and serve observations are also persisted. The existing JavaScript and Flutter projects remain reference material.

## Running the domain checks

Use Node.js 24.12 or later. Install dependencies with `npm ci`, then run `npm run check` for type checking and domain, storage, application, and dependency-boundary tests. `npm test` runs the tests alone. The browser suites cover the complete match journey, editing, service order, large libraries, tablet layouts and exported reports. See [Development](docs/development.md) for instructions.

The source in `src/domain` has no dependency on Expo, React Native, SQLite, or cloud services. The Android and browser interfaces share these rules.

The Android preview has been used at real matches. The preview installer uses development signing. Public distribution still needs release signing and device verification. See the [24 December 2026 performance checks](docs/performance.md) for the latest emulator results.
