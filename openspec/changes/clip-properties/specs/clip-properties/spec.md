# Spec Delta

## Purpose

Lets editors select clips on the preview canvas and adjust their animated visual and audio properties through direct manipulation and property controls.

## ADDED Requirements

### Requirement: Edit properties of a selected clip
The system SHALL display and allow editing of the selected clip's position, uniform scale, rotation, opacity, and audio volume where applicable.

#### Scenario: Edit visual clip properties
- **WHEN** an image or video clip is selected
- **THEN** the properties panel displays its center-relative project-pixel position, uniform scale percentage, rotation in degrees, and opacity percentage

#### Scenario: Edit audio volume
- **WHEN** an audio clip is selected
- **THEN** the properties panel displays and allows editing of that clip's volume

#### Scenario: Update a clip property
- **WHEN** a user changes a selected clip property in the properties panel
- **THEN** the selected clip and preview reflect the updated property

### Requirement: Show an empty selection state
The system SHALL show selection guidance in the properties panel when no clip is selected.

#### Scenario: No clip is selected
- **WHEN** the selection is empty or is not a clip
- **THEN** the properties panel prompts the user to select a timeline or preview clip and does not show editable clip properties

### Requirement: Keyframe clip properties
The system SHALL support explicit per-property keyframes for position, uniform scale, rotation, and opacity on clip-relative project frames.

#### Scenario: Enable keyframing for a property
- **WHEN** a user enables keyframing for a selected clip property at the playhead
- **THEN** a keyframe is created or updated at the corresponding clip-relative frame

#### Scenario: Edit a keyframed property
- **WHEN** keyframing is enabled for a property and the user edits it at the playhead
- **THEN** the property keyframe at that clip-relative frame is created or updated

#### Scenario: Edit a non-keyframed property
- **WHEN** keyframing is disabled for a property and the user edits it
- **THEN** the property's base value is updated for the clip

#### Scenario: Interpolate between keyframes
- **WHEN** the playhead is between two keyframes for a property
- **THEN** the property value is interpolated linearly between those keyframes, with rotation following the shortest angular path

#### Scenario: Evaluate outside the keyed range
- **WHEN** the playhead is before the first keyframe or after the last keyframe
- **THEN** the property uses its base value before the first keyframe and holds its last keyframe value after the final keyframe

#### Scenario: Move a clip with keyframes
- **WHEN** a user moves a clip to another timeline position
- **THEN** its clip-relative keyframes move with that clip

### Requirement: Manipulate a selected clip on the preview canvas
The system SHALL support direct movement, proportional scaling, and rotation of the topmost active visible visual clip through canvas controls.

#### Scenario: Select an overlapping clip
- **WHEN** a user clicks a visible clip in the preview while multiple visual clips are active
- **THEN** the topmost active visible clip is selected

#### Scenario: Move a clip on the canvas
- **WHEN** a user drags the selected clip body
- **THEN** the clip position changes in project-pixel coordinates relative to the frame center

#### Scenario: Scale a clip on the canvas
- **WHEN** a user drags a corner handle on the selected clip
- **THEN** the clip scales uniformly and preserves its aspect ratio

#### Scenario: Rotate a clip on the canvas
- **WHEN** a user drags the selected clip's rotation handle
- **THEN** the clip rotation changes and the preview updates

#### Scenario: Begin canvas manipulation during playback
- **WHEN** a user begins manipulating a clip while the project is playing
- **THEN** playback pauses before the manipulation is applied

#### Scenario: Deselect from the canvas
- **WHEN** a user clicks outside the selected visual clip on the preview canvas
- **THEN** the clip selection is cleared
