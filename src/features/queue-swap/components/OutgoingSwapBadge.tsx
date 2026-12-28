import { useUiStore } from '../../../stores/ui'
import { useSwapAction } from '../api'
import type { SwapRequest } from '../types'
import { useCountdown } from '../useCountdown'

export function OutgoingSwapBadge({ swap }: { swap: SwapRequest }) {
  const act = useSwapAction()
  const notify = useUiStore((state) => state.notify)
  const { expired, label } = useCountdown(swap.expiresAt)
  if (expired) return null

  return (
    <div className="flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 dark:border-amber-500/40 dark:bg-amber-900/30 dark:text-amber-200">
      <span>
        Waiting for {swap.targetUserName} (#{swap.requesterSlot} ↔ #{swap.targetSlot}) ·{' '}
        <span className="tabular-nums">{label}</span>
      </span>
      <button
        type="button"
        disabled={act.isPending}
        onClick={() =>
          act.mutate(
            { id: swap.swapRequestId, action: 'cancel' },
            {
              onSuccess: () => notify('Swap request cancelled.'),
              onError: (error) => notify(error.message, 'error'),
            },
          )
        }
        className="font-semibold text-rose-600 hover:text-rose-700 disabled:opacity-50 dark:text-rose-400"
      >
        Cancel
      </button>
    </div>
  )
}
