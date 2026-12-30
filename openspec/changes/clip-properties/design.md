# Design

## Context

See `proposal.md` for motivation and `specs/` for behavior contracts. The preview currently composites active visible clips as full-frame layers and uses project width/height for its aspect ratio. The properties panel is not connected to clip selection or editor state. Clip JSON has no transform/keyframe fields, and both the frontend parser and FastAPI models validate project documents strictly. Timeline mutations and undo history are coordinated by the editor store.

## Goals / Non-Goals

**Goals:**
- Keep project-space coordinates independent from the preview's rendered pixel size.
- Keep clip transforms, their animation, preview evaluation, and project persistence consistent.
- Make direct manipulation and property editing one undoable project edit per gesture or committed property change.
- Preserve existing projects by assigning defaults to clips that do not yet contain transform data.

**Non-Goals:**
- Keyframe audio volume, add easing/Bezier curves, or add keyframe lanes to the timeline.
- Add non-uniform scale, flip/mirror controls, or animated project frame dimensions.
- Add server-side rendering or persist transient UI state such as active-property keyframing modes.

## Decisions

### Store base transform values and per-property keyframes on each clip

Add an optional visual transform object to clip data with `positionX`, `positionY`, `scale`, `rotation`, and `opacity`. Defaults are center-relative project pixels `(0, 0)`, `100%` scale, `0` degrees, and `100%` opacity. Scale must be finite and greater than zero, with no fixed upper limit; opacity is constrained to 0–100%. Audio volume remains the existing non-keyframed clip value.

Keep independent keyframe arrays for `positionX`, `positionY`, `scale`, `rotation`, and `opacity`. Each key contains an integer frame offset from the current visible clip start and a finite value. Arrays are unique and ordered by frame; their offsets must be within the visible clip duration. A clip with no transform data is interpreted with the defaults, preserving compatibility with existing project JSON.

**Alternatives considered:** Putting transforms on media assets would make separate timeline instances unexpectedly share edits. A single combined keyframe object would require all properties to be keyed together, conflicting with the per-property controls.

### Evaluate property values at the playhead

Map the project playhead to a clip-relative frame by subtracting `clip.startFrame`. Before a property's first key, use its base value; interpolate linearly between keys; hold the last key after the final key. Interpolate rotation along the shortest angular path. The preview and property controls consume the same pure evaluator so displayed values match rendered values.

An explicit per-property keyframe control arms editing for that property. Enabling it creates or updates a key at the current clip-relative frame using the currently evaluated value; subsequent changes update that frame's key. When unarmed, a property edit updates its base value. Arming state is transient UI state and is cleared when the selected clip changes.

**Alternatives considered:** Automatically keying every edit is error-prone for users who expect to set a clip-wide base value. Persisting keyframe-arm state in the project adds UI state that does not affect rendered output.

### Map direct manipulation through project-frame geometry

Render the project frame as a centered rectangle sized to fit the available preview while preserving its project width/height ratio. Give the frame a black background and the surrounding preview workspace a slightly lighter neutral color. Keep visual layer elements clipped by the frame container.

Represent transform position as project-pixel offsets from frame center. Convert pointer deltas and selected bounds between CSS pixels and project pixels using the frame's current fit scale, not the panel dimensions. Render each layer from a centered, frame-sized wrapper with uniform scale, rotation, and opacity. Use the transformed media bounds for the selection outline, proportional corner handles, and rotation handle.

Hit testing follows existing track compositing order: the topmost active visible visual clip under the pointer is selected. Clicking outside the selected visual content clears selection. If manipulation begins during playback, pause first and then edit the frame under the playhead.

**Alternatives considered:** Storing preview-pixel coordinates would make projects change composition with panel size or display density. Allowing independent X/Y scale would contradict the selected aspect-preserving behavior and require additional properties.

### Keep frame dimensions in the existing project contract

Use the existing integer `Project.width` and `Project.height` fields. Preset dimensions are 1920×1080, 1080×1920, 1080×1080, and 1440×1080 for 16:9, 9:16, 1:1, and 4:3 respectively; Custom accepts positive integer dimensions. Place this control near the Preview header so it is available regardless of clip selection. The PropertiesPanel shows a clip-selection prompt when no clip is selected.

**Alternatives considered:** A separate ratio field duplicates information already represented by width and height. Placing project settings only in the clip-properties panel would hide them whenever a clip is selected.

### Keep property preview reactive and commit history at interaction boundaries

During a canvas drag, maintain a transient evaluated transform preview and update it as the pointer moves. Commit one editor-store mutation and one undo-history entry on pointer release; canceling the gesture discards the transient preview. Numeric property edits and keyframe insertion/update commit through store actions and update project dirty state.

For split/trim operations, evaluate each property's curve at each new segment start. Rebase retained keys into the segment's clip-relative frame range, discard keys outside that range, and use the evaluated segment-start value as the segment base value. This retains each visible portion of the prior animation without requiring shared curve references.

**Alternatives considered:** Recording every pointer event separately would flood undo history. Reusing the original keyframe offsets after trimming would shift the animation relative to the visible clip.

### Extend strict persistence validation compatibly

Add optional typed transform and keyframe fields to the frontend project parser and FastAPI clip model. Validate finite values, opacity bounds, positive scale, ordered unique integer keyframe offsets, and offset range against clip duration. Continue forbidding unknown JSON fields. Older documents without transform fields load with defaults; newly saved documents include normalized transform data. Backend validation continues to occur before replacing a saved project.

**Alternatives considered:** Relaxing strict validation would hide misspelled or malformed project fields. Requiring transforms on old projects would force a migration before they could reopen.

## Risks / Trade-offs

- **Canvas and properties can disagree due to separate evaluation logic** → Use one pure evaluator for rendered layers and displayed property values.
- **Pointer geometry changes with panel resizing or letterboxing** → Convert using the live project-frame rectangle and its fit scale.
- **Animation data can be malformed or incompatible with older documents** → Keep new clip fields optional, normalize missing values, and validate provided fields at both API boundaries.
- **Splitting and trimming can alter animation values at segment boundaries** → Bake each segment's evaluated start value and rebase surviving keys before recording the timeline edit.
- **Rotation interpolation has multiple plausible paths** → Use shortest-path angular interpolation consistently in preview and properties.

## Migration Plan

No filesystem migration is needed. Extend the existing JSON contract additively with optional clip fields and defaults. Existing projects remain readable; saving them writes normalized clip transform values. If a save fails validation, the backend retains the previously saved project and the frontend logs the error without displaying an error message.
