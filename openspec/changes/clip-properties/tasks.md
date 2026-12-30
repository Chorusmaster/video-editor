# Tasks

## 1. Clip property and keyframe model

- [x] 1.1 Add typed clip transform defaults and per-property clip-relative keyframe data; verify legacy clips normalize to centered position, 100% scale/opacity, and zero rotation.
- [x] 1.2 Implement pure property evaluation and keyframe validation, including base/last-key behavior, linear interpolation, shortest-path rotation, and positive finite scale; verify edge cases in focused unit tests.

## 2. Editor actions and timeline operations

- [x] 2.1 Add editor-store actions for base property edits, keyframe insertion/update, and one-history-entry commits; verify property values, dirty state, and undo/redo in store tests.
- [x] 2.2 Preserve keyframe curves when splitting and trimming clips by evaluating segment boundaries and rebasing retained keys; verify split, head-trim, and end-trim behavior with timeline-operation tests.

## 3. Properties panel

- [x] 3.1 Connect PropertiesPanel to selected clip state with center-relative X/Y, uniform scale, rotation, opacity, and audio volume controls; verify edits update the selected clip and property visibility matches media type.
- [x] 3.2 Add explicit per-property keyframe controls and a no-clip selection prompt; verify key creation/update at the playhead, base-value editing when unarmed, and empty-selection behavior in component tests.

## 4. Preview canvas and frame settings

- [x] 4.1 Render the project frame with its configured ratio, black frame area, lighter surrounding workspace, and clipped visual layers; verify preset and custom dimensions plus crop behavior in preview tests.
- [x] 4.2 Render evaluated position, scale, rotation, and opacity for visible visual clips in track order; verify static defaults, keyframed interpolation, opacity, and compositing in preview tests.
- [x] 4.3 Add topmost-layer selection and body-drag, proportional corner-scale, and rotation-handle interactions with project-pixel coordinate mapping; verify selection, transforms, deselection, pause-on-drag, and one undo step per completed gesture.

## 5. Project persistence

- [x] 5.1 Extend frontend project parsing and FastAPI clip validation for optional transform/keyframe data while retaining legacy defaults; verify valid round trips and malformed-data rejection with frontend and backend tests.
- [x] 5.2 Verify failed validation leaves previously saved project data unchanged and existing projects without transform fields remain reopenable.

## 6. Integration verification

- [x] 6.1 Run the complete frontend and backend test suites, frontend type-check/build, and strict OpenSpec validation; resolve any regressions across preview, timeline, and persistence.
