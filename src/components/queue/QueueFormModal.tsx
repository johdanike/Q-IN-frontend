import { useState, type FormEvent } from 'react'
import { hoursError } from '../../lib/queueHours'
import type { Queue } from '../../lib/types'
import { useQueueStore } from '../../stores/queue'
import { useUiStore } from '../../stores/ui'
import { Button, Input, Modal } from '../ui'

/** Creates a queue, or changes every setting of the one given. Mount it when it opens so it starts with fresh values. */
export function QueueFormModal({ queue, onClose }: { queue?: Queue; onClose: () => void }) {
  const addQueue = useQueueStore((state) => state.addQueue)
  const updateQueue = useQueueStore((state) => state.updateQueue)
  const notify = useUiStore((state) => state.notify)
  const [form, setForm] = useState({
    name: queue?.name ?? '',
    capacity: String(queue?.capacity ?? 20),
    recurring: queue?.recurring ?? false,
    service: String(queue ? (queue.serviceTimeMinutes || '') : 5),
    grace: String(queue ? (queue.gracePeriodMinutes ?? '') : 1),
    opensAt: queue?.opensAt ?? '',
    closesAt: queue?.closesAt ?? '',
  })
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const change = (patch: Partial<typeof form>) => {
    setError(null)
    setForm((old) => ({ ...old, ...patch }))
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    const wrong = hoursError(form.opensAt, form.closesAt)
    setError(wrong)
    if (wrong) return
    const settings = {
      name: form.name.trim() || queue?.name || 'General Queue',
      capacity: Number(form.capacity),
      recurring: form.recurring,
      serviceTimeMinutes: form.service ? Number(form.service) : undefined,
      gracePeriodMinutes: form.grace ? Number(form.grace) : undefined,
      opensAt: form.opensAt,
      closesAt: form.closesAt,
    }
    setSaving(true)
    try {
      await (queue ? updateQueue(queue.id, settings) : addQueue(settings))
      notify(queue ? 'Queue updated' : 'Queue created')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={queue ? 'Edit queue' : 'Create a queue'}
      description={
        queue
          ? 'People in line keep their place. A queue that repeats keeps these settings every day.'
          : "Create today's queue. A queue that repeats opens a fresh line each day with the same name."
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="queue-form" loading={saving}>
            {queue ? 'Save changes' : 'Create queue'}
          </Button>
        </>
      }
    >
      <form id="queue-form" onSubmit={submit} className="space-y-4">
        <Input
          label="Queue name"
          name="queue-name"
          placeholder="General Queue"
          maxLength={100}
          required={Boolean(queue)}
          value={form.name}
          onChange={(event) => change({ name: event.target.value })}
        />
        <Input
          label="Max capacity"
          name="queue-capacity"
          type="number"
          min={1}
          required
          value={form.capacity}
          onChange={(event) => change({ capacity: event.target.value })}
        />
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Service time (minutes)"
            name="queue-service-time"
            type="number"
            min={1}
            max={120}
            required={!queue}
            value={form.service}
            onChange={(event) => change({ service: event.target.value })}
          />
          <Input
            label="Grace period (minutes)"
            name="queue-grace-period"
            type="number"
            min={0}
            max={30}
            value={form.grace}
            onChange={(event) => change({ grace: event.target.value })}
          />
        </div>
        <div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Opens at (optional)"
              name="queue-opens-at"
              type="time"
              value={form.opensAt}
              onChange={(event) => change({ opensAt: event.target.value })}
            />
            <Input
              label="Closes at (optional)"
              name="queue-closes-at"
              type="time"
              value={form.closesAt}
              onChange={(event) => change({ closesAt: event.target.value })}
            />
          </div>
          <p className="mt-1.5 text-[12px] text-slate-500 dark:text-slate-400">
            Nigerian time. The queue opens and closes by itself, and a recurring queue keeps these hours every day.
          </p>
        </div>
        <label className="flex items-center gap-2.5 text-[13px] text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            name="queue-recurring"
            checked={form.recurring}
            onChange={(event) => change({ recurring: event.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-brand-600"
          />
          Use every day / frequently used (recurring daily)
        </label>
        {error ? (
          <p role="alert" className="text-[13px] font-medium text-rose-600 dark:text-rose-400">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  )
}
