import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { fetchTotpCode } from '../lib/api'
import { joinUrl } from '../lib/utils'

const RETRY_SECONDS = 5

/** The queue's current entry code with its QR, replaced by the next one as soon as it runs out. */
export function useEntryCode(queueId: string, qrWidth = 400) {
  const [current, setCurrent] = useState<{ code: string; qr: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(0)
  // A clock time rather than a count, so a screen that slept shows no stale code when it wakes.
  const endsAt = useRef(0)
  const busy = useRef(false)

  const refresh = useCallback(async () => {
    if (!queueId || busy.current) return
    busy.current = true
    setLoading(true)
    let validFor = RETRY_SECONDS
    try {
      const { code, expiresIn } = await fetchTotpCode(queueId)
      const qr = await QRCode.toDataURL(joinUrl(code, queueId), {
        width: qrWidth,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
      })
      setCurrent({ code, qr })
      setError(null)
      validFor = Math.max(1, expiresIn)
    } catch (err) {
      setCurrent(null)
      setError(err instanceof Error ? err.message : 'Could not load the entry code. Please try again.')
    } finally {
      endsAt.current = Date.now() + validFor * 1000
      setSecondsLeft(validFor)
      setLoading(false)
      busy.current = false
    }
  }, [queueId, qrWidth])

  useEffect(() => {
    void refresh()
    const timer = setInterval(() => {
      if (busy.current) return
      const left = Math.max(0, Math.ceil((endsAt.current - Date.now()) / 1000))
      setSecondsLeft(left)
      if (left === 0) void refresh()
    }, 1000)
    return () => clearInterval(timer)
  }, [refresh])

  return { code: current?.code ?? '', qr: current?.qr ?? null, secondsLeft, loading, error, refresh }
}
