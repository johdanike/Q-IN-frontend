import { Badge, Card, CardHeader } from '../../../components/ui'
import { formatDate, formatTime } from '../../../lib/utils'
import { useAuthStore } from '../../../stores/auth'
import { useSwapHistory } from '../api'
import type { SwapRequest, SwapStatus } from '../types'

const STATUS: Record<SwapStatus, { label: string; tone: 'success' | 'warning' | 'neutral' | 'danger' }> = {
  PENDING: { label: 'Waiting', tone: 'warning' },
  ACCEPTED: { label: 'Swapped', tone: 'success' },
  REJECTED: { label: 'Declined', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
}

function describe(swap: SwapRequest, mine: boolean): string {
  const from = mine ? swap.requesterSlot : swap.targetSlot
  const to = mine ? swap.targetSlot : swap.requesterSlot
  return swap.status === 'ACCEPTED' ? `You moved from #${from} to #${to}` : `Your #${from} for their #${to}`
}

export function SwapHistory() {
  const userId = useAuthStore((state) => state.user?.id)
  const { data: swaps = [] } = useSwapHistory()
  if (!swaps.length) return null

  return (
    <Card>
      <CardHeader title="Swap requests" description="Sent and received" />
      <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
        {swaps.map((swap) => {
          const mine = swap.requesterId === userId
          return (
            <li key={swap.swapRequestId} className="flex items-center justify-between gap-3 px-5 py-3.5">
              <div className="min-w-0">
                <p className="truncate text-[13.5px] font-medium text-slate-900 dark:text-white">
                  {mine ? `You asked ${swap.targetUserName}` : `${swap.requesterName} asked you`}
                </p>
                <p className="text-[12px] text-slate-500 dark:text-slate-400">
                  {describe(swap, mine)} · {formatDate(swap.createdAt)} at {formatTime(swap.createdAt)}
                </p>
              </div>
              <Badge tone={STATUS[swap.status].tone}>{STATUS[swap.status].label}</Badge>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
