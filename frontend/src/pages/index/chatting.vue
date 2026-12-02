<template>
  <!-- fills remaining viewport height below header and above footer using dynamic style function -->
  <q-page :style-fn="(offset: number) => ({ height: `calc(100vh - ${offset}px)` })" style="padding: 0 8px 8px 8px">
    <div class="panel fit relative-position" style="overflow: hidden">
      <!-- embeds active channel message list and header component -->
      <ChattingWindow />
    </div>
  </q-page>
</template>

<script setup lang="ts">
//imports vue lifecycle hooks router helpers chatting component and store
import { watch, onBeforeUnmount } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import ChattingWindow from '@/components/ChattingWindow.vue';
import { useChat } from '@/stores/chat';

//extracts active channel state and setter along with route and router instances
const { activeChannel, setActive } = useChat(); const route = useRoute(); const router = useRouter();

//synchronizes active channel id in store whenever route query parameter c changes
watch(() => route.query.c, (id) => setActive(Number(id)), { immediate: true });

//redirects to logged in dashboard when channel is deleted or user leaves or gets kicked
watch(activeChannel, (c) => { if (!c) void router.replace('/landing-logged'); }, { immediate: true });

//clears active channel selection when leaving chatting view
onBeforeUnmount(() => setActive(null));
</script>