import { Button } from '../../../components/ui'
import { useQueueStore } from '../../../stores/queue'
import { useUiStore } from '../../../stores/ui'
import { useIncomingSwaps, useSwapAction, useSwapUpdates } from '../api'
import type { SwapRequest } from '../types'
import { useCountdown } from '../useCountdown'

/** Shown on every page while someone waits for this person's answer. */
export function IncomingSwapBanner() {
  const inQueue = useQueueStore((state) => state.activeTicket !== null)
  useSwapUpdates()
  const { data: swaps = [] } = useIncomingSwaps(inQueue)
  if (!inQueue || !swaps.length) return null
  // The one that runs out first.
  const swap = swaps[swaps.length - 1]
  return <Banner key={swap.swapRequestId} swap={swap} others={swaps.length - 1} />
}

function Banner({ swap, others }: { swap: SwapRequest; others: number }) {
  const notify = useUiStore((state) => state.notify)
  const act = useSwapAction()
  const { expired, label } = useCountdown(swap.expiresAt)
  if (expired) return null

  const answer = (action: 'confirm' | 'reject') =>
    act.mutate(
      { id: swap.swapRequestId, action },
      {
        onSuccess: (result) =>
          notify(action === 'confirm' ? `Places swapped. You are now #${result.targetNewSlot}.` : 'Swap declined.'),
        onError: (error) => notify(error.message, 'error'),
      },
    )

  return (
    <div className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2" role="alert">
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 shadow-lg dark:border-amber-500/40 dark:bg-slate-900">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-semibold text-slate-900 dark:text-white">Swap request</h3>
          <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{label} left to answer</span>
        </div>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          {swap.requesterName} is #{swap.requesterSlot} and wants your place, #{swap.targetSlot}. If you accept, you
          become #{swap.requesterSlot}.
        </p>
        <div className="mt-3 flex items-center gap-2">
          <Button size="sm" disabled={act.isPending} onClick={() => answer('confirm')}>
            Confirm
          </Button>
          <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => answer('reject')}>
            Reject
          </Button>
          {others ? <span className="text-xs text-slate-500 dark:text-slate-400">{others} more waiting</span> : null}
        </div>
      </div>
    </div>
  )
}
