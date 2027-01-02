<script setup lang="ts">
import { onMounted } from 'vue'
import { useFontsStore } from '@/features/text/fonts.store'
import "@/styles/index.css"
import Editor from "@/shared/components/Editor.vue";

const fontsStore = useFontsStore()
onMounted(() => { void fontsStore.load() })
</script>

<template>
  <Editor />
</template>