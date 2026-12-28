import { useState } from 'react'
import { Button, Modal } from '../../../components/ui'
import { useUiStore } from '../../../stores/ui'
import { useCreateSwap } from '../api'

interface SwapRequestModalProps {
  targetUserId: string
  targetUserName: string
  targetSlot: number
  currentUserSlot: number
  onClose: () => void
  open: boolean
}

export function SwapRequestModal({
  targetUserId,
  targetUserName,
  targetSlot,
  currentUserSlot,
  onClose,
  open,
}: SwapRequestModalProps) {
  const createSwap = useCreateSwap()
  const notify = useUiStore((state) => state.notify)
  const [error, setError] = useState<string | null>(null)

  const submit = () => {
    setError(null)
    createSwap.mutate(targetUserId, {
      onSuccess: () => {
        notify(`Request sent to ${targetUserName}.`)
        onClose()
      },
      onError: (err) => setError(err.message),
    })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Swap places"
      description={`${targetUserName} has 10 minutes to answer.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={createSwap.isPending}>
            Send request
          </Button>
        </>
      }
    >
      <p className="text-[13.5px] text-slate-600 dark:text-slate-300">
        If they accept, you move from #{currentUserSlot} to #{targetSlot} and {targetUserName} takes #{currentUserSlot}.
      </p>
      {error ? <p className="mt-3 text-[13px] font-medium text-rose-600 dark:text-rose-400">{error}</p> : null}
    </Modal>
  )
}
