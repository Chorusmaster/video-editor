export type MediaType = 'video' | 'audio' | 'image'

export interface MediaFile {
  id: string;
  name: string;
  type: MediaType;
  src: string;
  size?: number;
  lastModified?: number;
  duration?: number;
  width?: number;
  height?: number;
}

export interface Project {
  id: string
  name: string
  width: number
  height: number
  frameRate: number
  duration?: number
  media: MediaFile[]
  tracks: Track[]
  createdAt: number
  updatedAt: number
}

export type TrackType = 'video' | 'audio' | 'text'

export interface Track {
  id: string
  name: string
  type: TrackType
  clips: Clip[]
  muted: boolean
  locked: boolean
  visible: boolean
}

export interface Clip {
  id: string
  mediaId: string
  start: number
  end: number
  offset: number
  volume?: number
  effects: Effect[]
}

export type EffectType =
  | 'brightness'
  | 'contrast'
  | 'saturation'
  | 'blur'

export interface Effect {
  id: string
  type: EffectType
  value: number
  enabled: boolean
}

export type SelectedElement =
  | { type: 'clip'; element: Clip }
  | { type: 'track'; element: Track }
  | { type: 'media'; element: MediaFile }
  | null

export interface EditorState {
  project: Project | null
  selectedElement: SelectedElement
  currentTime: number
  playing: boolean
  zoom: number
}