import { defineStore } from "pinia";
import { ref } from "vue";
import type { MediaFile, MediaType } from "@/shared/types.ts";

export const useMediaStore = defineStore("media", () => {
  const files = ref<MediaFile[]>([]);

  function getMediaType(file: File): MediaType | null {
    if (file.type.startsWith("video/")) return "video";
    if (file.type.startsWith("audio/")) return "audio";
    if (file.type.startsWith("image/")) return "image";

    return null;
  }

  function getMetadata(
    file: File,
    src: string,
    type: MediaType,
  ): Promise<Partial<MediaFile>> {
    if (type === "image") {
      return new Promise((resolve) => {
        const image = new Image();
        image.src = src;

        image.onload = () =>
          resolve({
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

        element.onloadedmetadata = () =>
          resolve({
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

        element.onloadedmetadata = () =>
          resolve({
            duration: element.duration,
            width: element.videoWidth,
            height: element.videoHeight,
          });

        element.onerror = () => resolve({});
      });
    }

    return Promise.resolve({});
  }

  async function addFiles(input: FileList | File[]) {
    const added: (MediaFile | null)[] = await Promise.all(
      Array.from(input).map(async (file) => {
        const type = getMediaType(file);

        if (!type) return null;

        const src = URL.createObjectURL(file);

        try {
          const metadata = await getMetadata(file, src, type);

          return {
            id: crypto.randomUUID(),
            name: file.name,
            type,
            src,
            size: file.size,
            lastModified: file.lastModified,
            ...metadata,
          } satisfies MediaFile;
        } catch {
          URL.revokeObjectURL(src);
          return null;
        }
      }),
    );

    const validFiles = added.filter((file): file is MediaFile => file !== null);

    files.value.push(...validFiles);

    return validFiles;
  }

  function removeFile(id: string) {
    const index = files.value.findIndex((file) => file.id === id);

    if (index === -1) return;
    const file = files.value[index];

    if (!file) return;

    URL.revokeObjectURL(file.src);
    files.value.splice(index, 1);
  }

  function clearLibrary() {
    files.value.forEach((file) => URL.revokeObjectURL(file.src));
    files.value = [];
  }

  return {
    files,
    addFiles,
    removeFile,
    clearLibrary,
  };
});
