# Android performance checks

## Player and event reports · 28 December 2026

Phase 3 (`43b92e9`) and the Phase 4 maintenance branch ran on the same disposable Android 16 emulator with two virtual CPUs, 2 GB RAM and software graphics. Both builds used the same updated benchmark, Hermes release bundles, React Native views and Expo SQLite. Measurements preceded the final layout adjustments.

Each launch runs 10, 100 and 250 synthetic matches in order. Each match starts with 150 points. The benchmark adds eight points and makes eight draft changes in one match. It then opens the match report, returns to the library, calculates all-date player totals three times and opens Player performance. Each calculation checks the point count against the library size.

All values are medians in milliseconds from three launches per build. The save columns have 24 samples each per size and the totals column has nine. Open measures mounting through restoring the active match, excluding seeding and process startup. Saves measure the controller action through SQLite acknowledgement. Screen timings include two animation frames after the requested state is reached.

| Build | Matches | Open | Point save | Draft save | Match report | Library | Calculate totals | Player performance |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Phase 3 | 10 | 729.8 | 14.4 | 9.2 | 104.2 | 110.1 | 17.6 | 81.4 |
| Phase 4 | 10 | 487.9 | 25.1 | 9.2 | 106.4 | 120.1 | 0.7 | 69.7 |
| Phase 3 | 100 | 457.1 | 14.8 | 8.1 | 68.4 | 79.3 | 147.0 | 197.5 |
| Phase 4 | 100 | 497.1 | 13.3 | 9.3 | 68.0 | 84.7 | 3.4 | 47.8 |
| Phase 3 | 250 | 916.2 | 15.0 | 8.5 | 52.9 | 79.3 | 337.6 | 528.7 |
| Phase 4 | 250 | 961.6 | 18.2 | 8.5 | 66.7 | 54.0 | 8.0 | 76.6 |

At 250 matches, reusing the counts produced during validation reduced the median time to open Player performance by 452 ms. Opening the app took 45 ms longer, opening an individual report took 14 ms longer and saving a point took 3 ms longer. The largest increase in point save time was 11 ms at 10 matches. The smallest library always includes first-use costs. With three launches, fixed ordering and variable emulator load, small differences need verification on a physical phone. These measurements exclude touch dispatch, animations and PDF generation.

## Earlier library rendering comparison · 24 December 2026

The comparison uses Phase 3 (`fdc1e15`) and Phase 4 on a separate Android 16 emulator with two virtual CPUs, 2 GB RAM and software graphics. It runs a release bundle with Hermes, the app’s React Native views and the Expo SQLite adapter. No real players or match records are involved.

Each process runs libraries of 10, 100 and 250 matches in that order. Every match starts with 150 points. Players alternate forehand winners through deuce, so all eight new points can be recorded without finishing the set. Eight draft changes then exercise the draft write path. The current benchmark alternates selecting and clearing a provisional winner. This isolates the recording cost from time spent choosing a shot.

- Opening measures mounting the app through loading the resumable match. Database seeding, process startup and installation are excluded.
- Point and draft times run from the controller action to SQLite write acknowledgement. They exclude physical touch dispatch and the saved-point animation.
- Report and library times run from the navigation action through the React state change and two animation frames. A windowed library may continue rendering offscreen rows.
- The smallest library always runs first and includes one-time initialisation. Compare the same row across versions. Emulator scheduling, host load and graphics can affect timings. These measurements do not predict latency on a physical phone.

### Results for 24 December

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
2. From `android`, run `./gradlew --init-script ../tests/performance/profile.gradle :app:createBundleReleaseJsAndAssets --rerun :app:assembleRelease` with the same SDK and Java configuration as a regular preview build.
3. Install the generated APK only on the dedicated emulator. Start the app and collect the `TNPROFILE` records from Android logcat until the completion message. Force-stop the app between runs.
4. Rebuild with `./gradlew :app:createBundleReleaseJsAndAssets --rerun :app:assembleRelease` without the init script. Check that the release bundle contains no `TNPROFILE` marker before distributing a preview.
