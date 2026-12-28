import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Button } from '../components/ui'
import { EntryCode } from '../components/EntryCode'
import { IconExpand } from '../components/icons'
import { useEntryCode } from '../hooks/useEntryCode'
import { fetchQueueById } from '../lib/api'

/** Only the code and its QR, for a screen at the entrance. Always light, so phones scan it easily. */
export function QueueDisplayPage() {
  const { queueId = '' } = useParams<{ queueId: string }>()
  const { code, qr, secondsLeft, error } = useEntryCode(queueId, 1000)
  const { data: queue } = useQuery({
    queryKey: ['queue-display', queueId],
    queryFn: () => fetchQueueById(queueId),
    refetchInterval: 15000,
  })
  const [fullScreen, setFullScreen] = useState(false)
  const closed = queue?.isOpen === false

  useEffect(() => {
    const update = () => setFullScreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])

  useKeepScreenOn()

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-[2.5vmin] bg-white p-[4vmin] text-center text-slate-900">
      <h1 className="max-w-full break-words font-display text-[clamp(1.5rem,5.5vmin,4rem)] font-bold leading-tight">
        {queue?.name ?? 'Join the queue'}
      </h1>

      {closed ? (
        <p role="status" className="text-[clamp(1.1rem,4vmin,2.5rem)] font-semibold text-slate-600">
          This queue is closed right now.
        </p>
      ) : (
        <div className="flex max-w-full flex-col items-center justify-center gap-[3vmin] landscape:flex-row landscape:gap-[7vmin]">
          {qr ? (
            <img src={qr} alt="QR code to join this queue" className="aspect-square w-[min(84vw,52dvh)] landscape:w-[min(45vw,68dvh)]" />
          ) : (
            <div className="flex aspect-square w-[min(84vw,52dvh)] items-center justify-center rounded-3xl border-2 border-dashed border-slate-300 p-6 text-slate-600 landscape:w-[min(45vw,68dvh)]">
              <p role="status">{error ? `${error} Trying again…` : 'Loading the code…'}</p>
            </div>
          )}

          {code ? (
            <div className="min-w-0">
              <p className="text-[clamp(0.95rem,3vmin,2rem)] text-slate-600">Scan, or enter this code at</p>
              <p className="break-all text-[clamp(1rem,3.4vmin,2.25rem)] font-semibold">{window.location.host}/join</p>
              <EntryCode code={code} className="my-[2.5vmin] text-[clamp(3.25rem,14vmin,10rem)] text-brand-700" />
              <p className="text-[clamp(0.85rem,2.6vmin,1.6rem)] tabular-nums text-slate-600">New code in {secondsLeft}s</p>
            </div>
          ) : null}
        </div>
      )}

      {/* iPhones have no full-screen mode for pages, so there the button would do nothing. */}
      {!fullScreen && document.fullscreenEnabled ? (
        <Button
          variant="outline"
          className="dark:border-slate-300 dark:bg-white dark:text-slate-700 dark:hover:bg-slate-50"
          leftIcon={<IconExpand className="h-4 w-4" />}
          onClick={() => void document.documentElement.requestFullscreen().catch(() => {})}
        >
          Full screen
        </Button>
      ) : null}
    </div>
  )
}

/** Stops the screen from dimming while this page shows, where the browser allows it. */
function useKeepScreenOn() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    let left = false
    const keep = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await navigator.wakeLock?.request('screen')
        if (left) void next?.release()
        else lock = next
      } catch {
        // Refused, for example on low battery: the screen just follows its usual settings.
      }
    }
    void keep()
    // Browsers drop the lock whenever the page is hidden.
    document.addEventListener('visibilitychange', keep)
    return () => {
      left = true
      document.removeEventListener('visibilitychange', keep)
      void lock?.release()
    }
  }, [])
}
