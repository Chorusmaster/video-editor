import { defineStore } from 'pinia'
import { ref } from 'vue'
import { registerFont } from './font-loading'
import { listFonts, uploadFont, type CustomFont } from './fonts.api'

export const useFontsStore = defineStore('fonts', () => {
  const customFonts = ref<CustomFont[]>([])
  const isUploading = ref(false)

  function add(font: CustomFont) {
    if (customFonts.value.some((item) => item.id === font.id)) return
    registerFont(font.family, font.src)
    customFonts.value = [...customFonts.value, font]
      .sort((left, right) => left.family.localeCompare(right.family))
  }

  async function load() {
    try {
      for (const font of await listFonts()) add(font)
    } catch (error) {
      console.error('Unable to load the uploaded fonts.', error)
    }
  }

  /** Uploads a font and returns its family, or null if it cannot be used. */
  async function upload(file: File): Promise<string | null> {
    isUploading.value = true
    try {
      // Only the browser draws text, so it decides whether the file is usable.
      await new FontFace('font-check', await file.arrayBuffer()).load()
      const font = await uploadFont(file)
      add(font)
      return font.family
    } catch (error) {
      console.error(`Unable to add the font ${file.name}.`, error)
      return null
    } finally {
      isUploading.value = false
    }
  }

  return { customFonts, isUploading, load, upload }
})
