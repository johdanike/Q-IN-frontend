import { Link } from 'react-router-dom'
import { PageHeader } from '../components/PageHeader'
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Progress,
  StatTile,
} from '../components/ui'
import {
  IconActivity,
  IconArrowRight,
  IconCheckCircle,
  IconClock,
  IconQueue,
  IconShield,
  IconSparkles,
  IconUsers,
} from '../components/icons'
import { cn, formatDate, timeAgo } from '../lib/utils'
import { useQueueStore } from '../stores/queue'
import { useAuthStore } from '../stores/auth'
import { superAdminApi } from '../api/superAdmin'
import { cohortsApi } from '../api/cohorts'
import { useEffect, useState } from 'react'

export function SuperAdminPage() {
  const cohorts = useQueueStore((state) => state.cohorts)
  const queues = useQueueStore((state) => state.queues)

  const [adminCounts, setAdminCounts] = useState({ members: 0, admins: 0, superAdmins: 0 })
  const [cohortMemberCounts, setCohortMemberCounts] = useState<Record<string, number>>({})
  const [loadingCounts, setLoadingCounts] = useState(true)

  const loadData = async () => {
    setLoadingCounts(true)
    try {
      const [admins, cohortMemberCounts] = await Promise.all([
        superAdminApi.getAdmins(),
        cohortsApi.getCohortMemberCounts(),
      ])
      const adminsCount = admins.filter((a) => a.role === 'ADMIN').length
      const superAdminsCount = admins.filter((a) => a.role === 'SUPER_ADMIN').length
      const totalMembers = Object.values(cohortMemberCounts).reduce((sum, count) => sum + count, 0)
      setAdminCounts({ members: totalMembers, admins: adminsCount, superAdmins: superAdminsCount })
      setCohortMemberCounts(cohortMemberCounts)
    } catch {
      // Fallback to local queue store counts
      const totalMembers = queues.reduce(
        (sum, queue) => sum + (queue.entries ?? []).filter((e) => e.status !== 'WAITING' && e.status !== 'SERVED').length,
        0,
      )
      setAdminCounts({ members: totalMembers, admins: 0, superAdmins: 0 })
    } finally {
      setLoadingCounts(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [])

  const waiting = queues.reduce(
    (sum, queue) => sum + (queue.entries ?? []).filter((entry) => entry.status === 'WAITING').length,
    0,
  )
  const served = queues.reduce(
    (sum, queue) => sum + (queue.entries ?? []).filter((entry) => entry.status === 'SERVED').length,
    0,
  )

  const counts = cohorts.map((cohort) => ({
    cohort,
    waiting: queues
      .filter((queue) => queue.cohortId === cohort.id)
      .reduce(
        (sum, queue) => sum + (queue.entries ?? []).filter((entry) => entry.status === 'WAITING').length,
        0,
      ),
    memberCount: cohortMemberCounts[cohort.id] ?? 0,
  }))
  const maxWaiting = Math.max(1, ...counts.map((item) => item.waiting))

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
        <StatTile label="Members" value={totalMembers.toLocaleString()} icon={IconUsers} tone="brand" hint={`${cohorts.length} cohorts`} />
        <StatTile label="Queues" value={queues.length} icon={IconQueue} tone="violet" hint={`${queues.filter((queue) => queue.isOpen).length} open now`} />
        <StatTile label="Waiting" value={waiting} icon={IconClock} tone="warning" hint="right now" />
        <StatTile label="Served" value={served} icon={IconCheckCircle} tone="success" hint="completed entries" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Queue load by cohort"
            description="Where people are waiting the most."
            action={<Badge tone="brand">{waiting} total</Badge>}
          />
          <CardBody className="space-y-4 pt-4">
             {counts.map(({ cohort, waiting: cohortWaiting, memberCount }) => (
              <div key={cohort.id} className="flex items-center gap-3">
                <span className="w-28 shrink-0 truncate text-[12.5px] font-medium text-slate-600 sm:w-36 dark:text-slate-300">
                  {cohort.name}
                </span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-linear-to-r from-brand-500 to-violet-500 transition-all duration-700"
                    style={{ width: `${(cohortWaiting / maxWaiting) * 100}%` }}
                  />
                </div>
                <span className="w-10 shrink-0 text-right text-[12px] font-semibold text-slate-700 dark:text-slate-300">
                  {cohortWaiting}
                </span>
                <span className="w-10 shrink-0 text-right text-[12px] font-medium text-slate-500 dark:text-slate-400">
                  {memberCount} members
                </span>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="System health" description="Last 24 hours." />
          <CardBody className="space-y-3 pt-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span className="text-[12.5px] text-slate-600 dark:text-slate-300">API</span>
              </div>
              <span className="text-[12px] font-semibold text-slate-800 dark:text-slate-200">Healthy</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span className="text-[12.5px] text-slate-600 dark:text-slate-300">Realtime (WS)</span>
              </div>
              <span className="text-[12px] font-semibold text-slate-800 dark:text-slate-200">Connected</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span className="text-[12.5px] text-slate-600 dark:text-slate-300">Webhook delivery</span>
              </div>
              <span className="text-[12px] font-semibold text-slate-800 dark:text-slate-200">Operational</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                <span className="text-[12.5px] text-slate-600 dark:text-slate-300">Background jobs</span>
              </div>
              <span className="text-[12px] font-semibold text-amber-600 dark:text-amber-400">Monitoring</span>
            </div>
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Admin activity"
            description="Who has been active recently."
            action={
              <Link to="/app/admin">
                <Button size="sm" variant="outline" rightIcon={<IconArrowRight className="h-3.5 w-3.5" />}>
                  Manage
                </Button>
              </Link>
            }
          />
          <div className="mt-3 text-center text-slate-500 dark:text-slate-400 py-8">
            <p className="text-[13px]">Admin activity data loads from the admin management page.</p>
            <p className="text-[12px] mt-1">Visit the Admin console to view and manage admins.</p>
          </div>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Role distribution" />
            <CardBody className="pt-4">
              <div className="flex h-2.5 overflow-hidden rounded-full">
                <div className="bg-brand-500" style={{ width: `${Math.min(95, (members / Math.max(1, members + 10)) * 100)}%` }} />
                <div className="bg-violet-500" style={{ width: `${Math.min(5, 100 - (members / Math.max(1, members + 10)) * 100)}%` }} />
              </div>
              <div className="mt-4 space-y-2.5">
                <RoleRow color="bg-brand-500" label="Members" value={totalMembers} />
                <RoleRow color="bg-violet-500" label="Admins" value={adminCounts.admins} />
                <RoleRow color="bg-amber-500" label="Super admins" value={adminCounts.superAdmins} />
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Workspace" />
            <CardBody className="space-y-3 pt-4 text-[12.5px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Created</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {formatDate(cohorts[cohorts.length - 1]?.createdAt ?? new Date().toISOString())}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Plan</span>
                <Badge tone="brand">Live</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Last activity</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {timeAgo(queues[0]?.createdAt ?? new Date().toISOString())}
                </span>
              </div>
              <div className="pt-1">
                <div className="mb-1.5 flex justify-between text-[11px] text-slate-400">
                  <span>Storage</span>
                  <span>18%</span>
                </div>
                <Progress value={18} />
              </div>
            </CardBody>
          </Card>
        </div>
      </div>

      <div className="flex items-center gap-2 text-[11.5px] text-slate-400 dark:text-slate-500">
        <IconSparkles className="h-4 w-4" />
        You have full access to every cohort, queue and admin tool.
        <IconActivity className="ml-auto h-4 w-4" />
      </div>
    </div>
  )
}

function RoleRow({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <div className="flex items-center justify-between text-[12.5px]">
      <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
        <span className={cn('h-2 w-2 rounded-full', color)} />
        {label}
      </span>
      <span className="font-semibold text-slate-800 dark:text-slate-200">{value}</span>
    </div>
  )
}
