# Proposal

## Why

The current timeline supports basic placement, movement, and resizing, but lacks the track organization and editing controls needed for practical projects. This change adds precise, reversible editing interactions while preserving the existing frame-based model and same-track non-overlap invariant.

## What Changes

- Add track rename, reorder, lock/unlock, and visibility controls; locked tracks prevent clip edits, and empty tracks are removed automatically.
- Add selected-clip split, split-and-delete-left/right, deletion, and duplication.
- Add default-on, configurable timeline snapping and nearest-valid placement for overlapping drops.
- Add timeline-only undo/redo with a 100-edit limit.
- Add a 25–400% zoom slider, zoom-sensitive ruler intervals, and custom timeline drag ghosts for media and existing clips.

## Capabilities

### New Capabilities
- `timeline-editing`: Track management, clip commands, snapping, history, zoom/ruler behavior, and drag feedback.

### Modified Capabilities

## Impact

- Frontend: Pinia editor state/actions and helper modules, timeline UI, and focused store/component tests.
- Backend: No model change is expected; persisted tracks already carry order, lock, and visibility fields.
- OpenSpec: Introduces a durable timeline-editing capability.
