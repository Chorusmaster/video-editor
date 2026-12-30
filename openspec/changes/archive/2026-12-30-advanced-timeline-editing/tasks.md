# Tasks

## 1. Timeline operation helpers

- [x] 1.1 Add pure track/clip operations for split variants, duplicate placement, cleanup, media-reference reconciliation, and non-overlapping placement; verify with focused helper tests.
- [x] 1.2 Add reusable snap-anchor and nearest-valid-frame calculations; verify frame alignment, the 8px threshold, disabled snapping, collisions, and deterministic ties with focused tests.

## 2. Editor store and history

- [x] 2.1 Add a bounded timeline-history helper and integrate snapshots with successful timeline mutations in `editor.ts`; verify undo/redo, redo clearing, the 100-edit cap, and exclusion of playhead/selection/zoom in Pinia tests.
- [x] 2.2 Expose track management and clip editing actions from the store, enforce locked-track behavior, and rebind selection after history restoration; verify project/media invariants and action edge cases in editor timeline tests.

## 3. Timeline controls and adaptive ruler

- [x] 3.1 Add rename, reorder, lock, and visibility controls plus selected-clip split/delete/duplicate actions; verify control availability and project updates in component tests.
- [x] 3.2 Replace zoom buttons with the 25–400% slider and derive ruler intervals from the current scale; verify zoom bounds, adaptive tick spacing, and seek precision in component tests.

## 4. Drag placement and custom ghost

- [x] 4.1 Add shared transient drag descriptors and timeline ghosts for media and existing clips, including blank-space track creation and nearest valid preview placement; suppress the native preview and verify ghost lifecycle and placement using component tests.
- [x] 4.2 Connect ghost predictions to committed store placement and clear descriptors on drop, drag end, and cancellation; verify prediction/commit agreement and unchanged project state for canceled drags.

## 5. Integration verification

- [x] 5.1 Run the complete frontend test suite and production build/type-check, and validate the OpenSpec change strictly.

## 6. Timeline control refinements

- [x] 6.1 Use Lucide icon buttons for tools and track actions, reorder tracks with drag-and-drop, and open rename inline on double-click; verify the icon controls, reorder behavior, and rename interaction with timeline component tests.
- [x] 6.2 Suppress the browser's default drag image for clip movement and track reordering; verify both use a transparent drag image and clean it up after drag completion.

## 7. Timeline snapping and scroll refinement

- [x] 7.1 Snap clip placement, resize boundaries, and pointer seeking to clip boundaries across all tracks while retaining destination-track-only overlap checks; verify with focused helper and component tests.
- [x] 7.2 Keep track controls horizontally fixed and the ruler vertically fixed during timeline scrolling, and seek to the visible timeline start from the ruler gutter; verify scroll layout and seek behavior.
- [x] 7.3 Preserve the cursor-relative frame position for clip drag ghosts and committed drops; verify both use the same grab offset.

## 8. Clip resizing and timeline-start boundaries

- [x] 8.1 Allow image clips to extend on either edge while constraining resize previews to source, timeline, and same-track clip boundaries; verify image extension and blocked-edge behavior.
- [x] 8.2 Clamp clip placement before timeline start to frame zero in both ghost preview and committed placement; verify dragging before 00:00.

## 9. Track-state and zoom controls

- [x] 9.1 Add translucent locked/hidden lane overlays and verify each track state visually in component tests.
- [x] 9.2 Add bounded zoom-in/zoom-out buttons beside the slider and verify button increments, limits, and slider synchronization.
