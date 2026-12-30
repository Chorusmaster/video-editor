# Media Library Specification

## Purpose

Lets editors import supported source media into a persistent library and reuse those assets in projects across editor sessions.

## Requirements

### Requirement: Import supported media
The system SHALL accept image, video, and audio files into the media library and identify each file's media type.

#### Scenario: Import supported files
- **WHEN** a user selects or drops supported image, video, or audio files into the editor
- **THEN** each accepted file appears in the library with a stable asset identifier and its detected media type

#### Scenario: Reject unsupported files
- **WHEN** a user selects or drops a file whose media type is unsupported or whose media data cannot be read
- **THEN** the file is not added, the failure is logged to the browser console, and no error message is displayed in the editor

### Requirement: Present media according to type
The system SHALL show a visual thumbnail for image and video assets and a non-thumbnail audio representation for audio assets.

#### Scenario: Display image and video assets
- **WHEN** the library contains image or video assets
- **THEN** each asset is represented by an image or video-frame thumbnail and its name and media type

#### Scenario: Display audio assets
- **WHEN** the library contains audio assets
- **THEN** each asset is represented without an image thumbnail and its name and media type

### Requirement: Remove unused media
The system SHALL allow a user to remove a selected asset with the Delete or Backspace key when that asset is not referenced by a project clip.

#### Scenario: Remove an unused asset
- **WHEN** a user selects an unreferenced library asset and presses Delete or Backspace
- **THEN** the asset is removed from the library and its backend-managed media is no longer available

#### Scenario: Keep an asset used by a clip
- **WHEN** a user attempts to remove an asset referenced by a project clip
- **THEN** the asset remains available, the failure is logged to the browser console, and no error message is displayed in the editor
