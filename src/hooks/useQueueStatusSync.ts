import { useEffect, useRef } from 'react'
import { queueWebSocket, type QueueStatusEvent, type QueueEntryEvent } from '../realtime/queueWebSocket'
import { useQueueStore } from '../stores/queue'

export function useQueueStatusSync(): void {
  const hydrateFromBackend = useQueueStore((state) => state.hydrateFromBackend)
  const hydrateTodayQueues = useQueueStore((state) => state.hydrateTodayQueues)
  const lastSyncRef = useRef<number>(0)

  useEffect(() => {
    const tokens = JSON.parse(localStorage.getItem('qin:tokens') || '{}')
    const userId = tokens?.userId
    if (!userId) return

    const handleSync = () => {
      // Debounce rapid changes
      const now = Date.now()
      if (now - lastSyncRef.current < 1000) return
      lastSyncRef.current = now

      if (typeof hydrateFromBackend === 'function') {
        hydrateFromBackend()
      }
      if (typeof hydrateTodayQueues === 'function') {
        hydrateTodayQueues()
      }
    }

    const handleStatusChange = (event: any) => {
      console.log('[QueueStatus] Status changed:', event)
      handleSync()
    }

    const handleEntryChange = (event: QueueEntryEvent) => {
      console.log('[QueueEntry] Entry changed:', event)
      handleSync()
    }

    queueWebSocket.connect(userId, {
      onQueueStatusChange: handleStatusChange,
      onQueueEntryChange: handleEntryChange,
    })

    return () => {
      queueWebSocket.disconnect()
    }
  }, [hydrateFromBackend, hydrateTodayQueues])
}