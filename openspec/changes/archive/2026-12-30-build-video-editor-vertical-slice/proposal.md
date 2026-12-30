# Proposal

## Why

The repository has a Vue-based editor shell and partial browser media import, but its editor store, timeline, preview, and properties panel do not yet form a working editing workflow. A persistent end-to-end slice will establish the project and media contracts needed to grow the editor without making the future tools ecosystem part of the initial build.

## What Changes

- Extend the existing Vue 3 frontend; do not replace it with React. Consolidate editor data in shared project state rather than building on the duplicate media stores.
- Add a FastAPI service for backend-managed media uploads and filesystem-backed project JSON save/load and validation. Project references use stable media asset IDs rather than browser object URLs.
- Deliver a basic editing loop: import and identify image, video, and audio media; place and move clips on a timeline with frame-aligned positions; seek and play in a browser preview; and save/reopen the project.
- Keep preview rendering in the browser. Do not add server-side video rendering/export in this change.
- Defer the remaining original feature list: text overlays and automatic subtitles/SRT, configurable shortcuts, track rename/reorder/lock/visibility controls, clip split/delete/duplicate, snapping, zoom/ruler controls, undo/redo, waveforms and repeated frame thumbnails, direct preview manipulation, crop/transform/property controls, fades and transitions, CLI support, and server-side export. AI tools and multi-project dashboard management are also future work.
- Assume a single-user local deployment with media assets and project JSON stored on the backend filesystem. Authentication, cloud storage, and multi-user access are out of scope.

## Capabilities

### New Capabilities
- `media-library`: Import and inspect media in the editor, with backend-managed assets and type-appropriate library presentation.
- `project-persistence`: Validate, save, and reopen project JSON with stable media references and filesystem persistence.
- `timeline-editing`: Place and move frame-aligned clips on tracks as the core editing workflow.
- `preview-playback`: Seek and play the current project composition in the browser.

### Modified Capabilities

None.

## Impact

- Frontend: existing media components/store, shared editor store and types, `TimelinePanel.vue`, and `PreviewPanel.vue`.
- Backend: new FastAPI application, media upload and retrieval endpoints, and project JSON endpoints backed by local filesystem storage.
- Project behavior: media references must remain valid across save/reopen; timeline positions must be frame-aligned; preview and timeline must reflect the same project state.
- No existing capability specs are present. Advanced feature requirements remain future work rather than acceptance criteria for this vertical slice.
