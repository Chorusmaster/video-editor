import type { Clip, MediaFile, Project, Track, TrackType } from "@/shared/types";

export interface ActiveClip {
  track: Track;
  clip: Clip;
}

export interface PlaybackStep {
  frame: number;
  remainder: number;
  ended: boolean;
}

export function activeClipsAtFrame(
  project: Project | null,
  frame: number,
  trackTypes: TrackType | readonly TrackType[],
): ActiveClip[] {
  if (!project) return [];
  const types = typeof trackTypes === "string" ? [trackTypes] : trackTypes;

  return project.tracks.flatMap((track) => {
    if (!types.includes(track.type) || !track.visible) return [];
    return track.clips
      .filter((clip) => clip.startFrame <= frame && frame < clip.endFrame)
      .map((clip) => ({ track, clip }));
  });
}

export function sourceTimeAtFrame(clip: Clip, frame: number, frameRate: number): number | null {
  if (!Number.isFinite(frameRate) || frameRate <= 0) {
    throw new RangeError("Frame rate must be a positive number.");
  }
  if (frame < clip.startFrame || frame >= clip.endFrame) return null;
  return (clip.sourceOffsetFrame + frame - clip.startFrame) / frameRate;
}

/** Position inside a media file, which may repeat within its clip. */
export function repeatedTime(time: number, media: MediaFile): number {
  return media.loops && media.duration ? time % media.duration : time;
}

export function projectEndFrame(project: Project | null): number {
  if (!project) return 0;
  return project.tracks.reduce(
    (latest, track) => track.clips.reduce(
      (trackLatest, clip) => Math.max(trackLatest, clip.endFrame),
      latest,
    ),
    0,
  );
}

export function advancePlaybackFrame(
  currentFrame: number,
  elapsedMilliseconds: number,
  frameRate: number,
  remainder: number,
  endFrame: number,
): PlaybackStep {
  if (
    !Number.isFinite(elapsedMilliseconds)
    || elapsedMilliseconds < 0
    || !Number.isFinite(frameRate)
    || frameRate <= 0
    || !Number.isFinite(remainder)
    || remainder < 0
    || remainder >= 1
  ) {
    throw new RangeError("Playback timing values are invalid.");
  }

  const accumulatedFrames = remainder + elapsedMilliseconds * frameRate / 1000;
  const wholeFrames = Math.floor(accumulatedFrames);
  const nextFrame = currentFrame + wholeFrames;
  const ended = nextFrame >= endFrame;
  return {
    frame: Math.min(nextFrame, endFrame),
    remainder: ended ? 0 : accumulatedFrames - wholeFrames,
    ended,
  };
}
