import { useCallback, useEffect, useState } from 'react'
import { fetchServiceTimerStatus } from '../lib/api'
import type { ServiceTimerStatus } from '../realtime/queueWebSocket'
import { useQueueStore } from '../stores/queue'
import { useChannel } from './useRealtime'

/** Live service countdown of a user, driven by the server's expiry time. */
export function useServiceTimer(userId: string | null) {
  const [status, setStatus] = useState<ServiceTimerStatus | null>(null)
  const [endsAt, setEndsAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  // Reload when the ticket changes: check-in, check-out or a new position.
  const ticketKey = useQueueStore((state) =>
    state.activeTicket ? `${state.activeTicket.queueId}:${state.activeTicket.position}:${state.activeTicket.checkedIn}` : '',
  )

  const reload = useCallback(async () => {
    if (!userId) return
    try {
      const next = await fetchServiceTimerStatus(userId)
      setStatus(next)
      setNow(Date.now())
      // Count from "seconds left" so a wrong device clock cannot skew the timer.
      setEndsAt(next.isTimerRunning ? Date.now() + (next.remainingSeconds ?? 0) * 1000 : null)
    } catch {
      // The next event or ticket change retries.
    }
  }, [userId])

  useEffect(() => {
    void reload()
  }, [reload, ticketKey])

  useChannel(userId ? '/user/queue/countdown' : null, () => void reload())

  useEffect(() => {
    if (endsAt === null) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [endsAt])

  return {
    status,
    remainingSeconds: endsAt === null ? 0 : Math.max(0, Math.round((endsAt - now) / 1000)),
    isTimerRunning: endsAt !== null && endsAt > now,
    hasServiceTimer: status?.hasServiceTimer ?? false,
  }
}

export function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

export function getTimerColor(seconds: number): string {
  if (seconds <= 10) return 'text-red-500'
  if (seconds <= 60) return 'text-amber-500'
  return 'text-green-500'
}

export function getTimerBgColor(seconds: number): string {
  if (seconds <= 10) return 'bg-red-500/10 border-red-500/30'
  if (seconds <= 60) return 'bg-amber-500/10 border-amber-500/30'
  return 'bg-green-500/10 border-green-500/30'
}
