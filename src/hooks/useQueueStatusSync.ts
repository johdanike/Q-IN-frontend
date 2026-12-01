import { useEffect, useRef } from 'react'
import { queueWebSocket, type QueueStatusEvent, type QueueEntryEvent, type QueueOccupancyEvent, type QueueUserEvent } from '../realtime/queueWebSocket'
import { useQueueStore } from '../stores/queue'

export function useQueueStatusSync(queueId?: string): void {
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

    const handleStatusChange = (event: QueueStatusEvent) => {
      console.log('[QueueStatus] Status changed:', event)
      handleSync()
    }

    const handleOccupancyChange = (event: any) => {
      console.log('[QueueOccupancy] Occupancy changed:', event)
      handleSync()
    }

    const handleUserEvent = (event: any) => {
      console.log('[QueueUser] User event:', event)
      handleSync()
    }

    const handleEntryChange = (event: any) => {
      console.log('[QueueEntry] Entry changed:', event)
      handleSync()
    }

    queueWebSocket.connect(userId, {
      onQueueStatusChange: handleStatusChange,
      onQueueOccupancyChange: handleOccupancyChange,
      onQueueUserEvent: handleUserEvent,
      onQueueEntryChange: handleEntryChange,
    })

    // Subscribe to specific queue if provided
    if (queueId) {
      queueWebSocket.subscribeToQueue(queueId)
    }

    return () => {
      if (queueId) {
        queueWebSocket.unsubscribeFromQueue(queueId)
      }
      queueWebSocket.disconnect()
    }
  }, [hydrateFromBackend, hydrateTodayQueues, queueId])
}