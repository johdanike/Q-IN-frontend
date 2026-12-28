import { Button, Card, CardHeader } from '../../../components/ui'
import { useUiStore } from '../../../stores/ui'
import { useActiveSwaps, useSwapAction } from '../api'

/** Admin view of a queue's open swap requests, with the option to call one off. */
export function ActiveSwapsCard({ queueId }: { queueId: string }) {
  const notify = useUiStore((state) => state.notify)
  const { data: swaps = [] } = useActiveSwaps(queueId, true)
  const act = useSwapAction()
  if (!swaps.length) return null

  return (
    <Card>
      <CardHeader title="Open swap requests" description={`${swaps.length} waiting for an answer`} />
      <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
        {swaps.map((swap) => (
          <li key={swap.swapRequestId} className="flex items-center justify-between gap-2 px-5 py-2.5">
            <span className="min-w-0 text-[12.5px] text-slate-600 dark:text-slate-400">
              {swap.requesterName} (#{swap.requesterSlot}) ↔ {swap.targetUserName} (#{swap.targetSlot})
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={act.isPending}
              aria-label={`Cancel swap between ${swap.requesterName} and ${swap.targetUserName}`}
              onClick={() =>
                act.mutate(
                  { id: swap.swapRequestId, action: 'override' },
                  {
                    onSuccess: () => notify('Swap cancelled. Both people were told.'),
                    onError: (error) => notify(error.message, 'error'),
                  },
                )
              }
            >
              Cancel
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  )
}
