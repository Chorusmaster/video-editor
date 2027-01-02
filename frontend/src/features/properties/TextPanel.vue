<script setup lang="ts">
import { computed, ref } from 'vue'
import { AlignCenter, AlignLeft, AlignRight, Bold, Italic, Upload } from '@lucide/vue'
import { useEditorStore } from '@/shared/stores/editor'
import type { TextContent } from '@/shared/types'
import { useFontsStore } from '@/features/text/fonts.store'
import { fontFamilies } from '@/features/text/text-presets'

const props = defineProps<{ clipId: string; text: TextContent }>()
const editorStore = useEditorStore()
const fontsStore = useFontsStore()
const fontInput = ref<HTMLInputElement | null>(null)
const customFamilies = computed(() => fontsStore.customFonts.map((font) => font.family))
const isKnownFont = computed(() =>
  [...customFamilies.value, ...fontFamilies].includes(props.text.fontFamily),
)
const cases = [
  { value: 'mixed', label: 'As typed', sample: 'Aa' },
  { value: 'upper', label: 'Uppercase', sample: 'AA' },
  { value: 'lower', label: 'Lowercase', sample: 'aa' },
] as const
const alignments = [
  { value: 'left', label: 'Align left', icon: AlignLeft },
  { value: 'center', label: 'Align center', icon: AlignCenter },
  { value: 'right', label: 'Align right', icon: AlignRight },
] as const

const fieldClass = 'scheme-dark w-full min-w-0 rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200 outline-none focus:border-emerald-500'

function update(changes: Partial<TextContent>) {
  editorStore.setClipText(props.clipId, changes)
}

function updateNumber(
  property: 'fontSize' | 'strokeWidth',
  event: Event,
  minimum: number,
  maximum: number,
) {
  const input = event.target as HTMLInputElement
  const value = Number(input.value)
  if (input.value !== '' && Number.isFinite(value)) {
    update({ [property]: Math.min(maximum, Math.max(minimum, value)) })
  }
  input.value = String(props.text[property])
}

async function addFont(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  // The selection may change while the font uploads.
  const { clipId } = props
  const family = file && await fontsStore.upload(file)
  if (family) editorStore.setClipText(clipId, { fontFamily: family })
}
</script>


<template>
  <div class="p-3">
    <div class="space-y-4">
      <label class="block space-y-1">
        <span class="text-[11px] text-zinc-400">Text</span>
        <textarea
          aria-label="Text content"
          rows="3"
          :value="text.content"
          :class="fieldClass"
          class="resize-y text-[13px] leading-snug"
          @input="update({ content: ($event.target as HTMLTextAreaElement).value })"
        />
      </label>

      <div class="grid grid-cols-[1fr_5rem] gap-3">
        <label class="space-y-1">
          <span class="text-[11px] text-zinc-400">Font</span>
          <select
            aria-label="Font"
            :value="text.fontFamily"
            :class="fieldClass"
            @change="update({ fontFamily: ($event.target as HTMLSelectElement).value })"
          >
            <option v-if="!isKnownFont" :value="text.fontFamily">{{ text.fontFamily }}</option>
            <optgroup v-if="customFamilies.length > 0" label="My fonts">
              <option v-for="font in customFamilies" :key="font" :value="font" :style="{ fontFamily: font }">
                {{ font }}
              </option>
            </optgroup>
            <optgroup label="Fonts">
              <option v-for="font in fontFamilies" :key="font" :value="font" :style="{ fontFamily: font }">
                {{ font }}
              </option>
            </optgroup>
          </select>
        </label>
        <label class="space-y-1">
          <span class="text-[11px] text-zinc-400">Size</span>
          <input
            aria-label="Font size"
            type="number"
            min="1"
            max="2000"
            :value="text.fontSize"
            :class="fieldClass"
            @change="updateNumber('fontSize', $event, 1, 2000)"
          />
        </label>
      </div>

      <input
        ref="fontInput"
        type="file"
        accept=".ttf,.otf,.woff,.woff2"
        aria-label="Font file"
        class="hidden"
        @change="addFont"
      />
      <button
        :disabled="fontsStore.isUploading"
        title="TTF, OTF, WOFF, or WOFF2"
        class="flex items-center gap-1.5 rounded px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
        @click="fontInput?.click()"
      >
        <Upload :size="13" />
        {{ fontsStore.isUploading ? 'Uploading…' : 'Upload font' }}
      </button>

      <div class="flex flex-wrap gap-1">
        <button
          aria-label="Bold"
          title="Bold"
          :aria-pressed="text.bold"
          class="rounded p-1.5"
          :class="text.bold ? 'bg-zinc-700 text-white' : 'text-zinc-400 hover:bg-zinc-800'"
          @click="update({ bold: !text.bold })"
        >
          <Bold :size="14" />
        </button>
        <button
          aria-label="Italic"
          title="Italic"
          :aria-pressed="text.italic"
          class="mr-3 rounded p-1.5"
          :class="text.italic ? 'bg-zinc-700 text-white' : 'text-zinc-400 hover:bg-zinc-800'"
          @click="update({ italic: !text.italic })"
        >
          <Italic :size="14" />
        </button>
        <button
          v-for="alignment in alignments"
          :key="alignment.value"
          :aria-label="alignment.label"
          :title="alignment.label"
          :aria-pressed="text.align === alignment.value"
          class="rounded p-1.5"
          :class="text.align === alignment.value ? 'bg-zinc-700 text-white' : 'text-zinc-400 hover:bg-zinc-800'"
          @click="update({ align: alignment.value })"
        >
          <component :is="alignment.icon" :size="14" />
        </button>
      </div>

      <div class="flex h-7 items-center justify-between text-xs text-zinc-300">
        Case
        <span class="flex gap-1">
          <button
            v-for="option in cases"
            :key="option.value"
            :aria-label="option.label"
            :title="option.label"
            :aria-pressed="(text.textCase ?? 'mixed') === option.value"
            class="rounded px-2 py-1 text-xs font-medium"
            :class="(text.textCase ?? 'mixed') === option.value
              ? 'bg-zinc-700 text-white'
              : 'text-zinc-400 hover:bg-zinc-800'"
            @click="update({ textCase: option.value })"
          >
            {{ option.sample }}
          </button>
        </span>
      </div>

      <div class="space-y-2 text-xs text-zinc-300">
        <label class="flex h-7 items-center justify-between">
          Color
          <input
            aria-label="Text color"
            type="color"
            :value="text.color"
            class="h-6 w-10 cursor-pointer rounded bg-transparent"
            @input="update({ color: ($event.target as HTMLInputElement).value })"
          />
        </label>
        <div class="flex h-7 items-center justify-between">
          Outline
          <span class="flex items-center gap-2">
            <input
              aria-label="Outline width"
              type="number"
              min="0"
              max="200"
              :value="text.strokeWidth"
              :class="fieldClass"
              class="w-16!"
              @change="updateNumber('strokeWidth', $event, 0, 200)"
            />
            <input
              aria-label="Outline color"
              type="color"
              :value="text.strokeColor"
              class="h-6 w-10 cursor-pointer rounded bg-transparent"
              @input="update({ strokeColor: ($event.target as HTMLInputElement).value })"
            />
          </span>
        </div>
        <div class="flex h-7 items-center justify-between">
          <label class="flex items-center gap-2">
            <input
              type="checkbox"
              :checked="text.backgroundColor !== undefined"
              class="accent-emerald-500"
              @change="update({
                backgroundColor: ($event.target as HTMLInputElement).checked ? '#000000' : undefined,
              })"
            />
            Background
          </label>
          <input
            v-if="text.backgroundColor"
            aria-label="Background color"
            type="color"
            :value="text.backgroundColor"
            class="h-6 w-10 cursor-pointer rounded bg-transparent"
            @input="update({ backgroundColor: ($event.target as HTMLInputElement).value })"
          />
        </div>
      </div>
    </div>
  </div>
</template>
