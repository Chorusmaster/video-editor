<script setup lang="ts">
import { onMounted } from 'vue'
import { useEditorStore } from '@/shared/stores/editor.ts'
import "@/styles/index.css"
import Editor from "@/shared/components/Editor.vue";

const editor = useEditorStore()
</script>

<template>
  <Editor />
</template>