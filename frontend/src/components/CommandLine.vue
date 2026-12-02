<template>
  <div class="q-px-sm q-pb-sm">
    <!-- autocomplete command suggestions list shown when typing slash prefix -->
    <div v-if="hints.length" class="panel cmd-hints q-pa-xs q-mb-sm">
      <q-list dense>
        <!-- fills input with selected command and refocuses text field -->
        <q-item v-for="h in hints" :key="h.cmd" clickable class="ch-row" style="min-height: 44px" @click="text = h.cmd + ' '; input?.focus()">
          <q-item-section>
            <q-item-label class="text-weight-medium">{{ h.usage }}</q-item-label>
            <q-item-label caption>{{ h.desc }}</q-item-label>
          </q-item-section>
        </q-item>
      </q-list>
    </div>

    <!-- message and command input bar with live typing indicator broadcast -->
    <div class="panel row items-center no-wrap q-pl-md q-pr-sm q-py-xs">
      <q-icon name="terminal" class="dim q-mr-sm" />
      <q-input ref="input" v-model="text" class="col" borderless dense :disable="!me" :placeholder="label"
        @update:model-value="(v) => setTyping(String(v ?? ''))" @keyup.enter="submit" />
      <q-btn round unelevated color="primary" icon="send" :disable="!me || !text.trim()" @click="submit" />
    </div>
  </div>
</template>

<script setup lang="ts">
//imports vue reactivity router quasar notifications and chat store
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { Notify, type QInput } from 'quasar';
import { useChat, COMMANDS } from '@/stores/chat';

//extracts auth state active channel command executor and typing updater
const { me, activeChannel, execute, setTyping } = useChat();
const router = useRouter();

//stores current input string and input component dom reference
const text = ref('');
const input = ref<QInput | null>(null);

//computes dynamic input placeholder based on login and active channel state
const label = computed(() => !me.value ? 'Log in to send messages and commands'
  : activeChannel.value ? `Message #${activeChannel.value.name} – @nick to address, /command` : 'Command line, e.g. /join general');

//filters available commands matching slash prefix before first space
const hints = computed(() => (text.value.startsWith('/') && !text.value.includes(' ')
  ? COMMANDS.filter((c) => c.cmd.startsWith(text.value.toLowerCase())) : []));

//handles command line input submission asynchronously
//executes command or sends message shows feedback notification and redirects if requested
async function submit() {
  if (!text.value.trim()) return;
  const r = await execute(text.value);
  if (r.message) Notify.create({ type: r.ok ? 'positive' : 'negative', message: r.message, position: 'top' });
  if (r.ok) {
    text.value = '';
    setTyping('');
    //navigates to target channel when join command returns channel id
    if (r.goTo) void router.push({ path: '/chatting', query: { c: r.goTo } });
  }
  input.value?.focus();
}
</script>

<style>
/* overrides default white footer text color for command hint items */
.cmd-hints .q-item__label { color: #000; }
.cmd-hints .q-item__label--caption { color: rgba(0, 0, 0, 0.6); }
body.body--dark .cmd-hints .q-item__label { color: #fff; }
body.body--dark .cmd-hints .q-item__label--caption { color: rgba(255, 255, 255, 0.7); }
</style>