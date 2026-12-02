import { Server, type Socket } from 'socket.io'
import type { Server as HttpServer } from 'node:http'
import { Secret } from '@adonisjs/core/helpers'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'

// websocket service built on socket io for real time chat events
class Ws {
  io: Server | null = null
  private booted = false
  private activeTyping = new Map<number, Set<number>>()

  // updates in memory map of channels where user is currently typing
  private updateTypingTrack(userId: number, channelId: number, isTyping: boolean) {
    if (isTyping) {
      let set = this.activeTyping.get(userId)
      if (!set) {
        set = new Set<number>()
        this.activeTyping.set(userId, set)
      }
      set.add(channelId)
      return
    }
    const set = this.activeTyping.get(userId)
    if (set) {
      set.delete(channelId)
      if (!set.size) this.activeTyping.delete(userId)
    }
  }

  // attaches socket io to adonis http server and authenticates sockets by access token
  boot(httpServer: HttpServer) {
    if (this.booted) return
    this.booted = true

    this.io = new Server(httpServer, {
      cors: { origin: true, credentials: true },
    })

    // verifies access token sent by client in handshake auth
    this.io.use(async (socket: Socket, next) => {
      try {
        const raw = socket.handshake.auth?.token
        if (!raw || typeof raw !== 'string') return next(new Error('unauthorized'))
        const token = await User.accessTokens.verify(new Secret(raw))
        if (!token) return next(new Error('unauthorized'))
        socket.data.userId = Number(token.tokenableId)
        next()
      } catch {
        next(new Error('unauthorized'))
      }
    })

    // each socket joins a personal room and subscribes to typing updates
    this.io.on('connection', (socket: Socket) => {
      const userId = Number(socket.data.userId)
      socket.join(Ws.userRoom(userId))

      // relays live typing draft to other members of the channel
      socket.on('typing:update', async (payload: { channelId?: unknown; draft?: unknown }) => {
        try {
          const channelId = Number(payload?.channelId)
          if (!Number.isInteger(channelId) || channelId <= 0) return

          const rawDraft = typeof payload?.draft === 'string' ? payload.draft : ''
          const draft = rawDraft.startsWith('/') ? '' : rawDraft.slice(0, 2000)

          const rows = await db
            .from('channel_users')
            .where('channel_id', channelId)
            .select('user_id')
          const memberIds = rows.map((r) => Number(r.user_id))
          if (!memberIds.includes(userId)) return

          this.updateTypingTrack(userId, channelId, draft.length > 0)
          const recipients = memberIds.filter((id) => id !== userId)
          this.emitToUsers(recipients, 'typing:update', { channelId, userId, draft })
        } catch {
          // ignores malformed typing event errors
        }
      })

      // clears active typing indicators when user disconnects all sockets
      socket.on('disconnect', async () => {
        try {
          const remaining = await this.io?.in(Ws.userRoom(userId)).fetchSockets()
          if (remaining && remaining.length > 0) return

          const channels = this.activeTyping.get(userId)
          if (!channels || !channels.size) return

          const channelIds = Array.from(channels)
          this.activeTyping.delete(userId)

          for (const channelId of channelIds) {
            const rows = await db
              .from('channel_users')
              .where('channel_id', channelId)
              .select('user_id')
            const recipients = rows.map((r) => Number(r.user_id)).filter((id) => id !== userId)
            this.emitToUsers(recipients, 'typing:update', { channelId, userId, draft: '' })
          }
        } catch {
          // ignores cleanup errors on disconnect
        }
      })
    })
  }

  // returns room name for a user
  static userRoom(userId: number) {
    return `user:${userId}`
  }

  // emits an event to all sockets of the given users
  emitToUsers(userIds: number[], event: string, payload: unknown) {
    if (!this.io || !userIds.length) return
    this.io.to(userIds.map((id) => Ws.userRoom(id))).emit(event, payload)
  }

  // emits an event to every connected socket
  emitToAll(event: string, payload: unknown) {
    if (!this.io) return
    this.io.emit(event, payload)
  }
}

export default new Ws()
