import { useCallback, useEffect, useRef } from 'react'
import { useQueueStore } from '../stores/queue'
import { useNotificationStore } from '../stores/notifications'
import type { BackendNotification } from '../lib/api'
import { useChannel, useRealtimeStatus } from './useRealtime'

const POLL_MS = 15_000

/** Keeps queues, the user's ticket and notifications current while the app shell is open. */
export function useQueueStatusSync(queueId?: string): void {
  const refresh = useQueueStore((state) => state.refresh)
  const loadEntries = useQueueStore((state) => state.loadEntries)
  const activeQueueId = useQueueStore((state) => state.activeTicket?.queueId)
  const syncNotifications = useNotificationStore((state) => state.sync)
  const receive = useNotificationStore((state) => state.receive)
  const connected = useRealtimeStatus()
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const syncNow = useCallback(async () => {
    await refresh()
    if (queueId) await loadEntries(queueId)
  }, [refresh, loadEntries, queueId])

  // One action on the server sends several events, so collapse them into one refresh.
  const syncSoon = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void syncNow(), 250)
  }, [syncNow])

  useEffect(() => {
    const everything = () => {
      void syncNow()
      void syncNotifications()
    }
    everything()
    window.addEventListener('focus', everything)
    const id = window.setInterval(everything, POLL_MS)
    return () => {
      window.removeEventListener('focus', everything)
      window.clearInterval(id)
      if (timer.current) clearTimeout(timer.current)
    }
    // `connected` re-runs this after a reconnect to catch up on missed events.
  }, [syncNow, syncNotifications, connected])

  useChannel<BackendNotification>('/user/queue/notifications', receive)
  useChannel('/user/queue/position', syncSoon)
  useChannel('/user/queue/ticket', syncSoon)

  const watched = queueId ?? activeQueueId
  useChannel(watched ? `/topic/queue/${watched}/status` : null, syncSoon)
  useChannel(watched ? `/topic/queue/${watched}/occupancy` : null, syncSoon)
  useChannel(watched ? `/topic/queue/${watched}/events` : null, syncSoon)
}
