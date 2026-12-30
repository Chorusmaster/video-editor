# Design

## Context

See `proposal.md` for motivation and `specs/timeline-editing/spec.md` for behavior. The Vue timeline currently lives in one component, the Pinia editor store owns frame-based project mutations, and drag/drop uses HTML data-transfer MIME types. Track `locked` and `visible` fields are already persisted; preview compositing already respects track order and visibility.

## Goals / Non-Goals

**Goals:**
- Keep the frame-based project contract and store actions as the timeline's single mutation boundary.
- Keep editor store code focused by extracting pure timeline operations and history into imported helper modules.
- Make every timeline mutation preserve non-overlap and project media-reference invariants.
- Keep drag/drop browser-native while rendering prospective placement feedback inside the timeline.

**Non-Goals:**
- Add backend model or API changes.
- Add manual empty-track deletion, timeline-wide undo for playback/view state, or new shortcut configuration.
- Replace HTML drag/drop with a pointer-only drag system.

## Decisions

### Delegate timeline behavior from the Pinia store

Keep `editor.ts` as the public action/state facade. Extract reusable frame/clip/track calculations and mutations into a pure `timeline-operations` helper, and bounded undo/redo snapshot handling into a separate `timeline-history` helper under `frontend/src/shared/stores/editor/`. The store coordinates validation, history capture, selection rebinding, and project timestamps.

**Alternatives considered:** Concentrating new logic in the store would make unrelated state, persistence, and many editing commands harder to maintain. Moving all store state into multiple stores would fragment the project mutation boundary and complicate undo.

### Snapshot project state for timeline history

For each successful timeline mutation, store a serializable pre-edit project snapshot; clear redo on a new edit and retain at most 100 prior states. Undo/redo restore project snapshots and rebind a surviving selected clip or track by ID. Playhead, selection-only, and zoom-only changes do not create history entries. Timeline mutations continue to update duration, timestamps, and media references.

**Alternatives considered:** Command-specific inverse operations use less memory but require bespoke reversal logic for every track and clip action, making compound actions and source-offset edits error-prone.

### Centralize frame placement and snapping

Use helper functions to compute clip duration, snap candidate edges against timeline anchors on every track within the 8px threshold converted to project frames, and locate the closest available start frame when the preferred region overlaps. Keep overlap checks limited to the destination track. Pointer seeking uses the same all-track clip boundaries. Use the same placement rules for the drag ghost and committed drop so the preview matches the result. Create a compatible track for drops on blank timeline space.

**Alternatives considered:** Keeping snap math in Vue event handlers risks diverging ghost positions from store validation. Storing snap state in the project would persist a UI preference that is not part of project content.

### Keep drag source details in a shared transient descriptor

Use a small timeline drag-state helper shared by MediaLibrary and TimelinePanel so the timeline can render a ghost even when browsers restrict reading data-transfer payloads during `dragover`. Continue writing MIME data for the eventual drop, set a transparent native drag image for media and clip movement, and clear it on drop, drag end, or drag cancellation. Track reordering also uses a transparent native image and its own drop-target feedback.

**Alternatives considered:** Reading drag payloads only from `dataTransfer` during `dragover` is browser-dependent. A custom pointer drag implementation would replace more of the existing interaction than required.

### Keep track and clip controls in the timeline UI

Expose rename/reorder/lock/visibility actions with track controls and clip commands for the selected clip. Use Lucide icons with accessible names and tooltips for toolbar and track action buttons; rename by double-clicking the track name and reorder by dragging its grip before or after another track. Keep the 25–400% zoom slider, add bounded 25-point zoom buttons beside it, and derive ruler intervals from the current pixels-per-second scale. Show locked and hidden track states with translucent lane overlays. Disable clip controls where the selected track is locked.

**Alternatives considered:** A separate track-management panel would add navigation and state without improving these local timeline operations.

### Preserve timeline navigation and drag geometry

Keep the ruler sticky at the top of the shared scroll viewport and track controls sticky at the left, while their associated rows continue to scroll vertically. Clicking the ruler gutter seeks to the horizontal scroll offset translated to project frames. Record the clip's pointer-relative frame offset in the transient drag descriptor and use it in both ghost placement and drop commit.

**Alternatives considered:** Separate nested scroll regions would need explicit horizontal synchronization between ruler and lanes. Treating the pointer as the clip's left edge would cause the clip to jump under the cursor when dragged from elsewhere inside it.

### Constrain resize previews to valid clip boundaries

Compute resize limits from the previous and next clips on the same track, the timeline start, and the clip's available source range. Image clips use no source-time limit and keep a zero source offset. Clamp the live preview to those limits so the final committed resize matches the visible edge; clamp clip placement before timeline start to frame zero.

**Alternatives considered:** Letting the preview follow the pointer and rejecting invalid ranges on release creates a visual tail that disappears without applying the requested edit.

## Risks / Trade-offs

- **Project snapshots consume memory** -> Cap undo and redo history at 100 project snapshots and clear redo after a new edit.
- **Ghost placement and committed placement could diverge** -> Reuse shared pure placement helpers for both and cover the behavior with store/component tests.
- **Native drag payload availability varies during hover** -> Keep a transient reactive drag descriptor in addition to the required MIME payload.
- **Restoring project snapshots invalidates selected-element references** -> Rebind selection by stable entity ID after undo/redo and clear it if the entity no longer exists.
- **Nearest valid placement can be ambiguous when gaps are equally close** -> Use a deterministic earlier-position tie-break while preserving frame alignment and the no-overlap invariant.

## Migration Plan

No persisted schema migration is required. Existing projects keep their track and clip shape. Add new edits as frontend-only operations; undo/redo history is in-memory and begins empty when a project is created or opened.
