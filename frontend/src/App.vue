<script setup lang="ts">
import { onMounted } from 'vue'
import { useEditorStore } from '@/stores/editor'
import "@/assets/index.css"
import Editor from "./components/Editor.vue";

const editor = useEditorStore()
</script>

<template>
  <Editor />
</template>