# Spec Delta

## ADDED Requirements

### Requirement: Configure the project frame ratio
The system SHALL let users choose a project frame ratio from common presets or enter custom positive pixel dimensions.

#### Scenario: Choose a frame-ratio preset
- **WHEN** a user selects 16:9, 9:16, 1:1, or 4:3
- **THEN** the project frame dimensions and preview frame update to the selected ratio

#### Scenario: Enter custom frame dimensions
- **WHEN** a user enters valid custom project width and height
- **THEN** the project frame and preview use those dimensions

#### Scenario: Reject invalid custom dimensions
- **WHEN** a user enters a non-positive or invalid custom dimension
- **THEN** the project retains its previous valid frame dimensions

### Requirement: Display and crop the project frame
The system SHALL distinguish the project frame from the surrounding preview workspace and crop visual content at the frame boundary.

#### Scenario: View the project frame
- **WHEN** the preview is displayed
- **THEN** the project frame is black and the surrounding workspace is slightly lighter

#### Scenario: Crop content outside the frame
- **WHEN** a visual clip extends beyond the project frame
- **THEN** the portion outside the frame is not visible in the preview

### Requirement: Render animated clip properties
The system SHALL render each active visible visual clip using its evaluated clip-relative position, uniform scale, rotation, and opacity.

#### Scenario: Preview an animated visual clip
- **WHEN** the playhead moves through a clip with property keyframes
- **THEN** the preview renders the interpolated properties at the corresponding clip-relative frame

#### Scenario: Composite transformed visual clips
- **WHEN** multiple transformed visual clips are active
- **THEN** the preview composites them in track order and clips their output to the project frame
