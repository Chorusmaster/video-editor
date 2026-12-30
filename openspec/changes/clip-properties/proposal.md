# Proposal

## Why

The preview and properties panel do not yet let editors manipulate or animate clip transforms, and the project frame is fixed to a single ratio. A canvas-based editing surface with persistent clip animation and explicit frame controls will make composition adjustable while keeping edits frame-accurate and previewable.

## What Changes

- Make the preview a project-frame canvas with a black frame, lighter surrounding workspace, and visual content cropped at the frame boundary.
- Add project aspect-ratio presets (16:9, 9:16, 1:1, 4:3) and custom pixel dimensions.
- Allow selection and direct manipulation of the topmost active visible clip: drag to move, proportional corner handles to scale uniformly, and a rotation handle to rotate.
- Connect the PropertiesPanel to selected clip position, uniform scale, rotation, opacity, and audio volume; show a prompt when no clip is selected.
- Add explicit per-property keyframe controls for position, uniform scale, rotation, and opacity, with linear interpolation and clip-relative frame timing.
- Preserve animation continuity when clips are moved, split, or trimmed; pause playback when canvas manipulation begins.
- Persist and validate clip animation data in project JSON.

## Capabilities

### New Capabilities
- `clip-properties`: Edit selected clip properties on the canvas and in the properties panel, including clip-relative keyframed transforms and opacity.

### Modified Capabilities
- `preview-playback`: Render transformed and opacity-adjusted visual clips on a cropped project-ratio canvas and support direct selection/manipulation while paused.
- `project-persistence`: Validate and preserve clip animation data when saving and reopening projects.
- `timeline-editing`: Preserve keyframe animation when clips are split or trimmed.

## Impact

- Frontend: `PreviewPanel.vue`, `PropertiesPanel.vue`, editor store/types, preview transform evaluation, and interaction/component tests.
- Backend: project clip validation and JSON persistence models for animation data.
- Project settings: add frame-ratio selection and custom dimensions using the existing project width/height fields.
- No new runtime dependency is anticipated.
