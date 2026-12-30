# Preview Playback Specification

## Purpose

Shows the project output at the current playhead position and lets users preview it through synchronized browser playback and seeking.

## Requirements

### Requirement: Preview the current visual composition
The system SHALL display the visual clips active at the playhead, composited according to their track order and visibility.

#### Scenario: Preview active visual clips
- **WHEN** the playhead is positioned within one or more visible image or video clips
- **THEN** the preview shows those clips in track order at the corresponding source positions

#### Scenario: Preview an empty timeline position
- **WHEN** no visible visual clip is active at the playhead
- **THEN** the preview shows an empty frame

### Requirement: Play and seek in sync with the timeline
The system SHALL keep preview playback, audio clips, and the timeline playhead synchronized to the same project time.

#### Scenario: Play the project
- **WHEN** a user starts playback
- **THEN** the playhead advances and active video, image, and audio clips are presented at their corresponding project positions

#### Scenario: Seek while paused
- **WHEN** a user seeks to a different project position while playback is paused
- **THEN** the playhead updates and the preview displays the visual composition for the sought position

#### Scenario: Reach the end of the project
- **WHEN** playback reaches the end of the project
- **THEN** playback stops and the playhead remains at the project end
