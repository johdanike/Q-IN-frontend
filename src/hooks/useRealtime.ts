import { useEffect, useRef, useState } from 'react'
import { realtime } from '../realtime/queueWebSocket'

/** Subscribe to a live channel while mounted. Pass null to stay unsubscribed. */
export function useChannel<T>(destination: string | null, onMessage: (payload: T) => void): void {
  const handler = useRef(onMessage)
  useEffect(() => {
    handler.current = onMessage
  })
  useEffect(() => {
    if (!destination) return
    return realtime.subscribe<T>(destination, (payload) => handler.current(payload))
  }, [destination])
}

export function useRealtimeStatus(): boolean {
  const [connected, setConnected] = useState(realtime.connected)
  useEffect(() => {
    const stop = realtime.onStatus(setConnected)
    return () => {
      stop()
    }
  }, [])
  return connected
}
