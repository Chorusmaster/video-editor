<script setup lang="ts">
import ProjectBar from '@/features/projects/ProjectBar.vue'
import MediaPanel from '@/features/media/components/MediaPanel.vue'
import PreviewPanel from '@/features/preview/PreviewPanel.vue'
import PropertiesPanel from '@/features/properties/PropertiesPanel.vue'
import TimelinePanel from '@/features/timeline/TimelinePanel.vue'
</script>

<template>
  <div class="h-screen min-h-0 flex flex-col gap-2 p-2 bg-[#101211] overflow-hidden select-none">
    <ProjectBar />

    <!-- Main panels -->
    <main class="flex-1 min-h-0 grid grid-cols-[350px_minmax(0,1fr)_350px] gap-2">
      <MediaPanel />
      <PreviewPanel />
      <PropertiesPanel />
    </main>

    <!-- Bottom panel -->
    <TimelinePanel />

  </div>
</template>