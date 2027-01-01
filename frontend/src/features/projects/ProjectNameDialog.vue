<script setup lang="ts">
import { computed, ref } from 'vue'
import BaseDialog from '@/shared/components/BaseDialog.vue'

const props = defineProps<{
  title: string
  initialName: string
  submitLabel: string
  busy: boolean
}>()
const emit = defineEmits<{ close: []; submit: [name: string] }>()

const name = ref(props.initialName)
const trimmedName = computed(() => name.value.trim())

function submit() {
  if (trimmedName.value && !props.busy) emit('submit', trimmedName.value)
}
</script>

<template>
  <BaseDialog :title="title" @close="emit('close')">
    <form class="px-4 pb-4" @submit.prevent="submit">
      <label class="block text-xs text-zinc-400">
        Project name
        <input
          v-model="name"
          data-autofocus
          type="text"
          class="mt-1.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-[13px] text-white outline-none focus:border-emerald-500"
        />
      </label>
      <div class="mt-4 flex justify-end gap-2 text-xs">
        <button
          type="button"
          class="rounded px-3 py-1.5 text-zinc-300 hover:bg-zinc-800"
          @click="emit('close')"
        >
          Cancel
        </button>
        <button
          type="submit"
          :disabled="busy || !trimmedName"
          class="rounded bg-emerald-500 px-3 py-1.5 font-medium text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          {{ busy ? 'Saving…' : submitLabel }}
        </button>
      </div>
    </form>
  </BaseDialog>
</template>
