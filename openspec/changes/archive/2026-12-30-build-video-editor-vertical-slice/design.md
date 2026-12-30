# Design

## Context

See `proposal.md` for motivation and scope. The existing app is a Vue 3/Vite frontend with Pinia installed, an empty editor store, partial media import based on temporary object URLs, and static timeline and preview panels. There is no backend, persistence layer, or test suite in the repository.

The capability contracts are in `specs/media-library/spec.md`, `specs/project-persistence/spec.md`, `specs/timeline-editing/spec.md`, and `specs/preview-playback/spec.md`.

## Goals / Non-Goals

**Goals:**
- Preserve the Vue frontend and establish one shared project state for editor panels.
- Persist project JSON and uploaded media on a local backend filesystem, connected by stable asset identifiers.
- Keep preview, seeking, and timeline interaction responsive in the browser.
- Define clear error behavior for invalid media, project data, and persistence failures.

**Non-Goals:**
- Server-side video rendering/export, authentication, cloud or multi-user storage.
- Advanced editing operations, transitions, subtitles, CLI workflows, or extensible tool/plugin loading.

## Decisions

### Keep a single frontend project model

Use the existing Vue application and Pinia for shared project/editor state. Consolidate media and project state behind the editor's shared store so the media library, timeline, and preview do not maintain divergent copies. Store clip boundaries as integer frame positions and use the project's frame rate to convert to media time at the playback boundary; this avoids cumulative floating-point drift during timeline edits. New still-image clips begin at five seconds, rounded to the project frame rate, and can then be resized at the timeline edge.

**Alternatives considered:** Replacing Vue with React conflicts with the existing implementation and adds migration work without advancing the first editing loop. Keeping separate media/editor stores risks inconsistent project and asset references.

### Use a filesystem-backed FastAPI service

Add a FastAPI service with separate asset and project operations. Upload assets as multipart files; assign server-generated opaque IDs; keep original names as metadata rather than filesystem paths. Save project JSON under a project ID and refer to media by asset ID. A project's media-reference list contains exactly the assets referenced by its clips, allowing unused assets to be removed without leaving dangling project references. Provide a minimal saved-project listing so a user can reopen projects after reloading the editor; this is not a multi-project dashboard. Keep data outside the source tree under a configurable backend data directory. Write uploads and project updates to temporary files and atomically replace final files after validation succeeds.

Expose asset metadata and content through API endpoints. The content endpoint must support HTTP byte-range requests so browser video seeking does not require loading an entire source file. On project save/open, validate the document and verify referenced assets exist. Reject removal of an asset referenced by a saved project as well as by the current editing session.

**Alternatives considered:** A database or object store would add operational complexity and is not required by the agreed single-user local target. Browser object URLs are temporary and cannot serve as durable project references or backend-managed media.

### Keep preview timing in the browser

The Vue editor store owns the playhead and playback state. A preview controller maps project frames to source media positions, schedules active audio/video elements, and updates the visual preview in track order. Seeking while paused updates the displayed frame without starting playback. The browser, not FastAPI, performs interactive composition.

**Alternatives considered:** Sending playback timing through the backend would add latency and couple UI responsiveness to the service. Server rendering is explicitly outside this change. Browser decoder/codec support remains the compatibility boundary for source media.

### Keep operational errors non-visual in the editor

Validate media before finalizing an upload, and validate all project references before replacing a saved project. Keep actionable errors in backend responses and editor store state for unsupported/corrupt media, invalid project JSON, unavailable assets, and filesystem failures. Log error and success outcomes to the browser console instead of rendering outcome messages in the editor. Keep loading indicators and the native confirmation that protects unsaved work; failed operations must not discard the previous project state.

Use generated IDs and controlled storage paths rather than user-provided filenames for filesystem locations. Keep the local service bound to the intended local deployment and restrict cross-origin access to the editor origin.

### Test the service and editor state at their boundaries

Use pytest with temporary data directories to verify FastAPI validation, filesystem persistence, and media range responses. Use Vitest and Vue Test Utils for Pinia editing actions and panel interactions, including frame alignment, overlap rejection, and playback/seek state. The frontend type-check/build and the backend test suite are required integration gates; full browser automation is not required for this slice.

**Alternatives considered:** Manual-only verification would make frame alignment, failed writes, and state synchronization prone to regressions. A full end-to-end browser test stack is unnecessary for the first milestone.

## Risks / Trade-offs

- **Filesystem data has no built-in cloud backup or cross-device access** → Document the data directory and keep storage access behind service boundaries for future migration.
- **Large uploads or interrupted writes can consume space or leave partial data** → Stage files before finalization, clean up failed temporary writes, and report upload failures.
- **Browser codec support varies by platform** → Validate media metadata on import and retain diagnostics in the browser console; do not promise transcoding in this slice.
- **Project/media references can become inconsistent if assets are removed** → Check references at the backend before deletion and validate them again when opening projects.
- **Frame-based positions meet project-frame precision but not variable-frame-rate source timing exactly** → Keep project timing authoritative and defer source transcoding or variable-frame-rate normalization.

## Migration Plan

There is no existing backend or persisted project format to migrate. Add the service and data directory as a new local subsystem; preserve existing frontend entry points while replacing temporary media URLs with returned asset IDs and content URLs. Existing in-memory media imported before the service is available is not migrated.

Rollback consists of stopping the new service and reverting the frontend integration; filesystem data is left untouched for manual recovery.
