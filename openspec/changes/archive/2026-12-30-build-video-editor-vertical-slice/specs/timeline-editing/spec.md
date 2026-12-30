# Spec Delta

## Purpose

Provides the basic track and clip editing behavior needed to assemble a project timeline and keep clip positions aligned to the project's frame rate.

## ADDED Requirements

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

### Requirement: Keep clip boundaries frame-aligned and non-overlapping
The system SHALL keep clip start and end positions aligned to project frame boundaries and SHALL prevent clips from overlapping within the same track.

#### Scenario: Align a clip to frames
- **WHEN** a user places, sizes, or moves a clip at a position between frame boundaries
- **THEN** the clip's resulting start and end positions align to frame boundaries at the project frame rate

#### Scenario: Reject an overlapping move
- **WHEN** a user moves a clip to a position that would overlap another clip on the same track
- **THEN** the move is rejected, the clip remains at its previous position, the failure is logged to the browser console, and no error message is displayed in the editor
