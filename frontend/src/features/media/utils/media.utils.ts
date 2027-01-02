import type { MediaFile, MediaType } from "@/shared/types";

export function getMediaType(file: File): MediaType | null {
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  if (file.type.startsWith("image/")) return "image";

  return null;
}

export function getMediaMetadata(
  src: string,
  type: MediaType,
): Promise<Partial<MediaFile>> {
  if (type === "image") {
    return new Promise((resolve, reject) => {
      const image = new Image();

      image.onload = () => {
        if (image.naturalWidth === 0 || image.naturalHeight === 0) {
          reject(new Error("Invalid image dimensions"));
          return;
        }

        resolve({
          width: image.naturalWidth,
          height: image.naturalHeight,
        });
      };

      image.onerror = () => reject(new Error("Unable to load image"));
      image.src = src;
    });
  }

  if (type === "audio") {
    return new Promise((resolve, reject) => {
      const element = document.createElement("audio");
      element.preload = "metadata";

      element.onloadedmetadata = () => {
        if (!Number.isFinite(element.duration) || element.duration <= 0) {
          reject(new Error("Invalid audio duration"));
          return;
        }

        resolve({ duration: element.duration });
      };

      element.onerror = () => reject(new Error("Unable to load audio"));
      element.src = src;
    });
  }

  if (type === "video") {
    return new Promise((resolve, reject) => {
      const element = document.createElement("video");
      element.preload = "metadata";

      element.onloadedmetadata = () => {
        if (
          !Number.isFinite(element.duration) ||
          element.duration <= 0 ||
          element.videoWidth === 0 ||
          element.videoHeight === 0
        ) {
          reject(new Error("Invalid video metadata"));
          return;
        }

        resolve({
          duration: element.duration,
          width: element.videoWidth,
          height: element.videoHeight,
        });
      };

      element.onerror = () => reject(new Error("Unable to load video"));
      element.src = src;
    });
  }

  return Promise.resolve({});
}

export function isDuplicate(candidate: MediaFile, existing: MediaFile) {
  // An animation is an image file that the library keeps as a video.
  const existingType = existing.loops ? "image" : existing.type;
  if (
    candidate.type !== existingType ||
    normalizeName(candidate.name) !== normalizeName(existing.name) ||
    candidate.size === undefined ||
    existing.size === undefined
  ) {
    return false;
  }

  const largerSize = Math.max(candidate.size, existing.size);
  const sizeDifference = Math.abs(candidate.size - existing.size);
  if (sizeDifference > Math.max(1, largerSize * 0.01)) return false;

  if (candidate.type === "image") return true;

  return (
    candidate.duration !== undefined &&
    existing.duration !== undefined &&
    Math.abs(candidate.duration - existing.duration) <= 1
  );
}

function normalizeName(name: string) {
  return name.normalize("NFKC").trim().toLowerCase();
}
