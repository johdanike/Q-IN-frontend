import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { fullName } from '../../api'
import { Avatar, Badge, Button, Modal } from '../../components/ui'
import { OUTCOMES } from '../../lib/outcomes'
import { formatDate, formatTime, formatWait } from '../../lib/utils'
import { minutesSpent, statusLabel, useVisitDetails, type Outcome, type Visit } from './api'

const dateTime = (iso: string | null | undefined) => (iso ? `${formatDate(iso)}, ${formatTime(iso)}` : null)

export function VisitDetailsModal({ visit, onClose }: { visit: Visit; onClose: () => void }) {
  const { data, isError, error } = useVisitDetails(visit)
  const person = data?.person
  const queue = data?.queue
  const minutes = minutesSpent(visit)

  return (
    <Modal
      open
      onClose={onClose}
      title="Visit details"
      footer={
        <Button variant="ghost" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="space-y-6">
        <Section title="This visit">
          <Fact label="Status">
            <Badge tone={visit.outcome ? OUTCOMES[visit.outcome].tone : 'neutral'}>{statusLabel(visit)}</Badge>
          </Fact>
          <Fact label="Joined">{dateTime(visit.joinedAt)}</Fact>
          <Fact label="Finished">{visit.endedAt ? dateTime(visit.endedAt) : 'Still in the queue'}</Fact>
          <Fact label="Time in queue">
            {minutes === null ? null : minutes < 1 ? 'Under a minute' : formatWait(minutes)}
          </Fact>
        </Section>

        {isError ? (
          <p className="text-[13px] font-medium text-rose-600 dark:text-rose-400">{error.message}</p>
        ) : !data ? (
          <p className="text-[13px] text-slate-500 dark:text-slate-400">Loading details…</p>
        ) : (
          <>
            <Section
              title="Person"
              lead={
                <div className="flex items-center gap-3">
                  <Avatar
                    name={person ? fullName(person) : visit.userName}
                    src={person?.profilePictureUrl ?? undefined}
                    size="sm"
                  />
                  <p className="text-[14px] font-medium text-slate-900 dark:text-white">
                    {person ? fullName(person) : visit.userName}
                  </p>
                  {!person ? (
                    <Badge tone="danger">Account deleted</Badge>
                  ) : !person.active ? (
                    <Badge tone="danger">Suspended</Badge>
                  ) : null}
                </div>
              }
            >
              <Fact label="Cohort">{person?.cohortName ?? visit.cohortName}</Fact>
              {person ? (
                <>
                  <Fact label="Email">{person.email}</Fact>
                  <Fact label="Phone">{person.phoneNumber}</Fact>
                  <Fact label="WhatsApp">{person.whatsAppNumber}</Fact>
                  <Fact label="Signed up">{person.createdAt ? formatDate(person.createdAt) : null}</Fact>
                  <Fact label="Last sign-in">{dateTime(person.lastLoginAt)}</Fact>
                </>
              ) : null}
              <Fact label="All their visits">{counts(data.personVisits)}</Fact>
            </Section>

            <Section
              title="Queue"
              lead={
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-[14px] font-medium text-slate-900 dark:text-white">
                    {queue?.name ?? visit.queueName}
                  </p>
                  {queue ? (
                    <Badge tone={queue.open ? 'success' : 'neutral'}>{queue.open ? 'Open' : 'Closed'}</Badge>
                  ) : (
                    <Badge tone="danger">Queue deleted</Badge>
                  )}
                  {queue ? (
                    <Link
                      to={`/app/queues/${queue.id}`}
                      className="text-[13px] font-medium text-brand-600 hover:underline dark:text-brand-400"
                    >
                      Open queue
                    </Link>
                  ) : null}
                </div>
              }
            >
              <Fact label="Date">{visit.queueDate ? formatDate(`${visit.queueDate}T00:00:00`) : null}</Fact>
              {queue ? (
                <>
                  <Fact label="Repeats daily">{queue.recurring ? 'Yes' : 'No'}</Fact>
                  <Fact label="Waiting now">{`${queue.waiting} of ${queue.maxCapacity} places`}</Fact>
                  <Fact label="Time per person">
                    {queue.serviceTimeMinutes ? `${queue.serviceTimeMinutes} min` : 'Not set'}
                  </Fact>
                  <Fact label="Created">{dateTime(queue.createdAt)}</Fact>
                  {queue.closedAt ? <Fact label="Closed">{dateTime(queue.closedAt)}</Fact> : null}
                </>
              ) : null}
              <Fact label="All its visits">{counts(data.queueVisits)}</Fact>
            </Section>
          </>
        )}
      </div>
    </Modal>
  )
}

function counts(visits: Record<Outcome, number>): string {
  const parts = (Object.keys(OUTCOMES) as Outcome[])
    .filter((outcome) => visits[outcome])
    .map((outcome) => `${visits[outcome]} ${OUTCOMES[outcome].label.toLowerCase()}`)
  return parts.join(', ') || 'None finished yet'
}

function Section({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {title}
      </h3>
      {lead ? <div className="mb-3">{lead}</div> : null}
      <dl className="grid grid-cols-[8.5rem_1fr] gap-y-2 text-[13px]">{children}</dl>
    </section>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="min-w-0 break-words text-slate-900 dark:text-white">{children || '—'}</dd>
    </>
  )
}
