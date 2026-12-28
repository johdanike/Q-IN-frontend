import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { PageHeader } from '../components/PageHeader'
import { Avatar, Badge, Button, Card, CardBody, CardHeader, EmptyState, Input, Progress } from '../components/ui'
import {
  IconArrowLeft,
  IconCheckCircle,
  IconClock,
  IconEdit,
  IconPause,
  IconPlay,
  IconQueue,
  IconUsers,
} from '../components/icons'
import { cn, formatTime, formatWait, timeAgo, waitMinutes } from '../lib/utils'
import { useAuthStore } from '../stores/auth'
import { isEditable, joinResultMessage, useQueueStore } from '../stores/queue'
import { useUiStore } from '../stores/ui'
import { hoursError, hoursLabel } from '../lib/queueHours'
import { QueueFormModal } from '../components/queue/QueueFormModal'
import { ServiceTimerDisplay } from '../components/queue/ServiceTimerDisplay'
import { TicketActions } from '../components/queue/TicketActions'
import { fetchQueueHistory, type QueueRecord } from '../lib/api'
import { OUTCOMES } from '../lib/outcomes'
import type { Queue, QueueEntry } from '../lib/types'
import { useOutgoingSwaps } from '../features/queue-swap/api'
import { ActiveSwapsCard } from '../features/queue-swap/components/ActiveSwapsCard'
import { OutgoingSwapBadge } from '../features/queue-swap/components/OutgoingSwapBadge'
import { SwapRequestModal } from '../features/queue-swap/components/SwapRequestModal'

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.')

export function QueueDetailPage() {
  const { queueId = '' } = useParams<{ queueId: string }>()
  const navigate = useNavigate()
  const queue = useQueueStore((state) => state.queues.find((item) => item.id === queueId))
  const ticket = useQueueStore((state) => state.activeTicket)
  const loadEntries = useQueueStore((state) => state.loadEntries)
  const callNext = useQueueStore((state) => state.callNext)
  const serveEntry = useQueueStore((state) => state.serveEntry)
  const skipEntry = useQueueStore((state) => state.skipEntry)
  const toggleQueue = useQueueStore((state) => state.toggleQueue)
  const user = useAuthStore((state) => state.user)
  const notify = useUiStore((state) => state.notify)

  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN'
  const isMine = Boolean(ticket && ticket.queueId === queueId)

  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [history, setHistory] = useState<QueueRecord[]>([])
  const [swapTarget, setSwapTarget] = useState<QueueEntry | null>(null)

  // Live updates come from AppShell; this covers the first load and joining.
  useEffect(() => {
    let cancelled = false
    void loadEntries(queueId).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [loadEntries, queueId, isMine])

  const occupants = queue?.currentOccupants
  const loadHistory = useCallback(async () => {
    if (!isAdmin) return
    try {
      setHistory(await fetchQueueHistory(queueId))
    } catch {
      // Not essential; it reloads with the next change in the line.
    }
  }, [isAdmin, queueId])
  useEffect(() => {
    void loadHistory()
  }, [loadHistory, occupants])

  const { data: pendingSwaps = [] } = useOutgoingSwaps(isMine)

  const run = async (action: () => Promise<string>) => {
    setBusy(true)
    try {
      notify(await action())
      await loadHistory()
    } catch (error) {
      notify(messageOf(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  const back = (
    <button
      type="button"
      onClick={() => navigate('/app/queues')}
      className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 transition-colors hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
    >
      <IconArrowLeft className="h-4 w-4" />
      Back to queues
    </button>
  )

  if (!queue) {
    return (
      <div className="space-y-6">
        {back}
        <Card>
          <EmptyState
            icon={<IconQueue className="h-5 w-5" />}
            title={loading ? 'Loading queue…' : 'Queue not found'}
            description={loading ? undefined : 'This queue may have been removed or the link is incorrect.'}
          />
        </Card>
      </div>
    )
  }

  const line = queue.entries
  const waitingCount = queue.currentOccupants ?? line.length
  const position = isMine && ticket ? ticket.position : 0
  const wait = isMine && ticket ? ticket.estimatedWaitMinutes : 0

  const handleToggle = async () => {
    const opening = !queue.isOpen
    setBusy(true)
    const ok = await toggleQueue(queue.id)
    setBusy(false)
    if (ok) notify(`${queue.name} ${opening ? 'opened' : 'closed'}`)
    else notify(`Could not ${opening ? 'open' : 'close'} ${queue.name}. See notifications for details.`, 'error')
  }

  const handleCallNext = () =>
    run(async () => {
      const name = await callNext(queue.id)
      return name ? `${name} was called.` : 'The line is empty.'
    })

  return (
    <div className="space-y-6">
      {back}

      <PageHeader
        eyebrow={`${queue.queueDate ?? ''}${queue.recurring ? ' · Recurring daily' : ''}${hoursLabel(queue) ? ` · ${hoursLabel(queue)}` : ''}`}
        title={queue.name}
        description={queue.description}
        actions={
          <>
            <Badge tone={queue.isOpen ? 'success' : 'neutral'} dot>
              {queue.isOpen ? 'Open' : 'Closed'}
            </Badge>
            {isAdmin ? (
              <>
                {isEditable(queue) ? (
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<IconEdit className="h-4 w-4" />}
                    onClick={() => setEditing(true)}
                  >
                    Edit queue
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  leftIcon={queue.isOpen ? <IconPause className="h-4 w-4" /> : <IconPlay className="h-4 w-4" />}
                  onClick={() => void handleToggle()}
                >
                  {queue.isOpen ? 'Close queue' : 'Open queue'}
                </Button>
                <Button variant="outline" size="sm" onClick={() => navigate(`/app/qr/${queue.id}`)}>
                  Show entry QR
                </Button>
                {!ticket && queue.isOpen ? (
                  <Button variant="outline" size="sm" onClick={() => navigate(`/join?queueId=${queue.id}`)}>
                    Join as member
                  </Button>
                ) : null}
              </>
            ) : null}
          </>
        }
      />

      {isAdmin || isMine ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatBox label="In line" value={waitingCount} icon={<IconUsers className="h-4 w-4" />} />
            <StatBox label="Capacity" value={queue.capacity} icon={<IconQueue className="h-4 w-4" />} />
            <StatBox label="Per person" value={`${queue.avgServiceMinutes} min`} icon={<IconClock className="h-4 w-4" />} />
            <StatBox
              label={isMine ? 'Your wait' : 'Estimated longest wait'}
              value={formatWait(isMine ? wait : waitMinutes(waitingCount, queue.avgServiceMinutes))}
              icon={<IconCheckCircle className="h-4 w-4" />}
              highlight={isMine}
            />
          </div>

          {isMine && ticket ? (
            <Card className="space-y-4 border-brand-200 bg-linear-to-r from-brand-50 to-violet-50 p-5 dark:border-brand-500/25 dark:from-brand-500/10 dark:to-violet-500/10">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-brand-600 dark:text-brand-400">
                    {ticket.called ? 'You have been called' : ticket.checkedIn ? 'You are checked in' : 'You are in this queue'}
                  </p>
                  <p className="mt-1 font-display text-2xl font-semibold text-slate-900 dark:text-white">
                    {position === 1 ? "It's your turn" : `Position #${position} · about ${formatWait(wait)} left`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <TicketActions />
                </div>
              </div>
              <ServiceTimerDisplay userId={user?.id ?? ''} />
              {pendingSwaps.length ? (
                <div className="flex flex-wrap gap-2">
                  {pendingSwaps.map((swap) => (
                    <OutgoingSwapBadge key={swap.swapRequestId} swap={swap} />
                  ))}
                </div>
              ) : null}
            </Card>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="self-start lg:col-span-2">
              <CardHeader
                title="Live line"
                description={`${waitingCount} in line · updates as people are served`}
                action={
                  isAdmin ? (
                    <Button size="sm" onClick={() => void handleCallNext()} disabled={busy || line.length === 0}>
                      Call next
                    </Button>
                  ) : null
                }
              />
              <div className="mt-4">
                {line.length === 0 ? (
                  <div className="px-5 pb-5">
                    <EmptyState
                      icon={<IconCheckCircle className="h-5 w-5" />}
                      title={loading ? 'Loading the line…' : 'The line is empty'}
                      description={loading ? undefined : 'Nobody is waiting right now.'}
                    />
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {line.map((entry) => {
                      const isMe = entry.userId === user?.id
                      const canSwap =
                        isMine &&
                        !isMe &&
                        !ticket?.checkedIn &&
                        !entry.checkedIn &&
                        !pendingSwaps.some((swap) => swap.targetUserId === entry.userId)
                      return (
                        <li key={entry.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                          <span
                            className={cn(
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[12px] font-bold',
                              entry.position === 1
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
                            )}
                          >
                            {entry.position}
                          </span>
                          <Avatar name={entry.name} src={entry.avatar} size="sm" />
                          <div className="min-w-32 flex-1">
                            <p className="truncate text-[13.5px] font-medium text-slate-900 dark:text-white">
                              {entry.name}
                              {isMe ? (
                                <span className="ml-2 text-[11px] font-semibold text-brand-600 dark:text-brand-400">You</span>
                              ) : null}
                            </p>
                            <p className="truncate text-[11.5px] text-slate-500 dark:text-slate-400">
                              {entry.cohort ? `${entry.cohort} · ` : ''}
                              {entry.joinedAt ? `Joined ${formatTime(entry.joinedAt)}, ${timeAgo(entry.joinedAt)}` : ''}
                            </p>
                          </div>
                          {entry.calledAt ? (
                            <Badge tone="brand">Called</Badge>
                          ) : entry.position === 1 ? (
                            <Badge tone="success">Next up</Badge>
                          ) : null}
                          {entry.checkedIn ? <Badge tone="violet">Checked in</Badge> : null}
                          {canSwap ? (
                            <Button size="sm" variant="ghost" onClick={() => setSwapTarget(entry)}>
                              Swap
                            </Button>
                          ) : null}
                          {isAdmin && entry.userId ? (
                            <div className="ml-auto flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                aria-label={`Skip ${entry.name}`}
                                onClick={() =>
                                  void run(async () => {
                                    await skipEntry(queue.id, entry.userId!)
                                    return `${entry.name} was skipped.`
                                  })
                                }
                              >
                                Skip
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                aria-label={`Mark ${entry.name} as served`}
                                onClick={() =>
                                  void run(async () => {
                                    await serveEntry(queue.id, entry.userId!)
                                    return `${entry.name} was served.`
                                  })
                                }
                              >
                                Served
                              </Button>
                            </div>
                          ) : null}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </Card>

            <aside className="space-y-6">
              <Card>
                <CardHeader title="Queue details" />
                <CardBody className="space-y-3 pt-4 text-[13px]">
                  <DetailRow label="Capacity" value={`${queue.capacity} people`} />
                  {hoursLabel(queue) ? <DetailRow label="Daily hours" value={hoursLabel(queue)} /> : null}
                  {queue.serviceTimeMinutes ? (
                    <>
                      <DetailRow label="Service time" value={`${queue.serviceTimeMinutes} minutes`} />
                      <DetailRow label="Grace period" value={`${queue.gracePeriodMinutes ?? 0} minutes`} />
                    </>
                  ) : null}
                  {queue.createdAt ? (
                    <DetailRow label="Created" value={new Date(queue.createdAt).toLocaleDateString()} />
                  ) : null}
                  <DetailRow label="Status" value={queue.isOpen ? 'Accepting entries' : 'Closed'} />
                  <div>
                    <div className="mb-1.5 flex justify-between text-[11.5px] text-slate-500 dark:text-slate-400">
                      <span>Capacity used</span>
                      <span>{Math.round((waitingCount / Math.max(1, queue.capacity)) * 100)}%</span>
                    </div>
                    <Progress value={waitingCount} max={Math.max(1, queue.capacity)} />
                  </div>
                </CardBody>
              </Card>

              {isAdmin ? (
                <>
                  {/* Keyed by the saved values, so a form never keeps, and saves back, outdated ones. */}
                  <QueueHoursCard key={`hours-${queue.id}-${queue.opensAt}-${queue.closesAt}`} queue={queue} />
                  <ServiceTimeCard
                    key={`service-${queue.id}-${queue.serviceTimeMinutes}-${queue.gracePeriodMinutes}`}
                    queue={queue}
                  />
                </>
              ) : (
                <HowItWorks />
              )}

              {isAdmin ? <ActiveSwapsCard queueId={queue.id} /> : null}

              {history.length ? (
                <Card>
                  <CardHeader title="Finished" description={`${history.length} so far`} />
                  <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                    {history.slice(0, 8).map((record) => (
                      <li key={record.id} className="flex items-center gap-2.5 px-5 py-2.5">
                        <Avatar name={record.userName} size="xs" />
                        <span className="min-w-0 flex-1 truncate text-[12.5px] text-slate-600 dark:text-slate-400">
                          {record.userName}
                        </span>
                        <Badge tone={OUTCOMES[record.outcome].tone}>{OUTCOMES[record.outcome].label}</Badge>
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : null}
            </aside>
          </div>
        </>
      ) : (
        <JoinGate queue={queue} inAnotherQueue={Boolean(ticket)} />
      )}

      {swapTarget?.userId ? (
        <SwapRequestModal
          open
          targetUserId={swapTarget.userId}
          targetUserName={swapTarget.name}
          targetSlot={swapTarget.position ?? 0}
          currentUserSlot={position}
          onClose={() => setSwapTarget(null)}
        />
      ) : null}
      {editing ? <QueueFormModal queue={queue} onClose={() => setEditing(false)} /> : null}
    </div>
  )
}

function JoinGate({ queue, inAnotherQueue }: { queue: Queue; inAnotherQueue: boolean }) {
  const joinByCode = useQueueStore((state) => state.joinByCode)
  const notify = useUiStore((state) => state.notify)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    setBusy(true)
    const result = await joinByCode(code, queue.id)
    setBusy(false)
    if (result === 'joined') notify(joinResultMessage(result))
    else setError(useQueueStore.getState().lastJoinError ?? joinResultMessage(result))
  }

  const blocked = !queue.isOpen
    ? `This queue is closed right now.${hoursLabel(queue) ? ` Daily hours: ${hoursLabel(queue)}.` : ''}`
    : inAnotherQueue
      ? 'You are already in another queue. Leave it first to join this one.'
      : null

  return (
    <Card className="p-6">
      <div className="mx-auto max-w-md text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-600/15 dark:bg-brand-500/10 dark:text-brand-300 dark:ring-brand-400/25">
          <IconQueue className="h-6 w-6" />
        </span>
        <h2 className="mt-4 font-display text-xl font-semibold text-slate-900 dark:text-white">
          {queue.currentOccupants ?? 0} in line
        </h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-slate-500 dark:text-slate-400">
          {blocked ??
            'Enter the code given by the queue admin (or scan their QR poster) to take your place and see who is in line.'}
        </p>
        {blocked ? null : (
          <form onSubmit={submit} className="mx-auto mt-5 flex max-w-sm flex-col gap-2.5 sm:flex-row">
            <div className="flex-1 text-left">
              <Input
                name="code"
                placeholder="e.g. 123456"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                aria-label="Queue code"
                required
              />
            </div>
            <Button type="submit" loading={busy}>
              Join queue
            </Button>
          </form>
        )}
        {error ? (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[13px] font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
          >
            {error}
          </p>
        ) : null}
        <Link
          to="/join"
          className="mt-4 inline-block text-[12.5px] font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
        >
          Scan a QR code instead
        </Link>
      </div>
    </Card>
  )
}

function QueueHoursCard({ queue }: { queue: Queue }) {
  const updateHours = useQueueStore((state) => state.updateQueueHours)
  const notify = useUiStore((state) => state.notify)
  const [opensAt, setOpensAt] = useState(queue.opensAt ?? '')
  const [closesAt, setClosesAt] = useState(queue.closesAt ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const save = async (opens: string, closes: string) => {
    const wrong = hoursError(opens, closes)
    setError(wrong)
    if (wrong) return
    setSaving(true)
    try {
      await updateHours(queue.id, opens, closes)
      setOpensAt(opens)
      setClosesAt(closes)
      notify(opens || closes ? 'Daily hours updated' : 'Daily hours removed')
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader
        title="Daily hours"
        description={`Nigerian time. The queue opens and closes by itself${queue.recurring ? ', every day' : ''}.`}
      />
      <CardBody className="pt-4">
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void save(opensAt, closesAt)
          }}
          className="space-y-3"
        >
          <div className="space-y-3">
            <Input
              label="Opens at"
              name="opens-at"
              type="time"
              value={opensAt}
              onChange={(event) => setOpensAt(event.target.value)}
            />
            <Input
              label="Closes at"
              name="closes-at"
              type="time"
              value={closesAt}
              onChange={(event) => setClosesAt(event.target.value)}
            />
          </div>
          {error ? <p className="text-[12.5px] font-medium text-rose-600 dark:text-rose-400">{error}</p> : null}
          <Button type="submit" variant="outline" className="w-full" loading={saving}>
            Update hours
          </Button>
          {queue.opensAt || queue.closesAt ? (
            <Button type="button" variant="ghost" className="w-full" disabled={saving} onClick={() => void save('', '')}>
              Remove hours
            </Button>
          ) : null}
        </form>
      </CardBody>
    </Card>
  )
}

function ServiceTimeCard({ queue }: { queue: Queue }) {
  const updateServiceTime = useQueueStore((state) => state.updateQueueServiceTime)
  const notify = useUiStore((state) => state.notify)
  const [service, setService] = useState(String(queue.serviceTimeMinutes ?? ''))
  const [grace, setGrace] = useState(String(queue.gracePeriodMinutes ?? 0))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      await updateServiceTime(queue.id, Number(service), Number(grace))
      notify('Service time updated')
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader title="Service time" description="How long each checked-in person gets at the front." />
      <CardBody className="pt-4">
        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Minutes"
              name="service-time"
              type="number"
              min={1}
              max={120}
              required
              value={service}
              onChange={(event) => setService(event.target.value)}
            />
            <Input
              label="Grace (minutes)"
              name="grace-period"
              type="number"
              min={0}
              max={30}
              required
              value={grace}
              onChange={(event) => setGrace(event.target.value)}
            />
          </div>
          {error ? <p className="text-[12.5px] font-medium text-rose-600 dark:text-rose-400">{error}</p> : null}
          <Button type="submit" variant="outline" className="w-full" loading={saving}>
            Update service time
          </Button>
        </form>
      </CardBody>
    </Card>
  )
}

function HowItWorks() {
  return (
    <Card>
      <CardHeader title="How it works" />
      <CardBody className="space-y-3 pt-4">
        {[
          'Check in when you arrive so the admin knows you are here.',
          'Your position updates as people ahead are served.',
          'We notify you when you are close to the front.',
        ].map((text, index) => (
          <div key={text} className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[11px] font-bold text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
              {index + 1}
            </span>
            <p className="text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-400">{text}</p>
          </div>
        ))}
      </CardBody>
    </Card>
  )
}

function StatBox({
  label,
  value,
  icon,
  highlight = false,
}: {
  label: string
  value: React.ReactNode
  icon: React.ReactNode
  highlight?: boolean
}) {
  return (
    <Card className={cn('p-4', highlight && 'border-brand-200 bg-brand-50/50 dark:border-brand-500/25 dark:bg-brand-500/10')}>
      <p className="flex items-center gap-1.5 text-[12px] font-medium text-slate-500 dark:text-slate-400">
        {icon}
        {label}
      </p>
      <p className="mt-1.5 font-display text-xl font-semibold text-slate-900 dark:text-white">{value}</p>
    </Card>
  )
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-slate-500 dark:text-slate-400">{label}</span>
      <span className="text-right font-medium text-slate-800 dark:text-slate-200">{value}</span>
    </div>
  )
}
