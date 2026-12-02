<template>
  <!-- dialog displaying active channel members and their online status -->
  <q-dialog v-model="ui.membersDialog">
    <q-card style="min-width: 340px" class="q-pa-sm">
      <q-card-section class="text-h6">Členovia #{{ activeChannel?.name }}</q-card-section>
      <q-list v-if="activeChannel">
        <!-- iterates over member ids and renders avatar status badge and admin label -->
        <q-item v-for="id in (activeChannel?.members ?? [])" :key="id" class="ch-row">
          <q-item-section avatar>
            <div class="relative-position">
              <q-avatar size="38px"><img :src="`https://cdn.quasar.dev/img/avatar${(id % 6) + 1}.jpg`" /></q-avatar>
              <q-badge floating rounded :color="color[userById(id)?.status ?? 'offline']" style="min-width: 12px; min-height: 12px; padding: 0" />
            </div>
          </q-item-section>
          <q-item-section>{{ userById(id)?.firstName }} {{ userById(id)?.lastName }}<q-item-label caption>@{{ userById(id)?.nickName }} · {{ userById(id)?.status }}</q-item-label></q-item-section>
          <q-item-section v-if="id === activeChannel?.adminId" side><q-badge rounded color="primary" label="správca" class="q-px-sm" /></q-item-section>
        </q-item>
      </q-list>
      <q-card-actions align="right"><q-btn flat label="Zavrieť" v-close-popup /></q-card-actions>
    </q-card>
  </q-dialog>

  <!-- dialog for user notification preferences and system permission trigger -->
  <q-dialog v-model="ui.settingsDialog">
    <q-card style="min-width: 340px" class="q-pa-sm">
      <q-card-section class="text-h6">Nastavenia</q-card-section>
      <q-card-section>
        <q-toggle v-model="state.mentionsOnly" label="Notifikácie iba pre správy adresované mne (@nick)" />
        <div class="text-caption text-grey q-mt-sm">V stave DND ani offline notifikácie neprichádzajú.</div>
        <!-- requests browser notification permission on button click -->
        <q-btn class="q-mt-md" outline no-caps color="primary" icon="notifications" label="Povoliť systémové notifikácie" @click="requestNotifyPermission" />
      </q-card-section>
      <q-card-actions align="right"><q-btn flat label="Zavrieť" v-close-popup /></q-card-actions>
    </q-card>
  </q-dialog>

  <!-- dialog showing real time typing draft of selected user -->
  <q-dialog :model-value="ui.liveUserId !== null" @update:model-value="ui.liveUserId = null">
    <q-card style="min-width: 340px" class="q-pa-sm">
      <q-card-section class="text-h6">{{ ui.liveUserId ? userById(ui.liveUserId)?.nickName : '' }} práve píše…</q-card-section>
      <q-card-section class="soft q-ma-md q-pa-md" style="min-height: 60px">{{ liveDraft || '(momentálne nepíše)' }}</q-card-section>
      <q-card-actions align="right"><q-btn flat label="Zavrieť" v-close-popup /></q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
//imports vue reactivity helper and global chat store state
import { computed } from 'vue';
import { useChat, ui } from '@/stores/chat';

//extracts chat state active channel user lookup and notification permission action
const { state, activeChannel, userById, requestNotifyPermission } = useChat();

//maps user presence status to quasar theme badge colors
const color = { online: 'positive', dnd: 'negative', offline: 'grey' } as const;

//computes current typing draft text for inspected user in active channel
const liveDraft = computed(() => (activeChannel.value?.id && ui.liveUserId ? state.typing[activeChannel.value.id]?.[ui.liveUserId] : ''));
</script>