import { useState } from 'react'
import { useQueueStore } from '../../stores/queue'
import { useUiStore } from '../../stores/ui'
import { Button } from '../ui'

/** Check in, finish and leave buttons for the signed-in user's current ticket. */
export function TicketActions({ inverse = false }: { inverse?: boolean }) {
  const ticket = useQueueStore((state) => state.activeTicket)
  const checkIn = useQueueStore((state) => state.checkIn)
  const checkOut = useQueueStore((state) => state.checkOut)
  const leaveQueue = useQueueStore((state) => state.leaveQueue)
  const notify = useUiStore((state) => state.notify)
  const [busy, setBusy] = useState(false)

  if (!ticket) return null

  const run = async (action: () => Promise<void>, done: string) => {
    setBusy(true)
    try {
      await action()
      notify(done)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Something went wrong. Try again.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const primary = inverse ? 'white' : 'primary'
  const secondary = inverse ? 'ghostInverse' : 'outline'

  // At the front, checking out completes the visit.
  if (ticket.checkedIn && ticket.position === 1) {
    return (
      <Button variant={primary} loading={busy} onClick={() => void run(checkOut, 'All done. Thanks for coming!')}>
        Finish and check out
      </Button>
    )
  }

  return (
    <>
      {ticket.checkedIn ? (
        <Button variant={secondary} disabled={busy} onClick={() => void run(checkOut, 'Check-in undone.')}>
          Undo check-in
        </Button>
      ) : (
        <Button variant={primary} loading={busy} onClick={() => void run(checkIn, 'You are checked in.')}>
          Check in
        </Button>
      )}
      <Button variant={secondary} disabled={busy} onClick={() => void run(leaveQueue, 'You left the queue.')}>
        Leave queue
      </Button>
    </>
  )
}
