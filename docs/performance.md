# Android performance checks

## Method on 24 December 2026

The comparison uses Phase 3 (`fdc1e15`) and Phase 4 on a separate Android 16 emulator with two virtual CPUs, 2 GB RAM and software graphics. It runs a release bundle with Hermes, the app’s React Native views and the Expo SQLite adapter. No real players or match records are involved.

Each process runs libraries of 10, 100 and 250 matches in that order. Every match starts with 150 points. Players alternate forehand winners through deuce, so all eight new points can be recorded without finishing the set. Eight draft changes then exercise the draft write path. The current benchmark alternates selecting and clearing a provisional winner. This isolates the recording cost from time spent choosing a shot.

- Opening measures mounting the app through loading the resumable match. Database seeding, process startup and installation are excluded.
- Point and draft times run from the controller action to SQLite write acknowledgement. They exclude physical touch dispatch and the saved-point animation.
- Report and library times run from the navigation action through the React state change and two animation frames. A windowed library may continue rendering offscreen rows.
- The smallest library always runs first and includes one-time initialisation. Compare the same row across versions. Emulator scheduling, host load and graphics can affect timings. These measurements do not predict latency on a physical phone.

## Results

Medians in milliseconds across three process launches per build. Each save column uses 24 samples per library size.

| Build | Matches | Open | Point save | Draft save | Report | Library |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Phase 3 | 10 | 786.7 | 25.6 | 10.2 | 69.8 | 115.9 |
| Phase 4 | 10 | 776.6 | 19.3 | 7.1 | 72.6 | 233.8 |
| Phase 3 | 100 | 472.8 | 21.3 | 11.0 | 67.2 | 427.9 |
| Phase 4 | 100 | 479.4 | 17.6 | 7.7 | 83.5 | 67.0 |
| Phase 3 | 250 | 926.4 | 21.4 | 9.1 | 66.7 | 949.7 |
| Phase 4 | 250 | 1027.4 | 18.2 | 7.0 | 71.5 | 85.5 |

Point and draft saves were faster at every size. Rendering only the nearby rows cut the wait to return to large libraries. The first return with 10 matches was slower, even using a plain scroll view for small lists. The fixed run order makes it impossible to separate first-use costs from library size here. Opening 250 matches also took about 100 ms longer, and report times increased slightly. Recheck these on a physical device with the run order varied before changing storage. The app still saves each tap and uses the existing database and backup format.

## Repeating the check

Use a disposable Android emulator and the generated Android project. The instrumented build uses the app’s package ID and dedicated synthetic databases. Installing it replaces the normal application on that emulator.

1. Run `node tests/performance/profile.cjs` from the project root. It generates a copy under `output/profile` and instruments that copy with a test controller.
2. From `android`, run `ENTRY_FILE=output/profile/index.js ./gradlew :app:assembleRelease` with the same SDK and Java configuration as a regular preview build.
3. Install the generated APK only on the dedicated emulator. Start the app and collect the `TNPROFILE` records from Android logcat until the completion message. Force-stop the app between runs.
4. Build a normal installer with the default entry point before distributing a preview. Never distribute the instrumented APK.
