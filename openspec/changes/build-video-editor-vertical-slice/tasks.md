# Tasks

## 1. Service and shared project contract

- [x] 1.1 Add a FastAPI service skeleton with configurable local data directory, local-origin access policy, pytest setup, and Vitest/Vue Test Utils setup; verify the service health test and frontend test command run.
- [x] 1.2 Define matching backend and frontend project/media contracts, including stable asset IDs and frame-aligned clip positions; verify valid round-trips and invalid payloads with focused schema tests.

## 2. Persistent media library

- [x] 2.1 Implement filesystem-backed media upload, metadata listing, and byte-range content retrieval with generated asset IDs; verify supported/invalid uploads, persistence, and range responses using pytest and temporary data directories.
- [x] 2.2 Connect the Vue media library to the asset API and implement type detection, image/video thumbnails, audio-without-thumbnail display, and console diagnostics for import errors; verify store and panel behavior with Vitest/Vue Test Utils.
- [x] 2.3 Implement keyboard removal for unused assets and prevent removal of assets referenced by the active project; verify Delete/Backspace behavior and in-use protection with focused frontend tests.

## 3. Project persistence

- [x] 3.1 Implement filesystem-backed project save, list, and open operations with schema/media-reference validation and atomic replacement; verify round-trips, unavailable asset errors, and failed-save preservation with pytest.
- [x] 3.2 Prevent backend deletion of assets referenced by saved projects and expose clear conflict errors; verify referenced-asset protection and successful unused-asset deletion with pytest.
- [x] 3.3 Add a minimal project chooser and connect frontend save/open to the project API without losing current state on failure; verify project discovery after reload and save/open states with Vitest/Vue Test Utils.
- [x] 3.4 Document backend startup, the configurable data directory, and project/media persistence behavior; verify the documented startup and test commands work.

## 4. Timeline editing

- [x] 4.1 Consolidate project/editor state and implement first-track creation plus clip placement/movement/resizing rules using frame positions; assign still images an initial five-second duration, reject same-track overlap without changing the prior position, and verify these behaviors with Pinia unit tests.
- [x] 4.2 Replace the static timeline with track/clip rendering and placement/movement/resizing interactions tied to shared project state; verify first video/image/audio placement, image default duration, playhead positioning, and frame-aligned edits with component tests.

## 5. Browser preview and integrated workflow

- [x] 5.1 Implement browser preview scheduling for visible clips in track order and synchronized audio/video positions; verify playhead-to-source-time mapping, seeking, and end-of-project behavior with focused controller tests.
- [x] 5.2 Wire preview controls and rendered media to shared editor state; verify paused seeking and playback visibly stay synchronized with the timeline using component tests.
- [x] 5.3 Run an integrated browser smoke check for import, placement, playback/seeking, save, reload, and reopen; then verify `npm run build` and the complete backend pytest suite pass.

## 6. Non-visual outcome feedback

- [x] 6.1 Remove editor error and success message visualizations, log corresponding outcomes to the browser console, retain loading indicators and discard confirmations, and verify UI behavior and unchanged validation with focused frontend tests.
- [x] 6.2 Run the complete frontend test suite and production build/type-check, then validate the OpenSpec change strictly.
