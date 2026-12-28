import { create } from 'zustand'
import type { AppNotification } from '../lib/types'
import { debouncedSaveJSON, loadJSON, loadRecords, saveJSON } from '../lib/persist'
import { uid } from '../lib/utils'
import {
  fetchNotifications,
  loadTokens,
  markAllNotificationsRead,
  markNotificationRead,
  type BackendNotification,
} from '../lib/api'

const KEY = 'qin:notifications'
const PREFS_KEY = 'qin:prefs'
const MAX_ITEMS = 60
/** Notes made in this browser, such as "Could not close queue"; the server does not know them. */
const LOCAL_PREFIX = 'ntf_'

export interface NotificationPrefs {
  queue: boolean
  admin: boolean
}

const DEFAULT_PREFS: NotificationPrefs = { queue: true, admin: true }

interface NotificationState {
  items: AppNotification[]
  prefs: NotificationPrefs
  setPref: (key: keyof NotificationPrefs, value: boolean) => void
  /** Load the inbox from the server, keeping notes made in this browser. */
  sync: () => Promise<void>
  /** Add one notification pushed by the server. */
  receive: (notification: BackendNotification) => void
  markRead: (id: string) => void
  markAllRead: () => void
  push: (title: string, message: string, type?: AppNotification['type']) => void
}

function toItem(raw: BackendNotification): AppNotification {
  const type = raw.type ?? ''
  const id = raw.relatedEntityId
  return {
    id: raw.id,
    title: raw.title,
    message: raw.message,
    type: /^(ADMIN|COHORT|USER)_/.test(type) ? 'ADMIN' : type.startsWith('QUEUE_') ? 'QUEUE' : 'SYSTEM',
    read: raw.read,
    createdAt: raw.createdAt,
    link:
      id && (raw.relatedEntityType === 'QUEUE' || raw.relatedEntityType === 'SWAP')
        ? `/app/queues/${id}`
        : id && raw.relatedEntityType === 'CHAT'
          ? `/app/chat/${id}`
          : undefined,
  }
}

const isLocal = (item: AppNotification) => item.id.startsWith(LOCAL_PREFIX)

function save(items: AppNotification[]): { items: AppNotification[] } {
  const next = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, MAX_ITEMS)
  debouncedSaveJSON(KEY, next)
  return { items: next }
}

export const useNotificationStore = create<NotificationState>((set) => ({
  items: loadRecords<AppNotification>(loadJSON<unknown>(KEY, []), ['id', 'title', 'message', 'createdAt']),
  prefs: { ...DEFAULT_PREFS, ...loadJSON<Partial<NotificationPrefs>>(PREFS_KEY, {}) },

  setPref: (key, value) =>
    set((state) => {
      const prefs = { ...state.prefs, [key]: value }
      saveJSON(PREFS_KEY, prefs)
      return { prefs }
    }),

  sync: async () => {
    if (!loadTokens()) return
    try {
      const incoming = (await fetchNotifications()).map(toItem)
      set((state) => save([...incoming, ...state.items.filter(isLocal)]))
    } catch {
      // Keep what we have; the next sync retries.
    }
  },

  receive: (notification) =>
    set((state) => save([toItem(notification), ...state.items.filter((item) => item.id !== notification.id)])),

  markRead: (id) => {
    set((state) => save(state.items.map((item) => (item.id === id ? { ...item, read: true } : item))))
    // If this fails the next sync shows the item as unread again.
    if (!id.startsWith(LOCAL_PREFIX)) void markNotificationRead(id).catch(() => {})
  },

  markAllRead: () => {
    set((state) => save(state.items.map((item) => ({ ...item, read: true }))))
    void markAllNotificationsRead().catch(() => {})
  },

  push: (title, message, type = 'QUEUE') =>
    set((state) =>
      save([
        { id: uid('ntf'), title, message, type, read: false, createdAt: new Date().toISOString() },
        ...state.items,
      ]),
    ),
}))

/** Items the user has not switched off in Settings. */
export function visibleNotifications(items: AppNotification[], prefs: NotificationPrefs): AppNotification[] {
  return items.filter((item) => (item.type === 'QUEUE' ? prefs.queue : item.type === 'ADMIN' ? prefs.admin : true))
}
