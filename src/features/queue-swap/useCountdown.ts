import { useEffect, useState } from 'react'

/** Time left until `iso`, ticking every second. */
export function useCountdown(iso: string): { expired: boolean; label: string } {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 1000))
  return { expired: seconds === 0, label: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` }
}
