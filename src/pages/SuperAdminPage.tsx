import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../components/PageHeader'
import { Badge, Button, Card, CardBody, CardHeader, StatTile } from '../components/ui'
import { IconArrowRight, IconCheckCircle, IconClock, IconQueue, IconUsers } from '../components/icons'
import type { AdminRecord } from '../lib/types'
import { cn } from '../lib/utils'
import { totalWaiting, useQueueStore } from '../stores/queue'
import { superAdminApi } from '../api/superAdmin'
import { api } from '../api/client'
import { fetchTodaySummary, type TodaySummary } from '../lib/api'
import { useRealtimeStatus } from '../hooks/useRealtime'

export function SuperAdminPage() {
  const cohorts = useQueueStore((state) => state.cohorts)
  const queues = useQueueStore((state) => state.queues)
  const live = useRealtimeStatus()

  const [admins, setAdmins] = useState<AdminRecord[] | null>(null)
  const [summary, setSummary] = useState<TodaySummary | null>(null)
  const [apiUp, setApiUp] = useState<boolean | null>(null)

  // Follows the queue refresh, so totals and API health stay current.
  useEffect(() => {
    superAdminApi
      .getAdmins()
      .then(setAdmins)
      .catch(() => {})
    fetchTodaySummary()
      .then(setSummary)
      .catch(() => {})
    api
      .get<unknown>('/api/health', false)
      .then(() => setApiUp(true))
      .catch(() => setApiUp(false))
  }, [queues])

  const openQueues = queues.filter((queue) => queue.isOpen)
  const waiting = totalWaiting(openQueues)
  const adminCount = admins?.length ?? null
  // Promoted admins stay in their cohort, so leave them out of the member total.
  const members =
    admins && cohorts.every((cohort) => cohort.memberCount !== undefined)
      ? cohorts.reduce((sum, cohort) => sum + (cohort.memberCount ?? 0), 0) - admins.filter((admin) => admin.cohortId).length
      : null
  const maxWaiting = Math.max(1, ...openQueues.map((queue) => queue.currentOccupants ?? 0))
  const people = Math.max(1, (members ?? 0) + (adminCount ?? 0))
  const share = (value: number | null) => ({ width: `${((value ?? 0) / people) * 100}%` })

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Super admin"
        title="Platform overview"
        description="Everything happening across Q-In at a glance."
        actions={
          <Badge tone="violet" dot>
            Full access
          </Badge>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Members" value={members?.toLocaleString() ?? '…'} icon={IconUsers} tone="brand" hint={`${cohorts.length} cohorts`} />
        <StatTile label="Queues" value={queues.length} icon={IconQueue} tone="violet" hint={`${openQueues.length} open now`} />
        <StatTile label="Waiting" value={waiting} icon={IconClock} tone="warning" hint="right now" />
        <StatTile label="Served today" value={summary?.served ?? '…'} icon={IconCheckCircle} tone="success" hint={`${summary?.skipped ?? '…'} skipped`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Open queues"
            description="Where people are waiting the most."
            action={<Badge tone="brand">{waiting} waiting</Badge>}
          />
          <CardBody className="space-y-4 pt-4">
            {openQueues.length === 0 ? (
              <p className="text-[13px] text-slate-500 dark:text-slate-400">No queue is open right now.</p>
            ) : null}
            {openQueues.map((queue) => (
              <Link key={queue.id} to={`/app/queues/${queue.id}`} className="flex items-center gap-3">
                <span className="w-28 shrink-0 truncate text-[12.5px] font-medium text-slate-600 sm:w-36 dark:text-slate-300">
                  {queue.name}
                </span>
                <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <span
                    className="block h-full rounded-full bg-linear-to-r from-brand-500 to-violet-500 transition-all duration-700"
                    style={{ width: `${((queue.currentOccupants ?? 0) / maxWaiting) * 100}%` }}
                  />
                </span>
                <span className="w-16 shrink-0 text-right text-[12px] font-semibold text-slate-700 dark:text-slate-300">
                  {queue.currentOccupants ?? 0} / {queue.capacity}
                </span>
              </Link>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="System status" description="As seen from this browser." />
          <CardBody className="space-y-3 pt-4">
            <StatusRow label="API" ok={apiUp} good="Healthy" bad="Not responding" />
            <StatusRow label="Live updates" ok={live} good="Connected" bad="Reconnecting" />
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Members by cohort"
            action={
              <Link to="/app/cohorts">
                <Button size="sm" variant="outline" rightIcon={<IconArrowRight className="h-3.5 w-3.5" />}>
                  Manage
                </Button>
              </Link>
            }
          />
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {cohorts.map((cohort) => (
              <li key={cohort.id} className="flex items-center justify-between gap-3 px-5 py-3 text-[13px]">
                <span className="truncate text-slate-700 dark:text-slate-300">{cohort.name}</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{cohort.memberCount ?? '…'}</span>
              </li>
            ))}
            {cohorts.length === 0 ? (
              <li className="px-5 py-4 text-[13px] text-slate-500 dark:text-slate-400">No cohorts yet.</li>
            ) : null}
          </ul>
        </Card>

        <Card>
          <CardHeader
            title="People"
            action={
              <Link to="/app/admin?tab=admins">
                <Button size="sm" variant="outline">
                  Admins
                </Button>
              </Link>
            }
          />
          <CardBody className="pt-4">
            <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className="bg-brand-500" style={share(members)} />
              <div className="bg-violet-500" style={share(adminCount)} />
            </div>
            <div className="mt-4 space-y-2.5">
              <RoleRow color="bg-brand-500" label="Members" value={members} />
              <RoleRow color="bg-violet-500" label="Admins" value={adminCount} />
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  )
}

function StatusRow({ label, ok, good, bad }: { label: string; ok: boolean | null; good: string; bad: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <span
          className={cn('h-2 w-2 rounded-full', ok === null ? 'bg-slate-300' : ok ? 'bg-emerald-500' : 'bg-amber-500')}
        />
        <span className="text-[12.5px] text-slate-600 dark:text-slate-300">{label}</span>
      </div>
      <span className="text-[12px] font-semibold text-slate-800 dark:text-slate-200">
        {ok === null ? 'Checking…' : ok ? good : bad}
      </span>
    </div>
  )
}

function RoleRow({ color, label, value }: { color: string; label: string; value: number | null }) {
  return (
    <div className="flex items-center justify-between text-[12.5px]">
      <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
        <span className={cn('h-2 w-2 rounded-full', color)} />
        {label}
      </span>
      <span className="font-semibold text-slate-800 dark:text-slate-200">{value ?? '…'}</span>
    </div>
  )
}
