import { Client, type IMessage, type StompSubscription } from '@stomp/stompjs'
import SockJS from 'sockjs-client'
import { refreshAccessToken } from '../api/client'
import { tokenStorage } from '../auth/tokenStorage'
import { getOrCreateDeviceId } from '../lib/device'

export interface ServiceTimerStatus {
  hasServiceTimer: boolean
  serviceTimeMinutes: number | null
  gracePeriodMinutes: number | null
  totalAllowedMinutes: number | null
  remainingSeconds: number | null
  isTimerRunning: boolean
  isAtFront: boolean
  expiresAtEpochMillis: number | null
}

type Listener = (payload: unknown) => void

interface Channel {
  listeners: Set<Listener>
  subscription: StompSubscription | null
}

function wsUrl(): string {
  const configured = import.meta.env.VITE_WS_URL || `${import.meta.env.VITE_API_URL || window.location.origin}/ws`
  // SockJS connects over http(s) and upgrades by itself.
  return configured.replace(/\/$/, '').replace(/^ws/, 'http')
}

/** True when the JWT is expired, about to expire, or unreadable. */
function isExpiring(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number }
    return payload.exp !== undefined && payload.exp * 1000 < Date.now() + 30_000
  } catch {
    return true
  }
}

/**
 * The app's single STOMP connection. It opens with the first subscription,
 * re-subscribes every channel after a reconnect, and closes at sign-out.
 */
class RealtimeConnection {
  private client: Client | null = null
  private readonly channels = new Map<string, Channel>()
  private readonly statusListeners = new Set<(connected: boolean) => void>()

  get connected(): boolean {
    return this.client?.connected ?? false
  }

  /** Listen to a destination; the returned function stops listening. */
  subscribe<T>(destination: string, listener: (payload: T) => void): () => void {
    const handler = listener as Listener
    let channel = this.channels.get(destination)
    if (!channel) {
      channel = { listeners: new Set(), subscription: null }
      this.channels.set(destination, channel)
    }
    channel.listeners.add(handler)
    this.open()
    if (this.connected && !channel.subscription) this.attach(destination, channel)

    return () => {
      const current = this.channels.get(destination)
      if (!current?.listeners.delete(handler) || current.listeners.size > 0) return
      if (this.connected) current.subscription?.unsubscribe()
      this.channels.delete(destination)
    }
  }

  /** Called now and whenever the connection goes up or down. */
  onStatus(listener: (connected: boolean) => void): () => void {
    this.statusListeners.add(listener)
    listener(this.connected)
    return () => this.statusListeners.delete(listener)
  }

  async disconnect(): Promise<void> {
    const client = this.client
    this.client = null
    this.channels.clear()
    this.emitStatus(false)
    await client?.deactivate()
  }

  private open(): void {
    if (this.client || !(tokenStorage.getAccess() || tokenStorage.getRefresh())) return
    const client = new Client({
      webSocketFactory: () => new SockJS(wsUrl()) as unknown as WebSocket,
      reconnectDelay: 5_000,
      beforeConnect: async () => {
        let token = tokenStorage.getAccess()
        if (!token || isExpiring(token)) token = (await refreshAccessToken()) ?? token
        client.connectHeaders = { Authorization: `Bearer ${token ?? ''}`, 'X-Device-Id': getOrCreateDeviceId() }
      },
      onConnect: () => {
        if (this.client !== client) return
        this.channels.forEach((channel, destination) => this.attach(destination, channel))
        this.emitStatus(true)
      },
      onWebSocketClose: () => {
        if (this.client !== client) return
        this.channels.forEach((channel) => {
          channel.subscription = null
        })
        this.emitStatus(false)
      },
    })
    this.client = client
    client.activate()
  }

  private attach(destination: string, channel: Channel): void {
    channel.subscription = this.client!.subscribe(destination, (message: IMessage) => {
      let payload: unknown
      try {
        payload = JSON.parse(message.body)
      } catch {
        return
      }
      channel.listeners.forEach((listener) => listener(payload))
    })
  }

  private emitStatus(connected: boolean): void {
    this.statusListeners.forEach((listener) => listener(connected))
  }
}

export const realtime = new RealtimeConnection()
