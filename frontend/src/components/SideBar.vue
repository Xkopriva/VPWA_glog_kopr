<template>
  <!-- main sidebar container applying solid background on small screens -->
  <div class="sidebar column no-wrap full-height" :class="{ solid: $q.screen.lt.md }">
    <!-- user profile card with avatar status badge and presence switcher menu -->
    <div v-if="me" class="panel q-pa-md">
      <div class="row items-center no-wrap">
        <div class="relative-position">
          <q-avatar size="46px"><img :src="`https://cdn.quasar.dev/img/avatar${(me.id % 6) + 1}.jpg`" /></q-avatar>
          <span class="status-dot" :class="`bg-${statusColor[me.status]}`" />
        </div>
        <div class="q-ml-md ellipsis">
          <div class="text-weight-bold ellipsis">{{ me.firstName }} {{ me.lastName }}</div>
          <div class="text-caption dim">@{{ me.nickName }}</div>
        </div>
      </div>
      <!-- dropdown menu to switch user presence status -->
      <q-btn no-caps unelevated class="soft full-width q-mt-md" align="left">
        <q-icon name="circle" :color="statusColor[me.status]" size="12px" class="q-mr-sm" />
        {{ statusLabel[me.status] }}
        <q-space /><q-icon name="expand_more" />
        <q-menu auto-close>
          <q-list style="min-width: 200px">
            <q-item v-for="o in statusOptions" :key="o.value" clickable @click="setStatus(o.value)">
              <q-item-section avatar><q-icon name="circle" :color="statusColor[o.value]" size="12px" /></q-item-section>
              <q-item-section>{{ o.label }}</q-item-section>
            </q-item>
          </q-list>
        </q-menu>
      </q-btn>
    </div>
    <div v-else class="panel q-pa-md dim">Not logged in.</div>

    <!-- channel library panel with public private tabs invites and channel list -->
    <div v-if="me" class="panel col column no-wrap q-pa-sm library">
      <div class="row items-center q-px-sm q-pt-xs q-pb-sm">
        <div class="text-subtitle1 text-weight-bold">Channels</div>
        <q-space />
        <!-- opens create channel dialog -->
        <q-btn round flat dense icon="add" @click="createDlg = true"><q-tooltip>Create channel</q-tooltip></q-btn>
      </div>

      <!-- segmented toggle switching between public and private channel lists -->
      <div class="seg q-mx-sm q-mb-sm">
        <button :class="{ on: listType === 'public' }" @click="listType = 'public'">Public · {{ count('public') }}</button>
        <button :class="{ on: listType === 'private' }" @click="listType = 'private'">Private · {{ count('private') }}</button>
      </div>

      <q-scroll-area class="col">
        <q-list class="q-px-xs">
          <!-- highlighted pending channel invitations pinned at top of list -->
          <div v-for="{ channel: c } in invites" :key="'inv' + c.id" class="invite bg-yellow-8 text-dark q-pa-sm q-mb-sm">
            <div class="row items-center no-wrap">
              <ChannelTile :name="c.name" :type="c.type" :size="40" />
              <div class="q-ml-md ellipsis">
                <div class="text-weight-bold ellipsis">{{ c.name }}</div>
                <div class="text-caption">Invitation · {{ c.type }}</div>
              </div>
            </div>
            <div class="row q-gutter-sm q-mt-sm">
              <q-btn class="col" unelevated no-caps dense color="primary" label="Accept" @click="accept(c.id)" />
              <q-btn class="col" flat no-caps dense label="Decline" @click="declineInvite(c.id)" />
            </div>
          </div>

          <div v-if="!items.length && !invites.length" class="text-center dim q-pa-lg">
            No {{ listType }} channels yet.<br />Use <b>+</b> or <code>/join name</code>
          </div>

          <!-- active joined channels filtered by selected visibility tab -->
          <q-item
            v-for="{ channel: c } in items"
            :key="c.id"
            clickable
            class="ch-row"
            :to="{ path: '/chatting', query: { c: c.id } }"
            :active="state.activeChannelId === c.id"
            active-class="ch-active"
          >
            <q-item-section avatar style="min-width: 0; padding-right: 12px"><ChannelTile :name="c.name" :type="c.type" /></q-item-section>
            <q-item-section>
              <q-item-label class="text-weight-medium ellipsis">{{ c.name }}</q-item-label>
              <q-item-label v-if="daysLeft(c) <= 7" caption class="text-negative">expires in {{ daysLeft(c) }} d (inactive)</q-item-label>
              <q-item-label v-else caption>{{ (c.members?.length ?? 0) }} members<template v-if="isAdmin(c)"> · Admin</template></q-item-label>
            </q-item-section>
            <q-item-section side><q-badge v-if="state.unread[c.id]" color="negative" rounded :label="state.unread[c.id]" /></q-item-section>
            <q-item-section side>
              <!-- context menu for leaving or deleting channel -->
              <q-btn flat dense round size="sm" icon="more_horiz" @click.stop.prevent>
                <q-menu auto-close>
                  <q-list dense style="min-width: 210px">
                    <q-item clickable @click="leave(c)">
                      <q-item-section>{{ isAdmin(c) ? 'Leave & delete (/cancel)' : 'Leave channel (/cancel)' }}</q-item-section>
                    </q-item>
                    <q-item v-if="isAdmin(c)" clickable class="text-negative" @click="remove(c)">
                      <q-item-section>Delete channel (/quit)</q-item-section>
                    </q-item>
                  </q-list>
                </q-menu>
              </q-btn>
            </q-item-section>
          </q-item>

          <!-- collapsible section listing unjoined public channels -->
          <q-expansion-item v-if="listType === 'public' && discoverable.length" label="Discover public channels" dense-toggle class="q-mt-sm" header-class="text-weight-medium">
            <q-item v-for="c in discoverable" :key="c.id" class="ch-row">
              <q-item-section avatar style="min-width: 0; padding-right: 12px"><ChannelTile :name="c.name" :type="c.type" :size="36" /></q-item-section>
              <q-item-section>{{ c.name }}<q-item-label caption>{{ (c.members?.length ?? 0) }} members</q-item-label></q-item-section>
              <q-item-section side><q-btn unelevated dense no-caps color="primary" label="Join" class="q-px-md" @click="run(`/join ${c.name}`)" /></q-item-section>
            </q-item>
          </q-expansion-item>
        </q-list>
      </q-scroll-area>
    </div>

    <!-- modal dialog for creating a new public or private channel -->
    <q-dialog v-model="createDlg">
      <q-card style="min-width: 340px" class="q-pa-sm">
        <q-card-section class="text-h6">New channel</q-card-section>
        <q-card-section class="q-gutter-sm">
          <!-- validates channel name length 2 to 24 allowing only letters digits underscore and hyphen and submits on enter -->
          <q-input v-model="newName" autofocus outlined rounded label="channelName" lazy-rules
            :rules="[(v: string) => /^[\w-]{2,24}$/.test(v) || '2–24 chars: letters, digits, -, _']" @keyup.enter="create" />
          <q-toggle v-model="newPrivate" label="Private channel" />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" v-close-popup />
          <q-btn unelevated no-caps color="primary" label="Create" class="q-px-lg" @click="create" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
//imports vue reactivity router quasar helpers tile component and chat store
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { Notify, useQuasar } from 'quasar';
import ChannelTile from '@/components/ChannelTile.vue';
import { useChat, type Channel, type Result, type Status } from '@/stores/chat';

//extracts state getters and channel management actions from chat store
const { state, me, sidebarChannels, discoverable, daysLeft, isAdmin, setStatus, declineInvite, acceptInvite, cancelMembership, quitChannel, execute } = useChat();
const $q = useQuasar();
const router = useRouter();

//computes active tab filter pending invites filtered channels and tab counts
const listType = ref<'public' | 'private'>('public');
const invites = computed(() => sidebarChannels.value.filter((x) => x.invited));
const items = computed(() => sidebarChannels.value.filter((x) => !x.invited && x.channel.type === listType.value));
const count = (t: 'public' | 'private') => sidebarChannels.value.filter((x) => !x.invited && x.channel.type === t).length;

//defines status dropdown options display labels and badge colors
const statusOptions: { label: string; value: Status }[] = [
  { label: 'Online', value: 'online' },
  { label: 'Do not disturb (DND)', value: 'dnd' },
  { label: 'Offline', value: 'offline' },
];
const statusLabel = { online: 'Online', dnd: 'Do not disturb', offline: 'Offline' } as const;
const statusColor = { online: 'positive', dnd: 'negative', offline: 'grey' } as const;

//stores state for new channel creation modal inputs
const createDlg = ref(false);
const newName = ref('');
const newPrivate = ref(false);

//handles command and action results asynchronously
//displays toast feedback and navigates to target channel if provided
async function handle(r: Result | Promise<Result>) {
  const res = await r
  if (res.message) Notify.create({ type: res.ok ? 'positive' : 'negative', message: res.message })
  if (res.ok && res.goTo) void router.push({ path: '/chatting', query: { c: res.goTo } })
}

//executes raw slash command string or accepts channel invitation
const run = (cmd: string) => void handle(execute(cmd))
const accept = (id: number) => void handle(acceptInvite(id))

//validates new channel name and executes join command to create channel
//resets modal inputs after channel creation finishes
async function create() {
  //aborts creation if channel name is not 2 to 24 chars of letters digits underscore or hyphen
  if (!/^[\w-]{2,24}$/.test(newName.value)) return
  await handle(execute(`/join ${newName.value}${newPrivate.value ? ' private' : ''}`))
  createDlg.value = false; newName.value = ''; newPrivate.value = false
}

//prompts confirmation dialog before executing destructive channel action
const confirm = (title: string, message: string, fn: () => Result | Promise<Result>) => $q.dialog({ title, message, cancel: true }).onOk(() => void handle(fn()))

//triggers confirmation dialogs for leaving or deleting a channel
const leave = (c: Channel) => confirm('Leave channel', isAdmin(c) ? 'You are the admin – the channel will be deleted.' : `Leave #${c.name}?`, () => cancelMembership(c.id))
const remove = (c: Channel) => confirm('Delete channel', `Delete #${c.name}? Messages will be lost.`, () => quitChannel(c.id))
</script>

<style scoped>
/* sidebar spacing and solid background override for mobile drawer */
.sidebar { padding: 0 4px 8px 8px; gap: 8px; }
.sidebar.solid { background: var(--bg); padding: 8px; }
/* avatar presence indicator dot and highlighted invite card styles */
.status-dot { position: absolute; right: -1px; bottom: -1px; width: 13px; height: 13px; border-radius: 50%; border: 2px solid var(--panel); }
.invite { border-radius: 16px; box-shadow: 0 2px 10px rgba(249, 168, 37, 0.45); }
.library { min-height: 0; }
</style>