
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
    return new Promise((resolve) => {
      const image = new Image();
      image.src = src;

      image.onload = () => resolve({
        width: image.naturalWidth,
        height: image.naturalHeight,
      });

      image.onerror = () => resolve({});
    });
  }

  if (type === "audio") {
    return new Promise((resolve) => {
      const element = document.createElement("audio");
      element.preload = "metadata";
      element.src = src;

      element.onloadedmetadata = () => resolve({
        duration: element.duration,
      });

      element.onerror = () => resolve({});
    });
  }

  if (type === "video") {
    return new Promise((resolve) => {
      const element = document.createElement("video");
      element.preload = "metadata";
      element.src = src;

      element.onloadedmetadata = () => resolve({
        duration: element.duration,
        width: element.videoWidth,
        height: element.videoHeight,
      });

      element.onerror = () => resolve({});
    });
  }

  return Promise.resolve({});
}
