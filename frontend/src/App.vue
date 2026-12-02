<template>
  <router-view />
</template>

<script setup lang="ts">
import { restoreTheme } from '@/composables/useTheme';

// restores the saved theme (dark / light) after page refresh
restoreTheme();
</script>
