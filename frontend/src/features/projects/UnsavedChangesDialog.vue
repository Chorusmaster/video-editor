<script setup lang="ts">
import BaseDialog from '@/shared/components/BaseDialog.vue'

defineProps<{ projectName: string; busy: boolean }>()
const emit = defineEmits<{ close: []; discard: []; save: [] }>()
</script>

<template>
  <BaseDialog title="Save changes first?" @close="emit('close')">
    <div class="px-4 pb-4">
      <p class="text-xs leading-relaxed text-zinc-400">
        “{{ projectName }}” has changes that are not saved. They will be lost if you continue
        without saving.
      </p>
      <div class="mt-4 flex items-center gap-2 text-xs">
        <button
          :disabled="busy"
          class="mr-auto rounded px-3 py-1.5 text-rose-300 hover:bg-rose-500/10 disabled:opacity-50"
          @click="emit('discard')"
        >
          Don't save
        </button>
        <button class="rounded px-3 py-1.5 text-zinc-300 hover:bg-zinc-800" @click="emit('close')">
          Cancel
        </button>
        <button
          data-autofocus
          :disabled="busy"
          class="rounded bg-emerald-500 px-3 py-1.5 font-medium text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
          @click="emit('save')"
        >
          {{ busy ? 'Saving…' : 'Save' }}
        </button>
      </div>
    </div>
  </BaseDialog>
</template>
