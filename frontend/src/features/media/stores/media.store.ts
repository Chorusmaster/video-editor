import { defineStore } from "pinia";
import { ref } from "vue";
import type { MediaFile } from "@/shared/types";
import { getMediaType, getMediaMetadata, isDuplicate } from "../utils/media.utils";

export const useMediaStore = defineStore("media", () => {
  const files = ref<MediaFile[]>([]);

  async function addFiles(input: FileList | File[]) {
    const added: (MediaFile | null)[] = await Promise.all(
      Array.from(input).map(async (file): Promise<MediaFile | null> => {
        const type = getMediaType(file);

        if (!type) return null;

        const src = URL.createObjectURL(file);

        try {
          const metadata = await getMediaMetadata(src, type);

          return {
            id: crypto.randomUUID(),
            name: file.name,
            type,
            src,
            size: file.size,
            lastModified: file.lastModified,
            ...metadata,
          };
        } catch {
          URL.revokeObjectURL(src);
          return null;
        }
      }),
    );

    const validFiles = added.filter(
      (file): file is MediaFile => file !== null,
    );

    const accepted: MediaFile[] = [];
    let duplicates = 0;

    for (const file of validFiles) {
      if (
        files.value.some((existing) => isDuplicate(file, existing)) ||
        accepted.some((existing) => isDuplicate(file, existing))
      ) {
        URL.revokeObjectURL(file.src);
        duplicates += 1;
        continue;
      }

      accepted.push(file);
    }

    files.value.push(...accepted);

    return {
      added: accepted.length,
      invalid: added.length - validFiles.length,
      duplicates,
    };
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
