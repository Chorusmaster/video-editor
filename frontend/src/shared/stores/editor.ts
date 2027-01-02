import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type {
  Clip,
  ClipCrop,
  ClipTransform,
  ClipTransformProperty,
  MediaFile,
  MediaType,
  Project,
  SelectedElement,
  TextContent,
  Track,
  TrackType,
} from '@/shared/types'
import {
  cloneClipKeyframes,
  createEmptyClipKeyframes,
  DEFAULT_CLIP_TRANSFORM,
  evaluateClipTransform,
  insertClipKeyframe,
  isValidClipCrop,
  isValidClipTransform,
  keyframeFrames,
  moveClipKeyframes,
  removeClipKeyframe,
} from '@/features/preview/clip-properties'
import {
  canPlace,
  createTrack,
  durationFramesForMedia,
  duplicateClipAt,
  firstAvailableStartAfter,
  insertTrack,
  isFramePosition,
  keepClipLeftOf,
  keepClipRightOf,
  reconcileProjectMedia,
  removeEmptyTracks,
  removeMediaFromProject,
  resizeClipAnimation,
  splitClipAt,
} from './editor/timeline-operations'
import {
  resolveClipStartFrame,
  snapBoundaryFrame,
  snapTimelinePointerFrame,
} from './editor/timeline-placement'
import {
  clearTimelineHistory,
  createTimelineHistory,
  recordTimelineEdit,
  redoTimelineEdit,
  undoTimelineEdit,
} from './editor/timeline-history'
import {
  deleteProject as removeProject,
  listProjects,
  openProject as fetchProject,
  saveProject as persistProject,
  type ProjectSummary,
} from '@/features/projects/projects.api'

export const DEFAULT_PROJECT_NAME = 'Untitled project'

export const useEditorStore = defineStore('editor', () => {
  const project = ref<Project | null>(null)
  const selectedElement = ref<SelectedElement>(null)
  const currentFrame = ref(0)
  const playing = ref(false)
  const zoom = ref(1)
  const snappingEnabled = ref(true)
  // The preview axis follows the cursor over the timeline while it is enabled.
  const previewAxisEnabled = ref(readPreviewAxis())
  const hovered = ref<{ frame: number; clipId: string | null } | null>(null)
  const skimFrame = computed(() =>
    previewAxisEnabled.value && !playing.value ? hovered.value?.frame ?? null : null,
  )
  /** The frame to show: at the preview axis, or at the playhead without it. */
  const previewFrame = computed(() => skimFrame.value ?? currentFrame.value)
  const savedProjects = ref<ProjectSummary[]>([])
  const errorMessage = ref('')
  const isSaving = ref(false)
  const isLoading = ref(false)
  const savedSnapshot = ref('')
  const timelineHistory = ref(createTimelineHistory())
  // Clip-relative frame of the keyframe picked on the timeline.
  const selectedKeyframeFrame = ref<number | null>(null)
  const isDirty = computed(() =>
    project.value !== null && projectSnapshot(project.value) !== savedSnapshot.value,
  )
  const isPersisted = computed(() =>
    savedProjects.value.some((saved) => saved.id === project.value?.id),
  )
  const canUndo = computed(() => timelineHistory.value.undoStack.length > 0)
  const canRedo = computed(() => timelineHistory.value.redoStack.length > 0)
  const pixelsPerFrame = computed(() =>
    60 * zoom.value / (project.value?.frameRate ?? 30),
  )

  function reportError(message: string) {
    errorMessage.value = message
    console.error(message)
  }

  function createProject(name = DEFAULT_PROJECT_NAME) {
    const now = Date.now()
    project.value = {
      id: crypto.randomUUID(),
      name,
      width: 1920,
      height: 1080,
      frameRate: 30,
      media: [],
      tracks: [],
      createdAt: now,
      updatedAt: now,
    }
    selectedElement.value = null
    currentFrame.value = 0
    playing.value = false
    zoom.value = 1
    savedSnapshot.value = projectSnapshot(project.value)
    clearTimelineHistory(timelineHistory.value)
    errorMessage.value = ''
  }

  function addMediaClip(
    media: MediaFile,
    trackId?: string,
    startFrame = currentFrame.value,
  ): Clip | null {
    return addMediaClipAt(media, trackId, startFrame, false)
  }

  function addMediaClipToNewTrack(
    media: MediaFile,
    startFrame = currentFrame.value,
  ): Clip | null {
    return addMediaClipAt(media, undefined, startFrame, true)
  }

  function addMediaClipAt(
    media: MediaFile,
    trackId: string | undefined,
    startFrame: number,
    forceNewTrack: boolean,
  ): Clip | null {
    const current = project.value
    if (!current) {
      reportError('Create or open a project before placing media.')
      return null
    }
    if (!isFramePosition(startFrame)) {
      reportError('The playhead must be positioned on a project frame.')
      return null
    }

    const clipDuration = durationFramesForMedia(media, current.frameRate)
    if (clipDuration < 1) {
      reportError(`Unable to place ${media.name}: media duration is unavailable.`)
      return null
    }
    return placeClip(
      current,
      { mediaId: media.id },
      media.type === 'audio' ? 'audio' : 'video',
      clipDuration,
      trackId,
      startFrame,
      forceNewTrack,
    )
  }

  function addTextClip(
    text: TextContent,
    trackId?: string,
    startFrame = currentFrame.value,
    forceNewTrack = false,
  ): Clip | null {
    const current = project.value
    if (!current || !isFramePosition(startFrame)) {
      reportError('Create or open a project before adding text.')
      return null
    }
    return placeClip(
      current,
      { text: { ...text } },
      'text',
      textDurationFrames(current.frameRate),
      trackId,
      startFrame,
      forceNewTrack,
    )
  }

  function placeClip(
    current: Project,
    content: Pick<Clip, 'mediaId' | 'text'>,
    compatibleType: TrackType,
    clipDuration: number,
    trackId: string | undefined,
    startFrame: number,
    forceNewTrack: boolean,
  ): Clip | null {

    let target = forceNewTrack
      ? undefined
      : trackId
      ? current.tracks.find((track) => track.id === trackId)
      : current.tracks.find((track) =>
        track.type === compatibleType
        && !track.locked
        && canPlace(track, startFrame, startFrame + clipDuration),
      )
    if (trackId && (!target || target.type !== compatibleType)) {
      reportError('The selected track is not compatible with this media.')
      return null
    }
    if (target?.locked) {
      reportError('The selected track is locked.')
      return null
    }
    const newTrack = target ?? createTrack(current, compatibleType, crypto.randomUUID())
    const resolvedStartFrame = resolveClipStartFrame(
      newTrack,
      startFrame,
      clipDuration,
      currentFrame.value,
      pixelsPerFrame.value,
      snappingEnabled.value,
      undefined,
      current.tracks,
    )
    const beforeEdit = JSON.stringify(current)
    if (!target) {
      target = newTrack
      insertTrack(current, target)
    }

    const clip: Clip = {
      id: crypto.randomUUID(),
      ...content,
      startFrame: resolvedStartFrame,
      endFrame: resolvedStartFrame + clipDuration,
      sourceOffsetFrame: 0,
      transform: { ...DEFAULT_CLIP_TRANSFORM },
      effects: [],
    }
    target.clips.push(clip)
    const { mediaId } = content
    if (mediaId && !current.media.some((reference) => reference.assetId === mediaId)) {
      current.media.push({ assetId: mediaId })
    }
    selectedElement.value = { type: 'clip', element: clip }
    touchProject(current)
    recordTimelineEdit(timelineHistory.value, beforeEdit)
    errorMessage.value = ''
    return clip
  }

  function selectClip(clipId: string | null): boolean {
    selectedKeyframeFrame.value = null
    if (clipId === null) {
      selectedElement.value = null
      return true
    }
    const found = findClip(clipId)
    if (!found) return false
    selectedElement.value = { type: 'clip', element: found.clip }
    return true
  }

  function setProjectDimensions(width: number, height: number): boolean {
    const current = project.value
    if (!current || !Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
      reportError('Project frame dimensions must be positive whole pixels.')
      return false
    }
    if (current.width === width && current.height === height) return true
    const beforeEdit = JSON.stringify(current)
    current.width = width
    current.height = height
    finishTimelineEdit(current, beforeEdit)
    return true
  }

  function setClipProperty(
    clipId: string,
    property: ClipTransformProperty,
    value: number,
    keyframe = false,
  ): boolean {
    // Once a property is animated, a new value belongs to the playhead's frame.
    const current = project.value
    const found = findClip(clipId)
    if (!current || !found || !Number.isFinite(value)) {
      reportError('The selected clip property is invalid.')
      return false
    }
    if (found.track.locked) {
      reportError('Clips cannot be edited on a locked track.')
      return false
    }
    const transform = { ...DEFAULT_CLIP_TRANSFORM, ...found.clip.transform, [property]: value }
    if (!isValidClipTransform(transform)) {
      reportError('The selected clip property is outside its valid range.')
      return false
    }

    const beforeEdit = JSON.stringify(current)
    if (keyframe || (found.clip.keyframes?.[property].length ?? 0) > 0) {
      const frame = clipRelativeFrame(found.clip, currentFrame.value)
      found.clip.keyframes = insertClipKeyframe(found.clip, property, frame, value)
    } else {
      found.clip.transform = transform
    }
    selectedElement.value = { type: 'clip', element: found.clip }
    finishTimelineEdit(current, beforeEdit)
    return true
  }

  function editableClip(clipId: string): { current: Project; clip: Clip } | null {
    const current = project.value
    const found = findClip(clipId)
    if (!current || !found) {
      reportError('The selected clip could not be found.')
      return null
    }
    if (found.track.locked) {
      reportError('Clips cannot be edited on a locked track.')
      return null
    }
    return { current, clip: found.clip }
  }

  function removeKeyframe(
    clipId: string,
    property: ClipTransformProperty,
    frame: number,
  ): boolean {
    const target = editableClip(clipId)
    if (!target?.clip.keyframes?.[property].some((item) => item.frame === frame)) return false
    const beforeEdit = JSON.stringify(target.current)
    Object.assign(target.clip, removeClipKeyframe(target.clip, property, frame))
    finishTimelineEdit(target.current, beforeEdit)
    return true
  }

  function removeKeyframesAt(clipId: string, frame: number): boolean {
    const target = editableClip(clipId)
    if (!target || !keyframeFrames(target.clip).includes(frame)) return false
    const beforeEdit = JSON.stringify(target.current)
    for (const property of Object.keys(DEFAULT_CLIP_TRANSFORM) as ClipTransformProperty[]) {
      Object.assign(target.clip, removeClipKeyframe(target.clip, property, frame))
    }
    selectedKeyframeFrame.value = null
    finishTimelineEdit(target.current, beforeEdit)
    return true
  }

  function moveKeyframes(clipId: string, from: number, to: number): boolean {
    const target = editableClip(clipId)
    if (!target || !Number.isInteger(to)) return false
    const last = target.clip.endFrame - target.clip.startFrame - 1
    const destination = Math.max(0, Math.min(last, to))
    if (destination === from || !keyframeFrames(target.clip).includes(from)) return false
    const beforeEdit = JSON.stringify(target.current)
    target.clip.keyframes = moveClipKeyframes(target.clip, from, destination)
    selectedKeyframeFrame.value = destination
    finishTimelineEdit(target.current, beforeEdit)
    return true
  }

  /** Adds a keyframe for the whole transform at the playhead, or removes it. */
  function toggleKeyframesAtPlayhead(): boolean {
    const selected = selectedElement.value
    if (selected?.type !== 'clip') return false
    const target = editableClip(selected.element.id)
    if (!target) return false
    const { current, clip } = target
    const frame = currentFrame.value - clip.startFrame
    if (frame < 0 || currentFrame.value >= clip.endFrame || isAudioClip(clip.id)) return false
    if (keyframeFrames(clip).includes(frame)) return removeKeyframesAt(clip.id, frame)

    const beforeEdit = JSON.stringify(current)
    const shown = evaluateClipTransform(clip, currentFrame.value)
    for (const property of Object.keys(shown) as ClipTransformProperty[]) {
      clip.keyframes = insertClipKeyframe(clip, property, frame, shown[property])
    }
    finishTimelineEdit(current, beforeEdit)
    return true
  }

  function isAudioClip(clipId: string): boolean {
    return findClip(clipId)?.track.type === 'audio'
  }

  function setClipCrop(clipId: string, crop: ClipCrop | null): boolean {
    const target = editableClip(clipId)
    if (!target) return false
    if (crop && !isValidClipCrop(crop)) {
      reportError('The crop must leave part of the picture visible.')
      return false
    }
    const beforeEdit = JSON.stringify(target.current)
    if (crop && Object.values(crop).some((side) => side > 0)) target.clip.crop = { ...crop }
    else delete target.clip.crop
    if (JSON.stringify(target.current) === beforeEdit) return true
    finishTimelineEdit(target.current, beforeEdit)
    return true
  }

  let lastTextEdit: { key: string; at: number; beforeEdit: string } | null = null

  function setClipText(clipId: string, changes: Partial<TextContent>): boolean {
    const target = editableClip(clipId)
    if (!target?.clip.text) return false
    const beforeEdit = JSON.stringify(target.current)
    target.clip.text = { ...target.clip.text, ...changes }

    // Typing or dragging a slider is one edit for undo, not one per character.
    const key = `${clipId}:${Object.keys(changes).join()}`
    const now = Date.now()
    const { undoStack, redoStack } = timelineHistory.value
    const continues = lastTextEdit?.key === key
      && now - lastTextEdit.at < 1000
      && undoStack.at(-1) === lastTextEdit.beforeEdit
      && redoStack.length === 0
    if (continues && lastTextEdit) {
      lastTextEdit.at = now
      touchProject(target.current)
      errorMessage.value = ''
    } else {
      lastTextEdit = { key, at: now, beforeEdit }
      finishTimelineEdit(target.current, beforeEdit)
    }
    return true
  }

  function setClipVolume(clipId: string, percentage: number): boolean {
    const current = project.value
    const found = findClip(clipId)
    if (
      !current
      || !found
      || !Number.isFinite(percentage)
      || percentage < 0
      || percentage > 100
    ) {
      reportError('Clip volume must be between 0 and 100 percent.')
      return false
    }
    if (found.track.locked) {
      reportError('Clips cannot be edited on a locked track.')
      return false
    }
    const beforeEdit = JSON.stringify(current)
    found.clip.volume = percentage / 100
    selectedElement.value = { type: 'clip', element: found.clip }
    finishTimelineEdit(current, beforeEdit)
    return true
  }

  function resetClipTransform(clipId: string): boolean {
    const current = project.value
    const found = findClip(clipId)
    if (!current || !found) return false
    if (found.track.locked) {
      reportError('Clips cannot be edited on a locked track.')
      return false
    }
    const beforeEdit = JSON.stringify(current)
    found.clip.transform = { ...DEFAULT_CLIP_TRANSFORM }
    found.clip.keyframes = createEmptyClipKeyframes()
    selectedElement.value = { type: 'clip', element: found.clip }
    finishTimelineEdit(current, beforeEdit)
    return true
  }

  function commitCanvasTransform(clipId: string, transform: ClipTransform): boolean {
    const current = project.value
    const found = findClip(clipId)
    const normalized = { ...DEFAULT_CLIP_TRANSFORM, ...transform }
    if (!current || !found || !isValidClipTransform(normalized)) {
      reportError('The selected clip transform is invalid.')
      return false
    }
    if (found.track.locked) {
      reportError('Clips cannot be edited on a locked track.')
      return false
    }

    const beforeEdit = JSON.stringify(current)
    const frame = clipRelativeFrame(found.clip, currentFrame.value)
    const nextKeyframes = cloneClipKeyframes(found.clip.keyframes)
    const nextTransform = { ...DEFAULT_CLIP_TRANSFORM, ...found.clip.transform }
    const shown = evaluateClipTransform(found.clip, currentFrame.value)
    for (const property of Object.keys(normalized) as ClipTransformProperty[]) {
      if (normalized[property] === shown[property]) continue
      if (nextKeyframes[property].length > 0) {
        nextKeyframes[property] = insertClipKeyframe(
          { ...found.clip, keyframes: nextKeyframes },
          property,
          frame,
          normalized[property],
        )[property]
      } else {
        nextTransform[property] = normalized[property]
      }
    }
    found.clip.transform = nextTransform
    found.clip.keyframes = nextKeyframes
    selectedElement.value = { type: 'clip', element: found.clip }
    finishTimelineEdit(current, beforeEdit)
    return true
  }

  function moveClip(
    trackId: string,
    clipId: string,
    startFrame: number,
    destinationTrackId = trackId,
  ): boolean {
    const current = project.value
    if (!current || !Number.isInteger(startFrame)) {
      reportError('Clip positions must align to project frames.')
      return false
    }
    const sourceTrack = current.tracks.find((item) => item.id === trackId)
    const destinationTrack = current.tracks.find((item) => item.id === destinationTrackId)
    const clipIndex = sourceTrack?.clips.findIndex((item) => item.id === clipId) ?? -1
    const clip = sourceTrack?.clips[clipIndex]
    if (!sourceTrack || !destinationTrack || !clip) {
      reportError('The selected clip could not be found.')
      return false
    }
    if (sourceTrack.type !== destinationTrack.type) {
      reportError('The selected track is not compatible with this clip.')
      return false
    }
    if (sourceTrack.locked || destinationTrack.locked) {
      reportError('Clips cannot be edited on a locked track.')
      return false
    }
    const duration = clip.endFrame - clip.startFrame
    const resolvedStartFrame = resolveClipStartFrame(
      destinationTrack,
      startFrame,
      duration,
      currentFrame.value,
      pixelsPerFrame.value,
      snappingEnabled.value,
      clipId,
      current.tracks,
    )

    if (sourceTrack === destinationTrack && clip.startFrame === resolvedStartFrame) {
      selectedElement.value = { type: 'clip', element: clip }
      return true
    }

    const beforeEdit = JSON.stringify(current)
    if (sourceTrack !== destinationTrack) {
      sourceTrack.clips.splice(clipIndex, 1)
      destinationTrack.clips.push(clip)
    }
    clip.startFrame = resolvedStartFrame
    clip.endFrame = resolvedStartFrame + duration
    removeEmptyTracks(current)
    selectedElement.value = { type: 'clip', element: clip }
    touchProject(current)
    recordTimelineEdit(timelineHistory.value, beforeEdit)
    errorMessage.value = ''
    return true
  }

  function moveClipToNewTrack(
    trackId: string,
    clipId: string,
    startFrame: number,
  ): boolean {
    const current = project.value
    const sourceTrack = current?.tracks.find((item) => item.id === trackId)
    const clipIndex = sourceTrack?.clips.findIndex((item) => item.id === clipId) ?? -1
    const clip = sourceTrack?.clips[clipIndex]
    if (!current || !sourceTrack || !clip) {
      reportError('The selected clip could not be found.')
      return false
    }
    if (!Number.isInteger(startFrame)) {
      reportError('Clip positions must align to project frames.')
      return false
    }
    if (sourceTrack.locked) {
      reportError('Clips cannot be edited on a locked track.')
      return false
    }

    const beforeEdit = JSON.stringify(current)
    const duration = clip.endFrame - clip.startFrame
    sourceTrack.clips.splice(clipIndex, 1)
    removeEmptyTracks(current)
    const destinationTrack = createTrack(current, sourceTrack.type, crypto.randomUUID())
    const resolvedStartFrame = resolveClipStartFrame(
      destinationTrack,
      startFrame,
      duration,
      currentFrame.value,
      pixelsPerFrame.value,
      snappingEnabled.value,
      undefined,
      current.tracks,
    )
    clip.startFrame = resolvedStartFrame
    clip.endFrame = resolvedStartFrame + duration
    destinationTrack.clips.push(clip)
    insertTrack(current, destinationTrack)
    selectedElement.value = { type: 'clip', element: clip }
    touchProject(current)
    recordTimelineEdit(timelineHistory.value, beforeEdit)
    errorMessage.value = ''
    return true
  }

  function resizeClip(
    trackId: string,
    clipId: string,
    startFrame: number,
    endFrame: number,
    mediaType: MediaType = 'video',
    sourceDurationFrames?: number,
  ): boolean {
    const current = project.value
    if (
      !current
      || !isFramePosition(startFrame)
      || !isFramePosition(endFrame)
      || endFrame <= startFrame
      || (sourceDurationFrames !== undefined
        && (!Number.isInteger(sourceDurationFrames) || sourceDurationFrames <= 0))
    ) {
      reportError('Clip boundaries must align to project frames and have positive duration.')
      return false
    }
    const track = current.tracks.find((item) => item.id === trackId)
    const clip = track?.clips.find((item) => item.id === clipId)
    if (!track || !clip) {
      reportError('The selected clip could not be found.')
      return false
    }
    if (track.locked) {
      reportError('Clips cannot be edited on a locked track.')
      return false
    }
    let sourceOffsetFrame = clip.sourceOffsetFrame + startFrame - clip.startFrame
    if (mediaType === 'image') {
      // An image with a duration is an animation: it repeats in both directions.
      sourceOffsetFrame = sourceDurationFrames
        ? (sourceOffsetFrame % sourceDurationFrames + sourceDurationFrames) % sourceDurationFrames
        : 0
    }
    const sourceEndFrame = sourceOffsetFrame + endFrame - startFrame
    const extendsPastSource = mediaType !== 'image'
      && sourceDurationFrames !== undefined
      && sourceEndFrame > sourceDurationFrames
    if (
      sourceOffsetFrame < 0
      || extendsPastSource
      || !canPlace(track, startFrame, endFrame, clipId)
    ) {
      const message = sourceOffsetFrame < 0
        ? 'The clip cannot start before its source media.'
        : extendsPastSource
          ? 'The clip cannot extend beyond its source media.'
          : 'The clip would overlap another clip on this track.'
      reportError(message)
      return false
    }

    const beforeEdit = JSON.stringify(current)
    Object.assign(clip, resizeClipAnimation(clip, startFrame, endFrame))
    clip.sourceOffsetFrame = sourceOffsetFrame
    selectedElement.value = { type: 'clip', element: clip }
    touchProject(current)
    recordTimelineEdit(timelineHistory.value, beforeEdit)
    errorMessage.value = ''
    return true
  }

  function getClipDropFrame(
    trackId: string,
    preferredStartFrame: number,
    duration: number,
    ignoreClipId?: string,
  ): number {
    const track = project.value?.tracks.find((item) => item.id === trackId)
    if (!track) return preferredStartFrame
    return resolveClipStartFrame(
      track,
      preferredStartFrame,
      duration,
      currentFrame.value,
      pixelsPerFrame.value,
      snappingEnabled.value,
      ignoreClipId,
      project.value?.tracks,
    )
  }

  function getResizeBoundaryFrame(
    trackId: string,
    clipId: string,
    preferredFrame: number,
  ): number {
    const track = project.value?.tracks.find((item) => item.id === trackId)
    if (!track) return preferredFrame
    return snapBoundaryFrame(
      track,
      preferredFrame,
      currentFrame.value,
      pixelsPerFrame.value,
      snappingEnabled.value,
      clipId,
      8,
      project.value?.tracks,
    )
  }

  function getNewTrackDropFrame(
    type: TrackType,
    preferredStartFrame: number,
    duration: number,
    ignoreClipId?: string,
  ): number {
    const current = project.value
    if (!current) return preferredStartFrame
    const emptyTrack = createTrack(current, type, 'preview-track')
    return resolveClipStartFrame(
      emptyTrack,
      preferredStartFrame,
      duration,
      currentFrame.value,
      pixelsPerFrame.value,
      snappingEnabled.value,
      ignoreClipId,
      current.tracks,
    )
  }

  function snapPointerFrame(frame: number): number {
    const current = project.value
    if (!current) return frame
    return snapTimelinePointerFrame(
      frame,
      current.tracks,
      pixelsPerFrame.value,
      snappingEnabled.value,
    )
  }

  function setSnappingEnabled(enabled: boolean) {
    snappingEnabled.value = enabled
  }

  function setPreviewAxisEnabled(enabled: boolean) {
    previewAxisEnabled.value = enabled
    try {
      localStorage.setItem(PREVIEW_AXIS_KEY, String(enabled))
    } catch (error) {
      console.error('Unable to remember the preview axis setting.', error)
    }
  }

  function setHoveredFrame(frame: number | null, clipId: string | null = null) {
    hovered.value = frame === null ? null : { frame, clipId }
  }

  /** Cuts happen at the preview axis, in the clip under it, when it is shown. */
  function findCut(): { track: Track; clip: Clip; frame: number } | null {
    const selected = selectedElement.value
    const selectedId = selected?.type === 'clip' ? selected.element.id : null
    const frame = previewFrame.value
    const clipId = (skimFrame.value === null ? null : hovered.value?.clipId) ?? selectedId
    const found = clipId ? findClip(clipId) : null
    if (!found) return null
    if (found.track.locked) {
      reportError('Clips cannot be edited on a locked track.')
      return null
    }
    if (frame <= found.clip.startFrame || frame >= found.clip.endFrame) return null
    return { ...found, frame }
  }

  function renameTrack(trackId: string, name: string): boolean {
    const current = project.value
    const track = current?.tracks.find((item) => item.id === trackId)
    const trimmedName = name.trim()
    if (!current || !track) {
      reportError('The selected track could not be found.')
      return false
    }
    if (!trimmedName) {
      reportError('Track names cannot be empty.')
      return false
    }
    if (track.name === trimmedName) return true
    const beforeEdit = JSON.stringify(current)
    track.name = trimmedName
    recordTrackEdit(current, beforeEdit)
    return true
  }

  function reorderTrack(trackId: string, index: number): boolean {
    const current = project.value
    const from = current?.tracks.findIndex((item) => item.id === trackId) ?? -1
    if (!current || from < 0 || !Number.isInteger(index)) return false
    const target = Math.max(0, Math.min(current.tracks.length - 1, index))
    if (from === target) return true
    const beforeEdit = JSON.stringify(current)
    const [track] = current.tracks.splice(from, 1)
    if (!track) return false
    current.tracks.splice(target, 0, track)
    recordTrackEdit(current, beforeEdit)
    return true
  }

  function setTrackLocked(trackId: string, locked: boolean): boolean {
    const current = project.value
    const track = current?.tracks.find((item) => item.id === trackId)
    if (!current || !track) return false
    if (track.locked === locked) return true
    const beforeEdit = JSON.stringify(current)
    track.locked = locked
    recordTrackEdit(current, beforeEdit)
    return true
  }

  function setTrackVisible(trackId: string, visible: boolean): boolean {
    const current = project.value
    const track = current?.tracks.find((item) => item.id === trackId)
    if (!current || !track) return false
    if (track.visible === visible) return true
    const beforeEdit = JSON.stringify(current)
    track.visible = visible
    recordTrackEdit(current, beforeEdit)
    return true
  }

  function splitSelectedClip(): boolean {
    const cut = findCut()
    if (!cut) return false
    const { clip, track, frame } = cut

    const current = project.value!
    const beforeEdit = JSON.stringify(current)
    const split = splitClipAt(clip, frame, crypto.randomUUID())
    Object.assign(clip, split.left)
    track.clips.push(split.right)
    selectedElement.value = { type: 'clip', element: clip }
    finishTimelineEdit(current, beforeEdit)
    return true
  }

  function splitDeleteLeft(): boolean {
    return trimSelectedClip('left')
  }

  function splitDeleteRight(): boolean {
    return trimSelectedClip('right')
  }

  function trimSelectedClip(side: 'left' | 'right'): boolean {
    const cut = findCut()
    if (!cut) return false
    const { clip, frame } = cut

    const current = project.value!
    const beforeEdit = JSON.stringify(current)
    Object.assign(
      clip,
      side === 'left'
        ? keepClipRightOf(clip, frame)
        : keepClipLeftOf(clip, frame),
    )
    selectedElement.value = { type: 'clip', element: clip }
    finishTimelineEdit(current, beforeEdit)
    return true
  }

  /** Deletes the picked keyframe if there is one, otherwise the selected clip. */
  function deleteSelection(): boolean {
    const selected = selectedElement.value
    const frame = selectedKeyframeFrame.value
    if (selected?.type === 'clip' && frame !== null) {
      const { id, startFrame } = selected.element
      if (currentFrame.value === startFrame + frame && removeKeyframesAt(id, frame)) return true
    }
    return deleteSelectedClip()
  }

  function deleteSelectedClip(): boolean {
    const selected = selectedElement.value
    if (selected?.type !== 'clip') return false
    const found = findClip(selected.element.id)
    if (!found) return false
    if (found.track.locked) {
      reportError('Clips cannot be edited on a locked track.')
      return false
    }
    const current = project.value!
    const beforeEdit = JSON.stringify(current)
    found.track.clips.splice(found.track.clips.indexOf(found.clip), 1)
    removeEmptyTracks(current)
    reconcileProjectMedia(current)
    selectedElement.value = null
    finishTimelineEdit(current, beforeEdit)
    return true
  }

  function duplicateSelectedClip(): Clip | null {
    const selected = selectedElement.value
    if (selected?.type !== 'clip') return null
    const found = findClip(selected.element.id)
    if (!found) return null
    if (found.track.locked) {
      reportError('Clips cannot be edited on a locked track.')
      return null
    }
    const current = project.value!
    const beforeEdit = JSON.stringify(current)
    const startFrame = firstAvailableStartAfter(found.track, found.clip)
    const duplicate = duplicateClipAt(found.clip, crypto.randomUUID(), startFrame)
    found.track.clips.push(duplicate)
    selectedElement.value = { type: 'clip', element: duplicate }
    finishTimelineEdit(current, beforeEdit)
    return duplicate
  }

  /**
   * Drops the clips of a media file that no longer exists. The undo history and
   * the saved state lose them too, because undoing could not bring the file back.
   */
  function removeMediaClips(mediaId: string) {
    const without = (snapshot: string) => {
      const parsed = JSON.parse(snapshot) as Project
      removeMediaFromProject(parsed, mediaId)
      return JSON.stringify(parsed)
    }
    const history = timelineHistory.value
    history.undoStack = history.undoStack.map(without)
    history.redoStack = history.redoStack.map(without)
    if (savedSnapshot.value) savedSnapshot.value = without(savedSnapshot.value)
    if (project.value) replaceProject(JSON.parse(without(JSON.stringify(project.value))) as Project)
  }

  function findClip(clipId: string): { track: Track; clip: Clip } | null {
    const track = project.value?.tracks.find((item) =>
      item.clips.some((clip) => clip.id === clipId),
    )
    const clip = track?.clips.find((item) => item.id === clipId)
    return track && clip ? { track, clip } : null
  }

  function recordTrackEdit(current: Project, beforeEdit: string) {
    touchProject(current)
    recordTimelineEdit(timelineHistory.value, beforeEdit)
    errorMessage.value = ''
  }

  function finishTimelineEdit(current: Project, beforeEdit: string) {
    touchProject(current)
    recordTimelineEdit(timelineHistory.value, beforeEdit)
    errorMessage.value = ''
  }

  function undo(): boolean {
    const current = project.value
    if (!current) return false
    const snapshot = undoTimelineEdit(timelineHistory.value, JSON.stringify(current))
    if (!snapshot) return false
    restoreProject(snapshot)
    return true
  }

  function redo(): boolean {
    const current = project.value
    if (!current) return false
    const snapshot = redoTimelineEdit(timelineHistory.value, JSON.stringify(current))
    if (!snapshot) return false
    restoreProject(snapshot)
    return true
  }

  function restoreProject(snapshot: string) {
    const restored = JSON.parse(snapshot) as Project
    // The project's identity is not a timeline edit: undoing must not rename it
    // or point a saved copy back at the original.
    if (project.value) {
      restored.id = project.value.id
      restored.name = project.value.name
      restored.createdAt = project.value.createdAt
    }
    replaceProject(restored)
    errorMessage.value = ''
  }

  function replaceProject(restored: Project) {
    const selected = selectedElement.value
    const selectedId = selected?.type === 'clip' || selected?.type === 'track'
      ? selected.element.id
      : undefined
    project.value = restored
    if (selected?.type === 'clip' && selectedId) {
      const clip = restored.tracks.flatMap((track) => track.clips)
        .find((item) => item.id === selectedId)
      selectedElement.value = clip ? { type: 'clip', element: clip } : null
    } else if (selected?.type === 'track' && selectedId) {
      const track = restored.tracks.find((item) => item.id === selectedId)
      selectedElement.value = track ? { type: 'track', element: track } : null
    }
  }

  function seekToFrame(frame: number): boolean {
    if (!isFramePosition(frame)) return false
    currentFrame.value = frame
    return true
  }

  async function loadProjects(): Promise<boolean> {
    try {
      savedProjects.value = await listProjects()
      errorMessage.value = ''
      return true
    } catch (error) {
      reportError(`Unable to load saved projects: ${messageFor(error)}`)
      return false
    }
  }

  async function saveCurrentProject(): Promise<boolean> {
    const current = project.value
    if (!current) {
      reportError('There is no project to save.')
      return false
    }

    return persist(current, { ...current, updatedAt: Date.now() })
  }

  async function saveProjectCopy(name: string): Promise<boolean> {
    const current = project.value
    if (!current) {
      reportError('There is no project to save.')
      return false
    }
    const now = Date.now()
    return persist(current, {
      ...current,
      id: crypto.randomUUID(),
      name,
      createdAt: now,
      updatedAt: now,
    })
  }

  async function persist(source: Project, candidate: Project): Promise<boolean> {
    if (isSaving.value) return false
    isSaving.value = true
    errorMessage.value = ''
    const sentId = source.id
    const sentSnapshot = projectSnapshot(source)
    try {
      const saved = await persistProject(candidate)
      const live = project.value
      // The editor stays usable while saving, so keep anything that changed
      // after the request was sent.
      if (live?.id === sentId) {
        if (projectSnapshot(live) === sentSnapshot) {
          replaceProject(saved)
        } else {
          if (saved.id !== sentId) {
            live.id = saved.id
            live.name = saved.name
            live.createdAt = saved.createdAt
          }
        }
        savedSnapshot.value = projectSnapshot(saved)
      }
      await loadProjects()
      return true
    } catch (error) {
      reportError(`Unable to save project: ${messageFor(error)}`)
      return false
    } finally {
      isSaving.value = false
    }
  }

  async function deleteSavedProject(projectId: string): Promise<boolean> {
    try {
      await removeProject(projectId)
    } catch (error) {
      reportError(`Unable to delete project: ${messageFor(error)}`)
      return false
    }
    // The open project stays in the editor, but no longer has a saved version.
    if (project.value?.id === projectId) savedSnapshot.value = ''
    await loadProjects()
    return true
  }

  async function openSavedProject(projectId: string): Promise<boolean> {
    isLoading.value = true
    errorMessage.value = ''
    try {
      const opened = await fetchProject(projectId)
      project.value = opened
      selectedElement.value = null
      currentFrame.value = 0
      playing.value = false
      zoom.value = 1
      savedSnapshot.value = projectSnapshot(opened)
      clearTimelineHistory(timelineHistory.value)
      return true
    } catch (error) {
      reportError(`Unable to open project: ${messageFor(error)}`)
      return false
    } finally {
      isLoading.value = false
    }
  }

  return {
    project,
    selectedElement,
    currentFrame,
    playing,
    zoom,
    snappingEnabled,
    previewAxisEnabled,
    setPreviewAxisEnabled,
    setHoveredFrame,
    skimFrame,
    previewFrame,
    removeMediaClips,
    canUndo,
    canRedo,
    savedProjects,
    errorMessage,
    reportError,
    isSaving,
    isLoading,
    isDirty,
    isPersisted,
    createProject,
    addMediaClip,
    addMediaClipToNewTrack,
    addTextClip,
    selectClip,
    selectedKeyframeFrame,
    setProjectDimensions,
    setClipProperty,
    setClipVolume,
    setClipCrop,
    setClipText,
    removeKeyframe,
    removeKeyframesAt,
    moveKeyframes,
    toggleKeyframesAtPlayhead,
    deleteSelection,
    resetClipTransform,
    commitCanvasTransform,
    moveClip,
    moveClipToNewTrack,
    resizeClip,
    getClipDropFrame,
    getResizeBoundaryFrame,
    getNewTrackDropFrame,
    snapPointerFrame,
    setSnappingEnabled,
    renameTrack,
    reorderTrack,
    setTrackLocked,
    setTrackVisible,
    splitSelectedClip,
    splitDeleteLeft,
    splitDeleteRight,
    deleteSelectedClip,
    duplicateSelectedClip,
    undo,
    redo,
    seekToFrame,
    loadProjects,
    saveCurrentProject,
    saveProjectCopy,
    deleteSavedProject,
    openSavedProject,
  }
})

const PREVIEW_AXIS_KEY = 'video-editor.preview-axis'

function readPreviewAxis(): boolean {
  try {
    return localStorage.getItem(PREVIEW_AXIS_KEY) === 'true'
  } catch {
    return false
  }
}

export function textDurationFrames(frameRate: number): number {
  return Math.round(3 * frameRate)
}

// `updatedAt` changes on every edit, including undo, so it says nothing about
// whether the content differs from what was saved.
function projectSnapshot(project: Project): string {
  return JSON.stringify({ ...project, updatedAt: 0 })
}

function touchProject(project: Project) {
  const endFrame = Math.max(
    0,
    ...project.tracks.flatMap((track) => track.clips.map((clip) => clip.endFrame)),
  )
  project.durationFrames = endFrame || undefined
  project.updatedAt = Date.now()
}

function clipRelativeFrame(clip: Clip, timelineFrame: number): number {
  return Math.max(0, Math.min(clip.endFrame - clip.startFrame - 1, timelineFrame - clip.startFrame))
}

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : 'An unexpected error occurred.'
}