import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type {
  Clip,
  MediaFile,
  Project,
  SelectedElement,
  Track,
  TrackType,
} from '@/shared/types'
import {
  listProjects,
  openProject as fetchProject,
  saveProject as persistProject,
  type ProjectSummary,
} from '@/features/projects/projects.api'

export const useEditorStore = defineStore('editor', () => {
  const project = ref<Project | null>(null)
  const selectedElement = ref<SelectedElement>(null)
  const currentFrame = ref(0)
  const playing = ref(false)
  const zoom = ref(1)
  const savedProjects = ref<ProjectSummary[]>([])
  const errorMessage = ref('')
  const isSaving = ref(false)
  const isLoading = ref(false)
  const savedSnapshot = ref('')
  const isDirty = computed(() =>
    project.value !== null && JSON.stringify(project.value) !== savedSnapshot.value,
  )

  function reportError(message: string) {
    errorMessage.value = message
    console.error(message)
  }

  function createProject(name = 'Untitled project') {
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
    savedSnapshot.value = JSON.stringify(project.value)
    errorMessage.value = ''
  }

  function addMediaClip(media: MediaFile, trackId?: string): Clip | null {
    const current = project.value
    if (!current) {
      reportError('Create or open a project before placing media.')
      return null
    }
    if (!isFramePosition(currentFrame.value)) {
      reportError('The playhead must be positioned on a project frame.')
      return null
    }

    const compatibleType: TrackType = media.type === 'audio' ? 'audio' : 'video'
    const clipDuration = media.type === 'image'
      ? Math.round(5 * current.frameRate)
      : typeof media.duration === 'number' && Number.isFinite(media.duration)
        ? Math.round(media.duration * current.frameRate)
        : 0
    if (clipDuration < 1) {
      reportError(`Unable to place ${media.name}: media duration is unavailable.`)
      return null
    }

    let target = trackId
      ? current.tracks.find((track) => track.id === trackId)
      : current.tracks.find((track) =>
        track.type === compatibleType
        && canPlace(track, currentFrame.value, currentFrame.value + clipDuration),
      )
    if (trackId && (!target || target.type !== compatibleType)) {
      reportError('The selected track is not compatible with this media.')
      return null
    }
    if (target && !canPlace(target, currentFrame.value, currentFrame.value + clipDuration)) {
      reportError('The clip would overlap another clip on this track.')
      return null
    }

    if (!target) {
      target = createTrack(current, compatibleType)
      current.tracks.push(target)
    }

    const clip: Clip = {
      id: crypto.randomUUID(),
      mediaId: media.id,
      startFrame: currentFrame.value,
      endFrame: currentFrame.value + clipDuration,
      sourceOffsetFrame: 0,
      effects: [],
    }
    target.clips.push(clip)
    if (!current.media.some((reference) => reference.assetId === media.id)) {
      current.media.push({ assetId: media.id })
    }
    selectedElement.value = { type: 'clip', element: clip }
    touchProject(current)
    errorMessage.value = ''
    return clip
  }

  function moveClip(
    trackId: string,
    clipId: string,
    startFrame: number,
    destinationTrackId = trackId,
  ): boolean {
    const current = project.value
    if (!current || !isFramePosition(startFrame)) {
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
    const duration = clip.endFrame - clip.startFrame
    const ignoreId = sourceTrack === destinationTrack ? clipId : undefined
    if (!canPlace(destinationTrack, startFrame, startFrame + duration, ignoreId)) {
      reportError('The clip would overlap another clip on this track.')
      return false
    }

    if (sourceTrack !== destinationTrack) {
      sourceTrack.clips.splice(clipIndex, 1)
      destinationTrack.clips.push(clip)
    }
    clip.startFrame = startFrame
    clip.endFrame = startFrame + duration
    selectedElement.value = { type: 'clip', element: clip }
    touchProject(current)
    errorMessage.value = ''
    return true
  }

  function resizeClip(
    trackId: string,
    clipId: string,
    startFrame: number,
    endFrame: number,
  ): boolean {
    const current = project.value
    if (
      !current
      || !isFramePosition(startFrame)
      || !isFramePosition(endFrame)
      || endFrame <= startFrame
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
    const sourceOffsetFrame = clip.sourceOffsetFrame + startFrame - clip.startFrame
    if (sourceOffsetFrame < 0 || !canPlace(track, startFrame, endFrame, clipId)) {
      reportError(sourceOffsetFrame < 0
        ? 'The clip cannot start before its source media.'
        : 'The clip would overlap another clip on this track.')
      return false
    }

    clip.startFrame = startFrame
    clip.endFrame = endFrame
    clip.sourceOffsetFrame = sourceOffsetFrame
    selectedElement.value = { type: 'clip', element: clip }
    touchProject(current)
    errorMessage.value = ''
    return true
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

    isSaving.value = true
    errorMessage.value = ''
    const candidate = { ...current, updatedAt: Date.now() }
    try {
      const saved = await persistProject(candidate)
      project.value = saved
      savedSnapshot.value = JSON.stringify(saved)
      await loadProjects()
      return true
    } catch (error) {
      reportError(`Unable to save project: ${messageFor(error)}`)
      return false
    } finally {
      isSaving.value = false
    }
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
      savedSnapshot.value = JSON.stringify(opened)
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
    savedProjects,
    errorMessage,
    reportError,
    isSaving,
    isLoading,
    isDirty,
    createProject,
    addMediaClip,
    moveClip,
    resizeClip,
    seekToFrame,
    loadProjects,
    saveCurrentProject,
    openSavedProject,
  }
})

function createTrack(project: Project, type: 'video' | 'audio'): Track {
  const count = project.tracks.filter((track) => track.type === type).length + 1
  return {
    id: crypto.randomUUID(),
    name: `${type === 'video' ? 'Video' : 'Audio'} ${count}`,
    type,
    clips: [],
    muted: false,
    locked: false,
    visible: true,
  }
}

function canPlace(track: Track, startFrame: number, endFrame: number, ignoreId?: string): boolean {
  return track.clips.every((clip) =>
    clip.id === ignoreId
    || endFrame <= clip.startFrame
    || startFrame >= clip.endFrame,
  )
}

function isFramePosition(value: number): boolean {
  return Number.isInteger(value) && value >= 0
}

function touchProject(project: Project) {
  const endFrame = Math.max(
    0,
    ...project.tracks.flatMap((track) => track.clips.map((clip) => clip.endFrame)),
  )
  project.durationFrames = endFrame || undefined
  project.updatedAt = Date.now()
}

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : 'An unexpected error occurred.'
}