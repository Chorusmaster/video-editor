# Spec Delta

## ADDED Requirements

### Requirement: Preserve clip animation when splitting or trimming
The system SHALL preserve each retained clip segment's evaluated property animation when clips are split or trimmed.

#### Scenario: Split a clip with keyframes
- **WHEN** a user splits a clip containing keyframed properties
- **THEN** the left and right clips retain the corresponding sections of each animation curve, with keyframes rebased to each segment's clip-relative frame range

#### Scenario: Trim the beginning of an animated clip
- **WHEN** a user moves the start of a clip forward
- **THEN** keyframes before the new start are removed, surviving keyframes are rebased, and each property begins at its value evaluated at the new start

#### Scenario: Trim the end of an animated clip
- **WHEN** a user moves the end of an animated clip earlier
- **THEN** keyframes after the new end are removed and the retained animation is unchanged
