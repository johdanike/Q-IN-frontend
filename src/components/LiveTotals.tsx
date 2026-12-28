import { useEffect, useState } from 'react'
import { fetchPublicSummary } from '../lib/api'
import { cn } from '../lib/utils'

const REFRESH_MS = 30_000

/** Today's real totals, shown to people who have not signed in. */
export function LiveTotals({ inverse = false }: { inverse?: boolean }) {
  const [totals, setTotals] = useState<Awaited<ReturnType<typeof fetchPublicSummary>> | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    const load = () =>
      fetchPublicSummary()
        .then((data) => {
          if (cancelled) return
          setTotals(data)
          setFailed(false)
        })
        .catch(() => {
          if (!cancelled) setFailed(true)
        })
    void load()
    const id = window.setInterval(() => void load(), REFRESH_MS)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [])

  const muted = inverse ? 'text-white/70' : 'text-slate-500 dark:text-slate-400'
  const strong = inverse ? 'text-white' : 'text-slate-900 dark:text-white'
  // Never leave old numbers up as if they were current.
  const shown = failed ? null : totals

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className={cn('font-display text-[15px] font-semibold', strong)}>Q-In today</p>
        <span className={cn('inline-flex items-center gap-1.5 text-[11.5px] font-medium', muted)}>
          <span className={cn('h-1.5 w-1.5 rounded-full', shown ? 'bg-emerald-400' : 'bg-slate-400')} />
          {shown ? 'Live' : failed ? 'Unavailable' : 'Connecting…'}
        </span>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-3">
        {[
          { label: 'Open queues', value: shown?.openQueues },
          { label: 'Waiting now', value: shown?.waiting },
          { label: 'Served today', value: shown?.served },
        ].map((item) => (
          <div key={item.label} className="flex flex-col-reverse">
            <dt className={cn('mt-0.5 text-[11.5px]', muted)}>{item.label}</dt>
            <dd className={cn('font-display text-2xl font-semibold tabular-nums', strong)}>{item.value ?? '–'}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
