import { useEffect, useRef } from 'react'
import { queueWebSocket, type QueueStatusEvent } from '../realtime/queueWebSocket'
import { useQueueStore } from '../stores/queue'

export function useQueueStatusSync(): void {
  const hydrateFromBackend = useQueueStore((state) => state.hydrateFromBackend)
  const hydrateTodayQueues = useQueueStore((state) => state.hydrateTodayQueues)
  const lastSyncRef = useRef<number>(0)

  useEffect(() => {
    const tokens = useQueueStore.getState()
    // We need access to tokens - check if authenticated
    const tokens = JSON.parse(localStorage.getItem('qin:tokens') || '{}')
    const userId = tokens?.userId
    if (!userId) return

    const handleStatusChange = (event: any) => {
      // Debounce rapid status changes
      const now = Date.now()
      if (now - lastSyncRef.current < 1000) return
      lastSyncRef.current = now

      console.log('[QueueStatus] Status changed:', event)
      // Trigger hydration to sync queue state
      if (typeof hydrateFromBackend === 'function') {
        hydrateFromBackend()
      }
      if (typeof hydrateTodayQueues === 'function') {
        hydrateTodayQueues()
      }
    }

    queueWebSocket.connect(userId, {
      onQueueStatusChange: handleStatusChange,
    })

    return () => {
      queueWebSocket.disconnect()
    }
  }, [hydrateFromBackend, hydrateTodayQueues])
}