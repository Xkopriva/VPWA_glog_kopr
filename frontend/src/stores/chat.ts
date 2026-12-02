// simulation store for chat and state management
import { reactive, computed } from 'vue'
import { Notify, AppVisibility } from 'quasar'
import { getStoredToken, setStoredToken, apiGet, apiPost, apiPatch, apiDelete } from '@/services/api'
import { connectSocket, disconnectSocket, getSocket } from '@/services/socket'

export type Status = 'online' | 'dnd' | 'offline'
export interface User { id: number; firstName: string; lastName: string; nickName: string; email: string; password?: string; status: Status }
export interface Channel { id: number; name: string; type: 'public' | 'private'; adminId: number; createdAt: number; lastActivityAt: number; members: number[]; banned: number[]; kickVotes: Record<number, number[]> }
export interface Message { id: number; channelId: number; authorId: number; text: string; createdAt: number; mentions: number[] }
export interface Invite { channelId: number; userId: number }
export interface Result { ok: boolean; message: string; goTo?: number | undefined }

export const COMMANDS = [
  { cmd: '/join', usage: '/join channelName [private]', desc: 'Pripojí sa ku kanálu, ak neexistuje, vytvorí ho' },
  { cmd: '/invite', usage: '/invite nickName', desc: 'Pozve používateľa (alebo obnoví prístup po bane – správca)' },
  { cmd: '/revoke', usage: '/revoke nickName', desc: 'Odoberie používateľa zo súkromného kanála (správca)' },
  { cmd: '/kick', usage: '/kick nickName', desc: 'Vyhodí člena z verejného kanála (3 hlasy = ban, správca = ban hneď)' },
  { cmd: '/list', usage: '/list', desc: 'Zobrazí zoznam členov kanála' },
  { cmd: '/cancel', usage: '/cancel', desc: 'Opustí kanál (ak ste správca, kanál zaniká)' },
  { cmd: '/quit', usage: '/quit', desc: 'Zruší kanál (správca)' },
]

const DAY = 86_400_000 //, MIN = 60_000, t0 = Date.now()
export const EXPIRE_DAYS = 30

const unread: Record<number, number> = {}
const typing: Record<number, Record<number, string>> = {}
const state = reactive({
  users: [] as User[],
  channels: [] as Channel[],
  messages: [] as Message[],
  invites: [] as Invite[],
  pending: [] as Message[],
  unread: unread,
  typing: typing,
  currentUserId: null as number | null,
  activeChannelId: null as number | null,
  mentionsOnly: false,
})
export const ui = reactive({ membersDialog: false, settingsDialog: false, liveUserId: null as number | null })


// helper functions for lookups and result formatting
// finds user by nickname stripping optional leading at sign
const byNick = (n: string) => state.users.find((u) => u.nickName.toLowerCase() === n.replace(/^@/, '').toLowerCase())
const userById = (id: number) => state.users.find((u) => u.id === id)
const ok = (message: string, goTo?: number): Result => ({ ok: true, message, goTo })
const fail = (message: string): Result => ({ ok: false, message })
const me = computed(() => state.users.find((u) => u.id === state.currentUserId) ?? null)
// returns active channel only if current user is still a member
const activeChannel = computed(() => {
  if (!state.activeChannelId) return null
  const c = state.channels.find((x) => x.id === state.activeChannelId)
  return c && me.value && (c.members || []).includes(me.value.id) ? c : null
})
const isAdmin = (c: Channel) => c.adminId === me.value?.id

// builds sidebar list with pending invites first followed by joined channels sorted by recent activity
const sidebarChannels = computed(() => {
  if (!me.value) return []
  const inv = state.invites.filter((i) => i.userId === me.value!.id)
    .map((i) => ({ channel: state.channels.find((c) => c.id === i.channelId)!, invited: true })).filter((x) => x.channel)
  const mem = state.channels.filter((c) => (c.members || []).includes(me.value!.id))
    .sort((a, b) => b.lastActivityAt - a.lastActivityAt).map((channel) => ({ channel, invited: false }))
  return [...inv, ...mem]
})
// lists public channels that user has not joined is not banned from and has no pending invite for
const discoverable = computed(() => !me.value ? [] : state.channels.filter((c) => c.type === 'public' && !(c.members || []).includes(me.value!.id)
  && !(c.banned || []).includes(me.value!.id) && !state.invites.some((i) => i.userId === me.value!.id && i.channelId === c.id)))
// collects other users currently typing in active channel and filters out missing user records
const typingUsers = computed(() => {
  const c = activeChannel.value
  if (!c || !me.value || me.value.status === 'offline') return []
  return Object.entries(state.typing[c.id] ?? {})
    .filter(([id]) => +id !== me.value!.id)
    .map(([id, draft]) => ({ user: userById(+id), draft }))
    .filter((x): x is { user: User; draft: string } => !!x.user)
})
// returns messages of given channel sorted chronologically
const channelMessages = (id: number) => state.messages.filter((m) => m.channelId === id).sort((a, b) => a.createdAt - b.createdAt)
// calculates remaining days before channel expires due to inactivity
const daysLeft = (c: Channel) => EXPIRE_DAYS - Math.floor((Date.now() - c.lastActivityAt) / DAY)

// registers new user via backend api and updates state
async function register(d: { firstName: string; lastName: string; nickName: string; email: string; password: string }): Promise<Result> {
  try {
    const raw = await apiPost<{ user?: User; token?: string; data?: { user?: User; token?: string } }>('/auth/signup', d)
    const user = raw?.user ?? raw?.data?.user
    const token = raw?.token ?? raw?.data?.token
    if (!user || !token) {
      return fail('registracia zlyhala')
    }
    setStoredToken(token)
    const existingIndex = state.users.findIndex((u) => u.id === user.id)
    if (existingIndex >= 0) {
      state.users[existingIndex] = user
    } else {
      state.users.push(user)
    }
    state.currentUserId = user.id
    await setStatus('online')
    await fetchChannels()
    void fetchUsers()
    startRealtime()
    return ok(`Vitaj, ${user.firstName}!`)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'registracia zlyhala'
    return fail(message)
  }
}

// logs user in via backend api and updates state
async function login(idOrEmail: string, password: string): Promise<Result> {
  try {
    const raw = await apiPost<{ user?: User; token?: string; data?: { user?: User; token?: string } }>('/auth/login', { uid: idOrEmail, password })
    const user = raw?.user ?? raw?.data?.user
    const token = raw?.token ?? raw?.data?.token
    if (!user || !token) {
      return fail('nespravne prihlasovacie udaje')
    }
    setStoredToken(token)
    const existingIndex = state.users.findIndex((u) => u.id === user.id)
    if (existingIndex >= 0) {
      state.users[existingIndex] = user
    } else {
      state.users.push(user)
    }
    state.currentUserId = user.id
    await setStatus('online')
    await fetchChannels()
    void fetchUsers()
    startRealtime()
    return ok(`Vitaj spat, ${user.firstName}!`)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'nespravne prihlasovacie udaje'
    return fail(message)
  }
}

// logs user out and removes stored token
async function logout(): Promise<void> {
  try {
    if (getStoredToken()) {
      await apiPost('/account/logout')
    }
  } catch {
    // ignores backend error on logout
  } finally {
    setTyping('')
    clearAllTyping()
    disconnectSocket()
    setStoredToken(null)
    state.currentUserId = null
    state.activeChannelId = null
    state.channels = []
    state.invites = []
    state.messages = []
    state.pending = []
    try { localStorage.removeItem(LAST_CHANNEL_KEY) } catch { /* ignores storage error */ }
  }
}

// fetches current authenticated user from backend profile endpoint
async function loadCurrentUser(): Promise<void> {
  if (!getStoredToken()) return
  try {
    const raw = await apiGet<User | { data: User }>('/account/profile')
    const user = (raw && typeof raw === 'object' && 'data' in raw && (raw).data) ? (raw).data : (raw as User)
    if (!user || !user.id) return
    const existingIndex = state.users.findIndex((u) => u.id === user.id)
    if (existingIndex >= 0) {
      state.users[existingIndex] = user
    } else {
      state.users.push(user)
    }
    state.currentUserId = user.id
  } catch {
    setStoredToken(null)
    state.currentUserId = null
  }
}

// fetches all users from backend database for mentions and member lists
async function fetchUsers(): Promise<void> {
  try {
    const raw = await apiGet<User[] | { data: User[] }>('/users')
    const users = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' && 'data' in raw && Array.isArray((raw).data) ? (raw).data : [])
    if (Array.isArray(users)) {
      users.forEach((u) => {
        const idx = state.users.findIndex((existing) => existing.id === u.id)
        if (idx >= 0) {
          state.users[idx] = u
        } else {
          state.users.push(u)
        }
      })
    }
  } catch {
    // silently fallback to initial users if offline
  }
}

// fetches channels and invites from backend database
async function fetchChannels(): Promise<void> {
  if (!getStoredToken()) return
  try {
    const data = await apiGet<{
      myChannels?: Channel[]
      inviteChannels?: Channel[]
      invites?: Invite[]
      discoverable?: Channel[]
    }>('/channels')

    const myChannels = data?.myChannels ?? []
    const inviteChannels = data?.inviteChannels ?? []
    const discoverableChannels = data?.discoverable ?? []
    const invites = data?.invites ?? []

    const allChannels = [...myChannels, ...inviteChannels, ...discoverableChannels]
    allChannels.forEach((ch) => {
      const idx = state.channels.findIndex((c) => c.id === ch.id)
      if (idx >= 0) {
        state.channels[idx] = ch
      } else {
        state.channels.push(ch)
      }
    })

    state.invites = invites
  } catch {
    // silently fallback to local channels if offline
  }
}

// sets user status and syncs with backend
async function setStatus(s: Status) {
  if (!me.value) return
  me.value.status = s
  if (getStoredToken()) {
    void apiPatch('/account/status', { status: s }).catch(() => {})
  }
  if (s === 'offline') {
    setTyping('')
  }
  if (s === 'online') {
    // refreshes channels automatically after returning online
    await fetchChannels()
    if (state.pending.length) {
      const n = state.pending.length
      state.pending.splice(0).forEach((m) => addIncoming(m, true))
      Notify.create({ type: 'info', message: `Kanály aktualizované – ${n} nových správ` })
    }
  }
}

// channel management helpers
function removeMember(c: Channel, id: number) {
  c.members = c.members.filter((m) => m !== id)
  delete c.kickVotes[id]
}

function deleteChannel(id: number) {
  state.channels = state.channels.filter((c) => c.id !== id)
  state.messages = state.messages.filter((m) => m.channelId !== id)
  state.invites = state.invites.filter((i) => i.channelId !== id)
  delete state.typing[id]
  delete state.unread[id]
  if (state.activeChannelId === id) {
    state.activeChannelId = null
  }
}

// prunes inactive channels via backend api and locally
async function pruneInactive(): Promise<void> {
  if (getStoredToken()) {
    await apiDelete('/channels/prune').catch(() => {})
  }
  state.channels.filter((c) => daysLeft(c) <= 0).forEach((c) => deleteChannel(c.id))
}

// joins existing channel or creates a new one via backend api
async function join(name: string, priv: boolean): Promise<Result> {
  const u = me.value
  if (!u) return fail('Najprv sa prihláste.')
  if (!/^[\w-]{2,24}$/.test(name)) return fail('Neplatný názov kanála (2–24 znakov: písmená, čísla, -, _).')

  try {
    const ch = await apiPost<Channel>('/channels', {
      name,
      type: priv ? 'private' : 'public',
    })

    const idx = state.channels.findIndex((c) => c.id === ch.id)
    if (idx >= 0) {
      state.channels[idx] = ch
    } else {
      state.channels.push(ch)
    }

    state.invites = state.invites.filter((i) => i.channelId !== ch.id)
    return ok(`Pripojené do #${ch.name} (${ch.type === 'private' ? 'súkromný' : 'verejný'}).`, ch.id)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'chyba pri vstupe do kanala'
    return fail(msg)
  }
}

// accepts channel invitation via backend api
async function acceptInvite(id: number): Promise<Result> {
  try {
    const ch = await apiPost<Channel>(`/channels/${id}/accept-invite`)
    const idx = state.channels.findIndex((c) => c.id === ch.id)
    if (idx >= 0) {
      state.channels[idx] = ch
    } else {
      state.channels.push(ch)
    }
    state.invites = state.invites.filter((i) => i.channelId !== id)
    return ok(`Pripojili ste sa do #${ch.name}.`, ch.id)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'chyba pri prijati pozvanky'
    return fail(msg)
  }
}

// declines channel invitation via backend api
async function declineInvite(id: number): Promise<void> {
  try {
    await apiDelete(`/channels/${id}/decline-invite`)
  } catch {
    // ignores decline invite error
  } finally {
    state.invites = state.invites.filter((i) => !(i.channelId === id && i.userId === me.value?.id))
  }
}

// leaves channel or deletes it if user is admin
async function cancelMembership(id: number): Promise<Result> {
  const c = state.channels.find((x) => x.id === id)
  if (!c || !me.value) return fail('Kanál neexistuje.')
  try {
    const res = await apiDelete<{ message: string; deleted?: boolean }>(`/channels/${id}/leave`)
    if (res?.deleted) {
      deleteChannel(id)
      return ok(`Správca opustil #${c.name} – kanál zanikol.`)
    }
    removeMember(c, me.value.id)
    return ok(`Opustili ste #${c.name}.`)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'chyba pri opusteni kanala'
    return fail(msg)
  }
}

// deletes channel completely by admin
async function quitChannel(id: number): Promise<Result> {
  const c = state.channels.find((x) => x.id === id)
  if (!c || !isAdmin(c)) return fail('Kanál môže zrušiť iba správca.')
  try {
    await apiDelete(`/channels/${id}`)
    deleteChannel(id)
    return ok(`Kanál #${c.name} bol zrušený.`)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'chyba pri ruseni kanala'
    return fail(msg)
  }
}

// parses slash commands or forwards plain text to sendMessage
async function execute(raw: string): Promise<Result> {
  const text = raw.trim()
  if (!text) return fail('Prázdna správa.')
  if (!me.value) return fail('Najprv sa prihláste.')
  if (!text.startsWith('/')) return sendMessage(text)
  // splits command name and arguments by whitespace
  const [cmd, a1, a2] = text.split(/\s+/)
  const c = activeChannel.value
  const u = me.value
  const needCh = () => (c ? null : fail('Príkaz funguje iba v otvorenom kanáli.'))
  const target = () => (a1 ? byNick(a1) : undefined)

  switch (cmd!.toLowerCase()) {
    // joins existing channel or creates new public or private channel
    case '/join':
      return a1 ? await join(a1, a2?.toLowerCase() === 'private') : fail('Použitie: /join channelName [private]')
    // opens channel members modal
    case '/list':
      if (needCh()) return needCh()!
      ui.membersDialog = true
      return ok('')
    // leaves active channel or deletes it if user is admin
    case '/cancel':
      return needCh() ?? (await cancelMembership(c!.id))
    // permanently deletes active channel as admin
    case '/quit':
      return needCh() ?? (await quitChannel(c!.id))
    // sends channel invite to target nickname and updates local invite list
    case '/invite': {
      if (needCh()) return needCh()!
      if (!a1) return fail('Použitie: /invite nickName')
      try {
        await apiPost(`/channels/${c!.id}/invite`, { targetNickName: a1 })
        const targetUser = byNick(a1)
        if (targetUser && !state.invites.some((i) => i.userId === targetUser.id && i.channelId === c!.id)) {
          state.invites.push({ channelId: c!.id, userId: targetUser.id })
        }
        return ok(`Pozvánka pre ${a1} odoslaná.`)
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'chyba pri odosielani pozvanky'
        return fail(msg)
      }
    }
    // removes member from private channel and clears their pending invite
    case '/revoke': {
      if (needCh()) return needCh()!
      if (!a1) return fail('Použitie: /revoke nickName')
      const t = target()
      if (!t) return fail(`Používateľ ${a1} neexistuje.`)
      try {
        await apiDelete(`/channels/${c!.id}/members/${t.id}`)
        removeMember(c!, t.id)
        state.invites = state.invites.filter((i) => !(i.userId === t.id && i.channelId === c!.id))
        return ok(`${t.nickName} bol odobraný.`)
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'chyba pri odoberani clena'
        return fail(msg)
      }
    }
    // casts kick vote in public channel and bans target after three votes or immediately by admin
    case '/kick': {
      if (needCh()) return needCh()!
      if (!a1) return fail('Použitie: /kick nickName')
      const t = target()
      if (!t) return fail(`Používateľ ${a1} neexistuje.`)
      try {
        const res = await apiPost<{ message: string; banned?: boolean; votes?: number }>(`/channels/${c!.id}/kick`, {
          targetNickName: a1,
        })
        if (res?.banned) {
          removeMember(c!, t.id)
          if (!c!.banned.includes(t.id)) c!.banned.push(t.id)
          return ok(`${t.nickName} má trvalý ban v #${c!.name}.`)
        }
        const votes = (c!.kickVotes[t.id] ??= [])
        if (!votes.includes(u.id)) votes.push(u.id)
        return ok(`Hlas za vyhodenie ${t.nickName}: ${res?.votes ?? votes.length}/3.`)
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'chyba pri hlasovani za kick'
        return fail(msg)
      }
    }
    default:
      return fail(`Neznámy príkaz ${cmd}.`)
  }
}

// sends message to backend which saves it and pushes it to other members via websocket
async function sendMessage(text: string): Promise<Result> {
  const c = activeChannel.value
  if (!c || !me.value) return fail('Správu môžete odoslať iba v kanáli, ktorého ste členom.')
  try {
    const m = await apiPost<Message>(`/channels/${c.id}/messages`, { text })
    // prevents duplicate if websocket broadcast arrived before http response
    if (!state.messages.some((x) => x.id === m.id)) state.messages.push(m)
    c.lastActivityAt = m.createdAt
    setTyping('')
    return ok('')
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'chyba pri odosielani spravy'
    return fail(msg)
  }
}

// loads message history of a channel from backend
async function fetchMessages(channelId: number): Promise<void> {
  if (!getStoredToken()) return
  try {
    const list = await apiGet<Message[]>(`/channels/${channelId}/messages`)
    if (!Array.isArray(list)) return
    state.messages = state.messages.filter((m) => m.channelId !== channelId).concat(list)
  } catch {
    // keeps local messages if history can not be loaded
  }
}

function setActive(id: number | null) {
  if (state.activeChannelId !== id) {
    setTyping('')
    ui.liveUserId = null
  }
  state.activeChannelId = id
  if (id) {
    state.unread[id] = 0
    void fetchMessages(id)
    try { localStorage.setItem(LAST_CHANNEL_KEY, String(id)) } catch { /* ignores storage error */ }
  }
}

// storage key for last opened channel, restored after page refresh
const LAST_CHANNEL_KEY = 'flack_last_channel'

// returns route of last opened channel if user is still its member, otherwise logged landing page
function lastChannelRoute(): string {
  let id = 0
  try { id = Number(localStorage.getItem(LAST_CHANNEL_KEY)) } catch { /* ignores storage error */ }
  const c = state.channels.find((x) => x.id === id)
  return c && me.value && (c.members || []).includes(me.value.id) ? `/chatting?c=${id}` : '/landing-logged'
}

// restores logged user from stored token once, so router knows about login before first navigation
let sessionPromise: Promise<void> | null = null
function ensureSession(): Promise<void> {
  if (state.currentUserId || !getStoredToken()) return Promise.resolve()
  sessionPromise ??= (async () => {
    await loadCurrentUser()
    if (state.currentUserId) {
      await fetchUsers()
      await fetchChannels()
    }
  })().finally(() => { sessionPromise = null })
  return sessionPromise
}

// handles message pushed from backend over websocket
async function onSocketMessage(m: Message) {
  clearRemoteTyping(m.channelId, m.authorId)
  if (!me.value || state.messages.some((x) => x.id === m.id)) return
  if (!userById(m.authorId)) await fetchUsers()
  if (!state.channels.some((c) => c.id === m.channelId)) await fetchChannels()
  if (m.authorId === me.value.id) {
    // own message from another tab, shown without unread counter or notification
    if (!state.messages.some((x) => x.id === m.id)) state.messages.push(m)
    return
  }
  if (me.value.status === 'offline') state.pending.push(m)
  else addIncoming(m)
}

// handles status change of any user pushed from backend
async function onSocketStatus(p: { userId: number; status: Status }) {
  if (!userById(p.userId)) await fetchUsers()
  const u = userById(p.userId)
  if (u) u.status = p.status
}

// handles new channel invitation pushed from backend
async function onSocketInvite(p: { channelId: number; channelName: string }) {
  await fetchChannels()
  Notify.create({ type: 'info', message: `Nová pozvánka do #${p.channelName}` })
}

// handles incoming typing draft update from another user
async function onSocketTyping(p: { channelId: number; userId: number; draft: string }) {
  if (!me.value || p.userId === me.value.id) return
  if (!userById(p.userId)) await fetchUsers()
  if (p.draft) {
    const t = (state.typing[p.channelId] ??= {})
    t[p.userId] = p.draft
    scheduleRemoteTypingExpiry(p.channelId, p.userId)
  } else {
    clearRemoteTyping(p.channelId, p.userId)
  }
}

// opens websocket and subscribes to realtime chat events
function startRealtime() {
  const s = connectSocket()
  if (!s || s.hasListeners('message:new')) return
  s.on('message:new', (m: Message) => void onSocketMessage(m))
  s.on('user:status', (p: { userId: number; status: Status }) => void onSocketStatus(p))
  s.on('invite:new', (p: { channelId: number; channelName: string }) => void onSocketInvite(p))
  s.on('typing:update', (p: { channelId: number; userId: number; draft: string }) => void onSocketTyping(p))
  // reloads open channel after (re)connect so messages missed while disconnected appear
  s.on('connect', () => { if (state.activeChannelId) void fetchMessages(state.activeChannelId) })
}

// throttle and expiry state for typing updates
const TYPING_THROTTLE_MS = 500
const TYPING_TTL_MS = 5000
let lastTypingEmitAt = 0
let typingThrottleTimer: ReturnType<typeof setTimeout> | null = null
let pendingTypingPayload: { channelId: number; draft: string } | null = null
const remoteTypingTimers = new Map<string, ReturnType<typeof setTimeout>>()

// clears remote typing indicator and its expiry timer
function clearRemoteTyping(channelId: number, userId: number) {
  const key = `${channelId}:${userId}`
  const timer = remoteTypingTimers.get(key)
  if (timer) {
    clearTimeout(timer)
    remoteTypingTimers.delete(key)
  }
  const t = state.typing[channelId]
  if (t) delete t[userId]
}

// schedules automatic removal of remote typing indicator after inactivity
function scheduleRemoteTypingExpiry(channelId: number, userId: number) {
  const key = `${channelId}:${userId}`
  const prev = remoteTypingTimers.get(key)
  if (prev) clearTimeout(prev)
  const timer = setTimeout(() => {
    remoteTypingTimers.delete(key)
    const t = state.typing[channelId]
    if (t) delete t[userId]
  }, TYPING_TTL_MS)
  remoteTypingTimers.set(key, timer)
}

// clears all typing state and timers on logout
function clearAllTyping() {
  if (typingThrottleTimer) {
    clearTimeout(typingThrottleTimer)
    typingThrottleTimer = null
  }
  pendingTypingPayload = null
  for (const timer of remoteTypingTimers.values()) clearTimeout(timer)
  remoteTypingTimers.clear()
  for (const key of Object.keys(state.typing)) delete state.typing[Number(key)]
}

// emits typing update over websocket with 500ms throttle
function emitTypingThrottled(channelId: number, draft: string) {
  const s = getSocket()
  if (!s || !s.connected) return

  if (!draft) {
    if (typingThrottleTimer) {
      clearTimeout(typingThrottleTimer)
      typingThrottleTimer = null
    }
    pendingTypingPayload = null
    lastTypingEmitAt = Date.now()
    s.emit('typing:update', { channelId, draft: '' })
    return
  }

  const now = Date.now()
  const remaining = TYPING_THROTTLE_MS - (now - lastTypingEmitAt)
  if (remaining <= 0) {
    if (typingThrottleTimer) {
      clearTimeout(typingThrottleTimer)
      typingThrottleTimer = null
    }
    pendingTypingPayload = null
    lastTypingEmitAt = now
    s.emit('typing:update', { channelId, draft })
    return
  }

  pendingTypingPayload = { channelId, draft }
  if (!typingThrottleTimer) {
    typingThrottleTimer = setTimeout(() => {
      typingThrottleTimer = null
      const payload = pendingTypingPayload
      pendingTypingPayload = null
      if (!payload) return
      lastTypingEmitAt = Date.now()
      getSocket()?.emit('typing:update', payload)
    }, remaining)
  }
}

// updates local typing state and broadcasts throttled draft over websocket
function setTyping(draft: string) {
  const c = activeChannel.value
  if (!c || !me.value) return
  const t = (state.typing[c.id] ??= {})
  const effectiveDraft = draft && !draft.startsWith('/') ? draft : ''
  if (effectiveDraft) t[me.value.id] = effectiveDraft
  else delete t[me.value.id]

  if (me.value.status === 'offline' && effectiveDraft) return
  emitTypingThrottled(c.id, effectiveDraft)
}

// notification handler helpers
// requests browser desktop notification permission if not decided yet
const requestNotifyPermission = () => { if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); }
// shows desktop or quasar notification for incoming message when app is in background
function notify(m: Message) {
  const u = me.value
  // skips notification if user is logged out not online such as dnd or offline 
  // or if app window is currently visible in foreground
  if (!u || u.status !== 'online' || AppVisibility.appVisible) return
  const mentioned = m.mentions.includes(u.id)
  if (state.mentionsOnly && !mentioned) return
  const title = `${userById(m.authorId)?.nickName} • #${state.channels.find((c) => c.id === m.channelId)?.name}`
  const body = m.text.length > 80 ? m.text.slice(0, 80) + '…' : m.text
  if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body })
  else Notify.create({ message: title, caption: body, position: 'top-right' })
}

// stores incoming message updates channel activity and increments unread count for inactive channels
function addIncoming(m: Message, silent = false) {
  const c = state.channels.find((x) => x.id === m.channelId)
  if (!c || state.messages.some((x) => x.id === m.id)) return
  state.messages.push(m)
  c.lastActivityAt = m.createdAt
  if (c.id !== state.activeChannelId) state.unread[c.id] = (state.unread[c.id] ?? 0) + 1
  if (!silent) notify(m)
}

// background simulation of chat activity
let started = false


// initializes chat store and background timers
async function init() {
  if (started) return
  started = true
  await ensureSession()
  await fetchUsers()
  await fetchChannels()
  if (state.currentUserId) startRealtime()
  void pruneInactive()
  setInterval(() => void pruneInactive(), 60_000)
  // fake chat bot disabled now that real messages are sent through backend uncomment to enable again
  // setInterval(simulate, 15_000)
}

// exports reactive state and functions for components
export function useChat() {
  return {
    state,
    ui,
    me,
    activeChannel,
    sidebarChannels,
    discoverable,
    typingUsers,
    channelMessages,
    userById,
    daysLeft,
    isAdmin,
    register,
    login,
    logout,
    loadCurrentUser,
    fetchUsers,
    fetchChannels,
    fetchMessages,
    ensureSession,
    lastChannelRoute,
    setStatus,
    execute,
    acceptInvite,
    declineInvite,
    cancelMembership,
    quitChannel,
    setActive,
    setTyping,
    init,
    requestNotifyPermission,
  }
}
