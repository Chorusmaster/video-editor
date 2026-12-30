# Timeline Editing Specification

## Purpose

Defines reliable track organization and reversible, frame-accurate timeline editing behavior for assembling and refining video projects.

## Requirements

### Requirement: Manage tracks
The system SHALL allow users to rename and reorder tracks and SHALL remove a track automatically when its last clip is removed.

#### Scenario: Rename a track
- **WHEN** a user renames a track
- **THEN** the track displays and persists the new name

#### Scenario: Open track rename inline
- **WHEN** a user double-clicks a track name
- **THEN** an inline name input opens for editing

#### Scenario: Reorder tracks
- **WHEN** a user drags a track and drops it before or after another track
- **THEN** the track appears in that order and preview compositing follows the resulting track order

#### Scenario: Identify icon-only track controls
- **WHEN** a user views the track controls
- **THEN** each icon-only control has an accessible name describing its action

#### Scenario: Remove an emptied track
- **WHEN** an edit removes the last clip from a track
- **THEN** the empty track is removed from the project

### Requirement: Lock track clip contents
The system SHALL prevent clip edits on locked tracks while leaving track-level controls available.

#### Scenario: Attempt to edit a locked track
- **WHEN** a user attempts to add, move, resize, split, duplicate, or delete a clip on a locked track
- **THEN** the clip and project remain unchanged

#### Scenario: Visualize a locked track
- **WHEN** a track is locked
- **THEN** its timeline lane is covered by a semi-transparent locked-state overlay

#### Scenario: Change a locked track's settings
- **WHEN** a user renames, reorders, or changes visibility of a locked track
- **THEN** the track-level change is applied

### Requirement: Toggle track visibility
The system SHALL exclude clips on hidden tracks from preview rendering and SHALL retain their timeline data.

#### Scenario: Hide a track
- **WHEN** a user hides a track
- **THEN** its clips are not rendered in the preview and remain available on the timeline

#### Scenario: Visualize a hidden track
- **WHEN** a track is hidden
- **THEN** its timeline lane is covered by a semi-transparent hidden-state overlay

### Requirement: Add tracks by dropping clips or media
The system SHALL create a compatible track when a user drops media or an existing clip onto blank timeline space.

#### Scenario: Drop media onto blank timeline space
- **WHEN** a user drops media onto blank timeline space
- **THEN** the system creates a compatible track and places the media clip at the prospective timeline position

#### Scenario: Drop an existing clip onto blank timeline space
- **WHEN** a user drops an existing clip onto blank timeline space
- **THEN** the system creates a compatible track and moves the clip to that track

### Requirement: Split a selected clip at the playhead
The system SHALL split only the selected clip when the playhead is strictly inside its timeline boundaries.

#### Scenario: Split inside a selected clip
- **WHEN** a user splits a selected clip with the playhead strictly between its start and end frames
- **THEN** the clip becomes two adjacent clips whose source offsets and durations preserve the original media segment

#### Scenario: Split at or outside a clip boundary
- **WHEN** the playhead is at or outside the selected clip's boundaries
- **THEN** the clip is not changed

### Requirement: Split and delete one side of a selected clip
The system SHALL keep the playhead-separated side of a selected clip and remove the other side when a split-and-delete command is used inside that clip.

#### Scenario: Split and delete left
- **WHEN** a user splits and deletes left on a selected clip with the playhead strictly inside it
- **THEN** only the right segment remains and its source offset advances to the split point

#### Scenario: Split and delete right
- **WHEN** a user splits and deletes right on a selected clip with the playhead strictly inside it
- **THEN** only the left segment remains with its original source offset

### Requirement: Delete a selected clip
The system SHALL remove the selected clip from its track and maintain project media references for assets still used by other clips.

#### Scenario: Delete a selected clip
- **WHEN** a user deletes a selected clip
- **THEN** the clip is removed, an emptied track is removed, and the media reference is removed only if no remaining clip uses that asset

### Requirement: Duplicate a selected clip
The system SHALL duplicate a selected clip on the same track at the first available timeline position at or after the source clip.

#### Scenario: Duplicate immediately after the source
- **WHEN** the region immediately after a selected clip is available for its full duration
- **THEN** the duplicate is placed directly after the source clip

#### Scenario: Find an available duplicate position
- **WHEN** the immediate region after a selected clip is occupied
- **THEN** the duplicate is placed in the next available gap on that track

### Requirement: Snap clip placement and avoid overlaps
The system SHALL keep clip boundaries frame-aligned and prevent same-track overlap, snap clip edges to clip edges, the playhead, and timeline start within eight screen pixels, and place overlapping drops at the nearest valid non-overlapping frame position on the destination track.

#### Scenario: Keep clip boundaries frame-aligned
- **WHEN** a user places, sizes, or moves a clip between frame boundaries
- **THEN** the resulting start and end positions align to project frames

#### Scenario: Snap a clip edge to a timeline anchor
- **WHEN** snapping is enabled and a clip edge is within eight screen pixels of an anchor
- **THEN** the clip edge aligns to that anchor on a project frame

#### Scenario: Disable snapping
- **WHEN** a user disables snapping
- **THEN** placement does not adjust to nearby anchors

#### Scenario: Drop over an occupied region
- **WHEN** a user drops a clip where it overlaps another clip on the same track
- **THEN** the clip moves to the nearest valid non-overlapping position on that track

#### Scenario: Place a clip before timeline start
- **WHEN** a user drags a clip so its desired start would be before the timeline
- **THEN** the clip is placed at frame zero and does not continue past the timeline start

#### Scenario: Snap placement to clips on any track
- **WHEN** snapping is enabled and a clip edge is within eight screen pixels of a clip edge on any track
- **THEN** the placed clip edge aligns to that project frame while overlap checks remain limited to the destination track

#### Scenario: Snap pointer seeking across tracks
- **WHEN** a user clicks the ruler or a timeline lane within eight screen pixels of a clip boundary on any track
- **THEN** the playhead moves to that boundary

### Requirement: Resize clips within valid timeline bounds
The system SHALL allow image clips to extend in either direction without source-duration limits, while limiting resize previews and commits to timeline start, available source content, and neighboring clips.

#### Scenario: Extend an image clip
- **WHEN** a user resizes an image clip earlier or later on its track
- **THEN** the clip extends in that direction until the timeline start or a neighboring clip prevents further extension

#### Scenario: Reach a resize boundary
- **WHEN** a user drags a clip edge past a source or neighboring-clip boundary
- **THEN** the preview stops at the last valid frame and the committed clip matches that preview

### Requirement: Undo and redo timeline edits
The system SHALL support undo and redo for timeline edits and retain up to the latest 100 edits without including playhead, selection, or zoom changes.

#### Scenario: Undo and redo an edit
- **WHEN** a user undoes a timeline edit and then redoes it
- **THEN** the project returns to the states immediately before and after that edit

#### Scenario: Limit edit history
- **WHEN** more than 100 timeline edits are made
- **THEN** undo remains available for the latest 100 edits

#### Scenario: Change non-editing view state
- **WHEN** the user changes only the playhead, selection, or zoom
- **THEN** no timeline edit is added to history

### Requirement: Adjust timeline zoom and ruler intervals
The system SHALL provide a zoom control from 25% through 400% and adapt timeline ruler intervals to the current zoom.

#### Scenario: Adjust zoom with the slider
- **WHEN** a user changes the zoom slider
- **THEN** the timeline scale changes within the 25–400% range

#### Scenario: Adjust zoom with buttons
- **WHEN** a user activates the zoom-in or zoom-out button
- **THEN** the timeline zoom changes by 25 percentage points without exceeding the slider limits

#### Scenario: Read ruler markings at different zoom levels
- **WHEN** the timeline zoom changes
- **THEN** ruler intervals adjust to remain legible at that scale

### Requirement: Show a custom timeline drag ghost
The system SHALL show a timeline-rendered ghost at the prospective snapped, non-overlapping clip position while media or clips are dragged over the timeline.

#### Scenario: Preview media placement
- **WHEN** media is dragged over an existing track or blank timeline space
- **THEN** a custom ghost shows the prospective clip position and duration

#### Scenario: Preview moving a clip
- **WHEN** an existing clip is dragged over a destination track or blank timeline space
- **THEN** a custom ghost shows the prospective position without using the browser's default drag preview

#### Scenario: End a drag without dropping
- **WHEN** a drag leaves the timeline or ends without a successful drop
- **THEN** the custom ghost is removed and project data remains unchanged

#### Scenario: Preserve the clip grab position
- **WHEN** a user moves a clip by dragging from a point inside it
- **THEN** the custom ghost and dropped clip retain that cursor-relative point at the pointer

### Requirement: Keep timeline navigation aligned while scrolling
The system SHALL keep the track controls fixed horizontally and the ruler fixed vertically while timeline content scrolls, with ruler markings moving horizontally with the timeline.

#### Scenario: Scroll timeline content
- **WHEN** a user scrolls horizontally or vertically in the timeline viewport
- **THEN** track controls remain horizontally fixed, the ruler remains vertically fixed, and ruler markings move with timeline content horizontally

#### Scenario: Seek from the ruler gutter
- **WHEN** a user clicks the ruler gutter before the timeline content
- **THEN** the playhead moves to the beginning of the currently visible timeline region

### Requirement: Create a track when placing the first clip
The system SHALL create a compatible track when a user places the first media clip into a project that has no tracks.

#### Scenario: Place the first video clip
- **WHEN** a user places video media into an empty project
- **THEN** the project gains a video track containing that clip

#### Scenario: Place the first image clip
- **WHEN** a user places image media into an empty project
- **THEN** the project gains a video track containing that clip

#### Scenario: Place the first audio clip
- **WHEN** a user places audio media into an empty project
- **THEN** the project gains an audio track containing that clip

### Requirement: Place and move clips on a timeline
The system SHALL allow users to place media as clips on compatible tracks and move those clips to different timeline positions.

#### Scenario: Place media at the playhead
- **WHEN** a user adds media to a track while the playhead is at a timeline position
- **THEN** the new clip begins at that position

#### Scenario: Place a still image
- **WHEN** a user places an image on the timeline
- **THEN** its clip begins at the playhead and initially lasts five seconds, aligned to project frame boundaries

#### Scenario: Move a clip
- **WHEN** a user moves a clip to an available position on its track
- **THEN** the clip appears at the new position and the project state reflects that position
