import { defineStore } from "pinia";
import { ref } from "vue";
import type { MediaFile } from "@/shared/types";
import { getMediaType, getMediaMetadata, isDuplicate } from "../utils/media.utils";
import { deleteMedia, listMedia, uploadMedia } from "../api/media.api";
import { useEditorStore } from "@/shared/stores/editor";

interface PreparedFile {
  file: File
  media: MediaFile
}

export const useMediaStore = defineStore("media", () => {
  const files = ref<MediaFile[]>([]);
  const errorMessage = ref("");
  const isLoading = ref(false);
  const selectedFileId = ref<string | null>(null);
  const editorStore = useEditorStore();

  function reportError(message: string) {
    errorMessage.value = message;
    console.error(message);
  }

  async function loadFiles() {
    isLoading.value = true;
    errorMessage.value = "";

    try {
      const assets = await listMedia();
      const metadata = await Promise.allSettled(
        assets.map(async (asset) => ({
          ...asset,
          ...await getMediaMetadata(asset.src, asset.type),
        })),
      );

      files.value = assets.map((asset, index) => {
        const result = metadata[index];
        return result?.status === "fulfilled" ? result.value : asset;
      });

      const unavailable = metadata.filter((result) => result.status === "rejected").length;
      if (unavailable > 0) {
        reportError(`Media loaded, but browser metadata was unavailable for ${unavailable} asset${unavailable === 1 ? "" : "s"}.`);
      }
    } catch (error) {
      reportError(`Unable to load the media library: ${messageFor(error)}`);
    } finally {
      isLoading.value = false;
    }
  }

  async function addFiles(input: FileList | File[]) {
    errorMessage.value = "";
    const errors: string[] = [];
    const prepared = await Promise.all(
      Array.from(input).map(async (file): Promise<PreparedFile | null> => {
        const type = getMediaType(file);

        if (!type) {
          errors.push(`${file.name}: unsupported media type.`);
          return null;
        }

        let localUrl = "";

        try {
          localUrl = URL.createObjectURL(file);
          const metadata = await getMediaMetadata(localUrl, type);

          return {
            file,
            media: {
              id: `pending-${crypto.randomUUID()}`,
              name: file.name,
              type,
              src: "",
              size: file.size,
              lastModified: file.lastModified,
              ...metadata,
            },
          };
        } catch (error) {
          errors.push(`${file.name}: ${messageFor(error)}`);
          return null;
        } finally {
          if (localUrl) URL.revokeObjectURL(localUrl);
        }
      }),
    );

    const accepted: PreparedFile[] = [];
    let duplicates = 0;

    for (const candidate of prepared) {
      if (!candidate) continue;
      if (
        files.value.some((existing) => isDuplicate(candidate.media, existing)) ||
        accepted.some((existing) => isDuplicate(candidate.media, existing.media))
      ) {
        duplicates += 1;
        continue;
      }

      accepted.push(candidate);
    }

    const uploaded: (MediaFile | null)[] = await Promise.all(accepted.map(async ({ file, media }): Promise<MediaFile | null> => {
      try {
        const asset = await uploadMedia(file);
        const details = asset.type === media.type
          ? media
          : { ...media, ...await getMediaMetadata(asset.src, asset.type) };

        return {
          ...asset,
          ...details,
          id: asset.id,
          src: asset.src,
          type: asset.type,
          size: asset.size,
          lastModified: file.lastModified,
        };
      } catch (error) {
        errors.push(`${file.name}: ${messageFor(error)}`);
        return null;
      }
    }));

    const successful = uploaded.filter((file): file is MediaFile => file !== null);
    files.value.push(...successful);
    if (errors.length > 0) reportError(errors.join(" "));

    return {
      added: successful.length,
      invalid: errors.length,
      duplicates,
    };
  }

  function selectFile(id: string) {
    selectedFileId.value = id;
  }

  async function removeFile(id: string, removeClips = false): Promise<boolean> {
    if (!files.value.some((file) => file.id === id)) return false;

    const inUse = editorStore.project?.tracks.some((track) =>
      track.clips.some((clip) => clip.mediaId === id),
    ) ?? false;
    if (inUse && !removeClips) {
      reportError("This media is used by a project clip and cannot be removed.");
      return false;
    }

    try {
      await deleteMedia(id, removeClips);
    } catch (error) {
      reportError(`Unable to remove media: ${messageFor(error)}`);
      return false;
    }

    if (removeClips) editorStore.removeMediaClips(id);
    files.value = files.value.filter((file) => file.id !== id);
    if (selectedFileId.value === id) selectedFileId.value = null;
    errorMessage.value = "";
    return true;
  }

  function clearLibrary() {
    files.value = [];
  }

  return {
    files,
    errorMessage,
    isLoading,
    selectedFileId,
    loadFiles,
    addFiles,
    selectFile,
    removeFile,
    clearLibrary,
  };
});

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : "An unexpected error occurred.";
}
