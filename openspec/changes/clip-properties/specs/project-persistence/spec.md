# Spec Delta

## ADDED Requirements

### Requirement: Persist animated clip properties
The system SHALL validate and persist clip base properties and clip-relative keyframes when saving and reopening a project.

#### Scenario: Save and reopen animated clips
- **WHEN** a project containing clip position, scale, rotation, opacity, or keyframe data is saved and reopened
- **THEN** the reopened clips retain the same base values and keyframes

#### Scenario: Reject invalid clip animation data
- **WHEN** a project contains invalid property values, duplicate keyframe frames, or keyframes outside the supported clip-relative range
- **THEN** the project data is rejected and the previously saved project remains unchanged
