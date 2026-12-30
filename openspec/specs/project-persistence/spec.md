# Project Persistence Specification

## Purpose

Allows an editor project to be saved and reopened as validated JSON, preserving its structure and references to backend-managed media assets.

## Requirements

### Requirement: Save, list, and reopen projects
The system SHALL persist project JSON, make saved projects discoverable, and allow a selected project to be reopened with its tracks, clips, settings, and media references intact.

#### Scenario: Save and reopen a project
- **WHEN** a user saves a valid project and later opens that project
- **THEN** the reopened project has the same project settings, track and clip structure, and media asset references

#### Scenario: Find a project after reloading the editor
- **WHEN** a user opens the project chooser after restarting or reloading the editor
- **THEN** the user can see and select previously saved projects

#### Scenario: Reject invalid project data
- **WHEN** a user saves or opens project JSON that violates the supported project structure or references an unavailable media asset
- **THEN** the backend returns a useful validation error, the editor preserves its current project data, and the frontend logs the failure without displaying an error message

### Requirement: Keep project data and media references consistent
The system SHALL keep saved project references resolvable to backend-managed media assets.

#### Scenario: Reopen a project with existing assets
- **WHEN** a saved project is reopened while its referenced media assets remain available
- **THEN** each media reference resolves to the same asset in the media library

#### Scenario: Preserve the prior saved project on failed save
- **WHEN** a project save fails validation or filesystem persistence
- **THEN** the previously saved project remains unchanged, the backend returns the failure, and the frontend logs it without displaying an error message
