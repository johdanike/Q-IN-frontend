import { useMemo, useState } from 'react'
import { OutgoingSwapBadge } from '../../features/queue-swap/components/OutgoingSwapBadge'
import { SwapRequestModal } from '../../features/queue-swap/components/SwapRequestModal'
import { useOutgoingSwaps } from '../../features/queue-swap/api'
import { useAuthStore } from '../../stores/auth'
import { positionOf, useQueueStore } from '../../stores/queue'

interface QueueRow {
  id: string
  queueId: string
  queueName: string
  position: number
  checkedIn: boolean
  userId: string
  userName: string
}

export default function DashboardPage() {
  const user = useAuthStore((state) => state.user)
  const queues = useQueueStore((state) => state.queues)
  const activeTicket = useQueueStore((state) => state.activeTicket)
  const [swapModal, setSwapModal] = useState<{
    targetUserId: string
    targetUserName: string
    targetSlot: number
    currentUserSlot: number
    open: boolean
  } | null>(null)

  const { data: outgoingSwaps } = useOutgoingSwaps()

  const currentUserId = user?.id ?? ''
  const activeQueue = useMemo(
    () => (activeTicket ? queues.find((q) => q.id === activeTicket.queueId) : undefined),
    [queues, activeTicket],
  )

  const currentUserSlot =
    activeQueue && activeTicket ? positionOf(activeQueue, activeTicket.entryId) : 0

  const currentUserEntry = activeQueue?.entries.find((e) => e.id === activeTicket?.entryId)
  const isInQueue = Boolean(activeTicket && activeQueue && currentUserSlot > 0)
  const isCheckedIn = Boolean(currentUserEntry?.checkedIn)

  const rows = useMemo<QueueRow[]>(() => {
    const allRows: QueueRow[] = []
    queues.forEach((q) => {
      const waitingEntries = q.entries.filter((e) => e.status === 'WAITING')
      waitingEntries.forEach((entry, idx) => {
        allRows.push({
          id: entry.id,
          queueId: q.id,
          queueName: q.name,
          position: idx + 1,
          checkedIn: Boolean(entry.checkedIn),
          userId: entry.userId ?? entry.id,
          userName: entry.name,
        })
      })
    })
    return allRows
  }, [queues])

  const pendingOutgoing = useMemo(
    () => (outgoingSwaps ?? []).filter((s) => s.status === 'PENDING'),
    [outgoingSwaps],
  )

  const canRequestSwap = isInQueue && !isCheckedIn

  const hasPendingSwapWith = (targetUserId: string) =>
    pendingOutgoing.some((s) => s.targetUserId === targetUserId)

  const handleRequestSwap = (target: QueueRow) => {
    if (
      !canRequestSwap ||
      target.queueId !== activeTicket?.queueId ||
      target.userId === currentUserId ||
      target.checkedIn ||
      hasPendingSwapWith(target.userId)
    ) {
      return
    }

    setSwapModal({
      targetUserId: target.userId,
      targetUserName: target.userName,
      targetSlot: target.position,
      currentUserSlot,
      open: true,
    })
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Dashboard</h1>
            <p className="text-slate-500 dark:text-slate-400">Your queues and swap requests</p>
          </div>
          {pendingOutgoing.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {pendingOutgoing.map((swap) => (
                <OutgoingSwapBadge key={swap.id} swap={swap} />
              ))}
            </div>
          ) : null}
        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {rows.map((row) => {
            const isSameQueue = row.queueId === activeTicket?.queueId
            const isSelf = row.userId === currentUserId || row.id === activeTicket?.entryId
            const pendingWithTarget = hasPendingSwapWith(row.userId)
            const showSwapButton = canRequestSwap && isSameQueue && !isSelf && !row.checkedIn

            return (
              <div
                key={`${row.queueId}-${row.id}`}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-semibold text-slate-900 dark:text-white">{row.queueName}</h3>
                  <span
                    className={`rounded px-2 py-0.5 text-xs font-medium ${
                      row.checkedIn
                        ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {row.checkedIn ? 'Checked In' : 'Waiting'}
                  </span>
                </div>
                <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
                  Position #{row.position}
                  {isSelf ? ' (You)' : ''}
                </p>
                {showSwapButton ? (
                  <button
                    type="button"
                    disabled={pendingWithTarget}
                    onClick={() => handleRequestSwap(row)}
                    className="w-full rounded-lg border border-brand-200 px-4 py-2 text-sm font-medium text-brand-600 transition-colors hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-brand-500/30 dark:text-brand-400 dark:hover:bg-brand-900/20"
                  >
                    {pendingWithTarget ? 'Swap Request Pending' : `Request Swap with ${row.userName}`}
                  </button>
                ) : null}
              </div>
            )
          })}
        </div>
      </div>

      {swapModal ? (
        <SwapRequestModal
          open={swapModal.open}
          targetUserId={swapModal.targetUserId}
          targetUserName={swapModal.targetUserName}
          targetSlot={swapModal.targetSlot}
          currentUserSlot={swapModal.currentUserSlot}
          onClose={() => setSwapModal(null)}
        />
      ) : null}
    </div>
  )
}