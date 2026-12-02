<template>
  <!-- authenticated dashboard page showing greeting command reference and logout button -->
  <q-page class="q-pa-md" style="max-width: 980px; margin: 0 auto">
    <!-- welcome hero banner displaying dynamic time greeting and user first name -->
    <div class="hero q-pa-xl q-mb-lg">
      <div class="text-h4 text-weight-bold">{{ greeting }}, {{ me?.firstName }}!</div>
      <div class="q-mt-sm" style="opacity: 0.9">Vyberte kanál v zozname vľavo alebo použite príkazový riadok dole.</div>
    </div>

    <!-- responsive grid of available chat slash commands and mention syntax -->
    <div class="text-h6 text-weight-bold q-mb-md">Dostupné príkazy</div>
    <div class="row q-col-gutter-md">
      <!-- renders command usage and description card for each registered slash command -->
      <div v-for="c in COMMANDS" :key="c.cmd" class="col-12 col-sm-6 col-md-4">
        <div class="panel q-pa-md fit">
          <code class="cmd">{{ c.usage }}</code>
          <div class="q-mt-sm dim">{{ c.desc }}</div>
        </div>
      </div>
      <!-- static reference card explaining user mention syntax -->
      <div class="col-12 col-sm-6 col-md-4">
        <div class="panel q-pa-md fit">
          <code class="cmd">@nickName text</code>
          <div class="q-mt-sm dim">Adresuje správu používateľovi (zvýraznená mu)</div>
        </div>
      </div>
    </div>

    <!-- centered logout button triggering session termination -->
    <div class="row justify-center q-mt-xl">
      <q-btn outline color="negative" no-caps icon="logout" label="LOG OUT" class="q-px-lg" @click="out" />
    </div>
  </q-page>
</template>

<script setup lang="ts">
//imports computed helper router and chat store with command definitions
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useChat, COMMANDS } from '@/stores/chat';

//extracts current user state logout action and router instance
const { me, logout } = useChat(); const router = useRouter();

//computes localized time based greeting from current hour
const greeting = computed(() => { const h = new Date().getHours(); return h < 10 ? 'Dobré ráno' : h < 18 ? 'Dobrý deň' : 'Dobrý večer'; });

//handles user logout and redirects back to public landing page
async function out() {
  await logout()
  void router.push('/landing')
}
</script>

<style scoped>
/* pill badge styling for command syntax examples */
.cmd { background: var(--panel-2); border-radius: 999px; padding: 4px 12px; font-size: 13px; font-weight: 600; display: inline-block; }
</style>