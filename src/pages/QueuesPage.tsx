import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { PageHeader } from '../components/PageHeader'
import { QueueCard } from '../components/QueueCard'
import { Badge, Button, Card, EmptyState, Input, Modal } from '../components/ui'
import { IconPlus, IconQueue, IconSearch } from '../components/icons'
import { useAuthStore } from '../stores/auth'
import { todayISO, useQueueStore } from '../stores/queue'
import { SwapHistory } from '../features/queue-swap/components/SwapHistory'
import { fetchMyHistory, type QueueRecord } from '../lib/api'
import { OUTCOMES } from '../lib/outcomes'
import { useUiStore } from '../stores/ui'
import { cn, formatDate, formatTime } from '../lib/utils'
import { hoursError } from '../lib/queueHours'

type Tab = 'all' | 'open' | 'joined' | 'history'

export function QueuesPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const queues = useQueueStore((state) => state.queues)
  const activeTicket = useQueueStore((state) => state.activeTicket)
  const addQueue = useQueueStore((state) => state.addQueue)
  const user = useAuthStore((state) => state.user)
  const notify = useUiStore((state) => state.notify)

  const q = params.get('q') ?? ''
  const tab = (params.get('tab') as Tab | null) ?? 'all'

  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState({
    name: '',
    capacity: '20',
    recurring: false,
    serviceTimeMinutes: 5,
    gracePeriodMinutes: 1,
    opensAt: '',
    closesAt: '',
  })
  const [creating, setCreating] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const canManage = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN'
  const today = todayISO()
  const [history, setHistory] = useState<QueueRecord[]>([])

  // Reload when the user's ticket changes: that is when a visit ends.
  const ticketQueueId = activeTicket?.queueId
  useEffect(() => {
    fetchMyHistory()
      .then(setHistory)
      .catch(() => {})
  }, [ticketQueueId])

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (!value || value === 'all') next.delete(key)
    else next.set(key, value)
    setParams(next, { replace: true })
  }

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return queues.filter((queue) => {
      const matchesSearch =
        !needle || queue.name.toLowerCase().includes(needle) || (queue.queueDate ?? '').includes(needle)
      const isJoined = activeTicket?.queueId === queue.id
      const isOpenToday = Boolean(queue.isOpen) && (!queue.queueDate || queue.queueDate === today)

      const matchesTab = tab === 'open' ? isOpenToday : tab === 'joined' ? isJoined : true
      return matchesSearch && matchesTab
    })
  }, [queues, q, tab, activeTicket, today])

  const submitQueue = async (event: React.FormEvent) => {
    event.preventDefault()
    if (creating) return
    const wrongHours = hoursError(form.opensAt, form.closesAt)
    if (wrongHours) return setFormError(wrongHours)
    setCreating(true)
    const name = form.name.trim() || 'General Queue'
    const capacity = Math.max(1, Number(form.capacity) || 20)
    const serviceTimeMinutes = Math.max(1, Number(form.serviceTimeMinutes) || 5)
    const gracePeriodMinutes = Math.max(0, Number(form.gracePeriodMinutes) || 0)
    setFormError(null)
    try {
      await addQueue({
        name,
        capacity,
        recurring: form.recurring,
        serviceTimeMinutes,
        gracePeriodMinutes,
        opensAt: form.opensAt,
        closesAt: form.closesAt,
      })
      notify('Queue created', 'success')
      setModalOpen(false)
      setForm({ name: '', capacity: '20', recurring: false, serviceTimeMinutes: 5, gracePeriodMinutes: 1, opensAt: '', closesAt: '' })
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Failed to create queue')
    } finally {
      setCreating(false)
    }
  }

  const tabs: Array<{ id: Tab; label: string; count: number }> = [
    { id: 'all', label: 'All', count: queues.length },
    {
      id: 'open',
      label: "Today's open",
      count: queues.filter((queue) => queue.isOpen && (!queue.queueDate || queue.queueDate === today)).length,
    },
    { id: 'joined', label: 'Joined', count: activeTicket ? 1 : 0 },
    { id: 'history', label: 'My history', count: history.length },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Queues"
        description="Join today's active queues or manage recurring daily queues."
        actions={
          canManage ? (
            <Button leftIcon={<IconPlus className="h-4 w-4" />} onClick={() => setModalOpen(true)}>
              New queue
            </Button>
          ) : (
            <Button leftIcon={<IconQueue className="h-4 w-4" />} onClick={() => navigate('/join')}>
              Join with code
            </Button>
          )
        }
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => update('tab', item.id === 'all' ? '' : item.id)}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-medium transition-colors',
                tab === item.id
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-800 dark:hover:bg-slate-800',
              )}
            >
              {item.label}
              <span
                className={cn(
                  'rounded-md px-1.5 py-0.5 text-[10px] font-semibold',
                  tab === item.id
                    ? 'bg-white/15 text-white dark:bg-slate-900/10 dark:text-slate-700'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
                )}
              >
                {item.count}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(event) => update('q', event.target.value)}
              placeholder="Search queues…"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-[13px] text-slate-700 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10 sm:w-64 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              aria-label="Search queues"
            />
          </div>
        </div>
      </div>

      {tab === 'history' ? (
        <div className="space-y-4">
          <HistoryList records={history} />
          <SwapHistory />
        </div>
      ) : filtered.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((queue) => (
            <QueueCard
              key={queue.id}
              queue={queue}
              joined={activeTicket?.queueId === queue.id}
              userId={user?.id ?? ''}
            />
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<IconQueue className="h-5 w-5" />}
            title="No queues found"
            description={canManage ? 'Try a different search or create a new queue.' : 'No queue matches right now. Check back shortly.'}
            action={
              <Button variant="outline" size="sm" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
                Clear filters
              </Button>
            }
          />
        </Card>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create a queue"
        description="Create today's queue instance. Recurring queues create a fresh open instance each day with the same name."
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submitQueue} loading={creating}>
              Create queue
            </Button>
          </>
        }
      >
        <form onSubmit={submitQueue} className="space-y-4">
          <Input
            label="Queue name"
            name="queue-name"
            placeholder="General Queue"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
          <Input
            label="Max capacity"
            name="queue-capacity"
            type="number"
            min={1}
            value={form.capacity}
            onChange={(event) => setForm({ ...form, capacity: event.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Service time (minutes)"
              name="queue-service-time"
              type="number"
              min={1}
              max={120}
              value={form.serviceTimeMinutes}
              onChange={(event) =>
                setForm({ ...form, serviceTimeMinutes: Math.max(1, Number(event.target.value) || 1) })
              }
            />
            <Input
              label="Grace period (minutes)"
              name="queue-grace-period"
              type="number"
              min={0}
              max={30}
              value={form.gracePeriodMinutes}
              onChange={(event) => {
                const raw = event.target.value
                setForm({ ...form, gracePeriodMinutes: raw === '' ? 0 : Math.max(0, Number(raw)) })
              }}
            />
          </div>
          <div>
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Opens at (optional)"
                name="queue-opens-at"
                type="time"
                value={form.opensAt}
                onChange={(event) => setForm({ ...form, opensAt: event.target.value })}
              />
              <Input
                label="Closes at (optional)"
                name="queue-closes-at"
                type="time"
                value={form.closesAt}
                onChange={(event) => setForm({ ...form, closesAt: event.target.value })}
              />
            </div>
            <p className="mt-1.5 text-[12px] text-slate-500 dark:text-slate-400">
              Nigerian time. The queue opens and closes by itself, and a recurring queue keeps these hours every day.
            </p>
          </div>
          <label className="flex items-center gap-2.5 text-[13px] text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={form.recurring}
              onChange={(e) => setForm({ ...form, recurring: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-brand-600"
            />
            Use every day / frequently used (recurring daily)
          </label>
          {formError ? (
            <p className="text-[13px] font-medium text-rose-600 dark:text-rose-400">{formError}</p>
          ) : null}
        </form>
      </Modal>
    </div>
  )
}

function HistoryList({ records }: { records: QueueRecord[] }) {
  if (!records.length) {
    return (
      <Card>
        <EmptyState
          icon={<IconQueue className="h-5 w-5" />}
          title="No past queues"
          description="Queues you finish will be listed here."
        />
      </Card>
    )
  }
  return (
    <Card>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {records.map((record) => (
          <li key={record.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
            <div className="min-w-0">
              <p className="truncate text-[13.5px] font-medium text-slate-900 dark:text-white">{record.queueName}</p>
              <p className="text-[12px] text-slate-500 dark:text-slate-400">
                {formatDate(record.endedAt)} at {formatTime(record.endedAt)}
              </p>
            </div>
            <Badge tone={OUTCOMES[record.outcome].tone}>{OUTCOMES[record.outcome].label}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  )
}
