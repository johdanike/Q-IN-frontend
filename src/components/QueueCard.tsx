import React from 'react'
import { Link } from 'react-router-dom'
import type { Queue } from '../lib/types'
import { cn } from '../lib/utils'
import { hoursLabel } from '../lib/queueHours'
import { Badge, Button, Card, Progress } from './ui'
import { IconClock, IconPlus, IconUsers } from './icons'
import { ServiceTimerDisplay } from './queue/ServiceTimerDisplay'
import { useAuthStore } from '../stores/auth'

const QueueCardComponent = ({
  queue,
  joined = false,
  userId,
  className,
}: {
  queue: Queue
  joined?: boolean
  userId?: string
  className?: string
}) => {
  const user = useAuthStore((state) => state.user)
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN'
  // Use real-time occupancy data from backend
  const waitingCount = queue.currentOccupants ?? 0
  const hasServiceTimer = queue.serviceTimeMinutes && queue.serviceTimeMinutes > 0

  return (
    <Card className={cn('flex flex-col p-5 transition-shadow hover:shadow-md', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate font-display text-[15px] font-semibold text-slate-900 dark:text-white">
              {queue.name}
            </h3>
            {joined ? <Badge tone="brand">Joined</Badge> : null}
            {queue.recurring ? <Badge tone="violet">Recurring daily</Badge> : null}
            {hasServiceTimer && (
              <Badge tone="warning">
                ⏱ {queue.serviceTimeMinutes}min + {queue.gracePeriodMinutes ?? 0}min grace
              </Badge>
            )}
          </div>
          <p className="mt-0.5 truncate text-[12px] text-slate-500 dark:text-slate-400">
            {[queue.queueDate, hoursLabel(queue)].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Badge tone={queue.isOpen ? 'success' : 'neutral'} dot>
          {queue.isOpen ? 'Open' : 'Closed'}
        </Badge>
      </div>

      <p className="mt-3 line-clamp-2 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
        {queue.description}
      </p>

      <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
        <Metric icon={<IconUsers className="h-3.5 w-3.5" />} label="In line" value={waitingCount} />
        <Metric label="Capacity" value={queue.capacity} />
        <Metric icon={<IconClock className="h-3.5 w-3.5" />} label="Per person" value={`${queue.avgServiceMinutes}m`} />
      </div>

      <Progress value={waitingCount} max={queue.capacity} className="mt-3" tone={queue.isOpen ? 'brand' : 'warning'} />

      {joined && hasServiceTimer && userId && (
        <div className="mt-3">
          <ServiceTimerDisplay userId={userId} />
        </div>
      )}

      <div className="mt-4 flex gap-2">
        {!joined && isAdmin && queue.isOpen ? (
          <>
            <Link to={`/join?queueId=${queue.id}`} className="flex-1">
              <Button variant="outline" size="sm" className="w-full" leftIcon={<IconPlus className="h-4 w-4" />}>
                Join
              </Button>
            </Link>
            <Link to={`/app/queues/${queue.id}`} className="flex-1">
              <Button variant="outline" size="sm" className="w-full">
                View queue
              </Button>
            </Link>
          </>
        ) : (
          <Link to={`/app/queues/${queue.id}`} className="flex-1">
            <Button variant="outline" size="sm" className="w-full">
              {joined ? 'View your position' : 'View queue'}
            </Button>
          </Link>
        )}
      </div>
    </Card>
  )
}

function Metric({
  icon,
  label,
  value,
}: {
  icon?: React.ReactNode
  label: string
  value: React.ReactNode
}) {
  return (
    <div>
      <p className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {icon}
        {label}
      </p>
      <p className="mt-0.5 text-[13px] font-semibold text-slate-800 dark:text-slate-200">{value}</p>
    </div>
  )
}

export const QueueCard = React.memo(QueueCardComponent)
