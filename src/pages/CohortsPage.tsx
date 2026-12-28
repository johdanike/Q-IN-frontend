import { useCallback, useEffect, useState } from 'react'
import { PageHeader } from '../components/PageHeader'
import { Avatar, Badge, Button, Card, EmptyState, Input, Modal, Textarea } from '../components/ui'
import { IconPlus, IconUsers } from '../components/icons'
import { adminApi, cohortsApi, fullName, type UserSummary } from '../api'
import type { Cohort } from '../lib/types'
import { formatDate } from '../lib/utils'
import { useQueueStore } from '../stores/queue'
import { useUiStore } from '../stores/ui'

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.')

export function CohortsPage() {
  const cohorts = useQueueStore((state) => state.cohorts)
  const addCohort = useQueueStore((state) => state.addCohort)
  const updateCohort = useQueueStore((state) => state.updateCohort)
  const disableCohort = useQueueStore((state) => state.disableCohort)
  const enableCohort = useQueueStore((state) => state.enableCohort)
  const deleteCohort = useQueueStore((state) => state.deleteCohort)
  const hydrateFromBackend = useQueueStore((state) => state.hydrateFromBackend)
  const notify = useUiStore((state) => state.notify)

  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [viewing, setViewing] = useState<Cohort | null>(null)
  const [deleting, setDeleting] = useState<Cohort | null>(null)

  const [open, setOpen] = useState(false)
  /** The cohort being edited, or null when the form creates a new one. */
  const [editing, setEditing] = useState<Cohort | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    void hydrateFromBackend().finally(() => setLoading(false))
  }, [hydrateFromBackend])

  const run = async (cohort: Cohort, action: () => Promise<unknown>, done: string) => {
    setBusyId(cohort.id)
    try {
      await action()
      notify(done)
    } catch (err) {
      notify(messageOf(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const openForm = (cohort: Cohort | null) => {
    setEditing(cohort)
    setName(cohort?.name ?? '')
    setDescription(cohort?.description ?? '')
    setError(null)
    setOpen(true)
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving) return
    if (name.trim().length < 3) {
      setError('Cohort name must be at least 3 characters.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      if (editing) await updateCohort(editing.id, name.trim(), description.trim())
      else await addCohort(name.trim(), description.trim())
      notify(editing ? 'Cohort updated' : 'Cohort created')
      setOpen(false)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setSaving(false)
    }
  }

  const deletingCount = deleting?.memberCount ?? 0
  const total = cohorts.reduce((sum, cohort) => sum + (cohort.memberCount ?? 0), 0)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cohorts"
        description={`Groups people choose when they sign up. ${total} ${total === 1 ? 'member' : 'members'} in ${cohorts.length} ${cohorts.length === 1 ? 'cohort' : 'cohorts'}.`}
        actions={
          <Button leftIcon={<IconPlus className="h-4 w-4" />} onClick={() => openForm(null)}>
            New cohort
          </Button>
        }
      />

      {cohorts.length === 0 ? (
        <Card>
          <EmptyState
            icon={<IconUsers className="h-5 w-5" />}
            title={loading ? 'Loading cohorts…' : 'No cohorts yet'}
            description={loading ? undefined : 'Create one so people can sign up.'}
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cohorts.map((cohort) => (
            <Card key={cohort.id} className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={cohort.name} size="md" />
                  <div className="min-w-0">
                    <h3 className="truncate font-display text-[15px] font-semibold text-slate-900 dark:text-white">
                      {cohort.name}
                    </h3>
                    <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                      {cohort.memberCount ?? '…'} {cohort.memberCount === 1 ? 'member' : 'members'}
                    </p>
                  </div>
                </div>
                <Badge tone={cohort.isActive ? 'success' : 'neutral'} dot>
                  {cohort.isActive ? 'Active' : 'Disabled'}
                </Badge>
              </div>
              <p className="mt-3 line-clamp-2 flex-1 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
                {cohort.description || 'No description.'}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                <Button size="sm" variant="outline" onClick={() => setViewing(cohort)}>
                  Members
                </Button>
                <Button size="sm" variant="ghost" disabled={busyId === cohort.id} onClick={() => openForm(cohort)}>
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busyId === cohort.id}
                  onClick={() =>
                    void run(
                      cohort,
                      () => (cohort.isActive ? disableCohort(cohort.id) : enableCohort(cohort.id)),
                      `${cohort.name} ${cohort.isActive ? 'disabled' : 'enabled'}`,
                    )
                  }
                >
                  {cohort.isActive ? 'Disable' : 'Enable'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-rose-600 dark:text-rose-400"
                  disabled={busyId === cohort.id}
                  onClick={() => setDeleting(cohort)}
                >
                  Delete
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'Edit cohort' : 'Create a cohort'}
        description={
          editing ? 'Its members and status stay the same.' : 'People pick a cohort when they sign up.'
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submit} loading={saving}>
              {editing ? 'Save changes' : 'Create cohort'}
            </Button>
          </>
        }
      >
        <form onSubmit={submit} className="space-y-4">
          <Input
            label="Cohort name"
            name="cohort-name"
            maxLength={100}
            placeholder="e.g. Product Design, Cohort 5"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Textarea
            label="Description (optional)"
            name="cohort-description"
            maxLength={255}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
          {error ? <p className="text-[13px] font-medium text-rose-600 dark:text-rose-400">{error}</p> : null}
        </form>
      </Modal>

      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete cohort"
        description="This cannot be undone. Disable the cohort instead if you only want to stop new sign-ups."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={deletingCount > 0}
              onClick={() => {
                const cohort = deleting
                setDeleting(null)
                if (cohort) void run(cohort, () => deleteCohort(cohort.id), `${cohort.name} deleted`)
              }}
            >
              Delete cohort
            </Button>
          </>
        }
      >
        <p className="text-[13.5px] text-slate-600 dark:text-slate-300">
          {deletingCount > 0
            ? `${deleting?.name} has ${deletingCount} ${deletingCount === 1 ? 'member' : 'members'}, so it can't be deleted. Disable it to stop new sign-ups.`
            : `Delete ${deleting?.name}?`}
        </p>
      </Modal>

      {viewing ? <MembersModal key={viewing.id} cohort={viewing} onClose={() => setViewing(null)} /> : null}
    </div>
  )
}

function MembersModal({ cohort, onClose }: { cohort: Cohort; onClose: () => void }) {
  const notify = useUiStore((state) => state.notify)
  const hydrateFromBackend = useQueueStore((state) => state.hydrateFromBackend)
  const [members, setMembers] = useState<UserSummary[] | null>(null)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setMembers(await cohortsApi.getAdminCohortUsers(cohort.id))
      setError(null)
    } catch (err) {
      setError(messageOf(err))
    }
  }, [cohort.id])

  useEffect(() => {
    void load()
  }, [load])

  const run = async (member: UserSummary, action: (id: string) => Promise<void>, done: string) => {
    setBusyId(member.id)
    try {
      await action(member.id)
      notify(done)
      await load()
    } catch (err) {
      notify(messageOf(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Members of ${cohort.name}`}
      footer={
        <Button variant="ghost" onClick={onClose}>
          Done
        </Button>
      }
    >
      {error ? <p className="text-[13px] font-medium text-rose-600 dark:text-rose-400">{error}</p> : null}
      {!members?.length ? (
        <p className="py-8 text-center text-[13px] text-slate-500 dark:text-slate-400">
          {members ? 'Nobody has joined this cohort yet.' : error ? '' : 'Loading members…'}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {members.map((member) => {
            const memberName = fullName(member)
            return (
              <li key={member.id} className="py-3">
                <div className="flex items-center gap-3">
                  <Avatar name={memberName} src={member.profilePictureUrl ?? undefined} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-slate-900 dark:text-white">{memberName}</p>
                    <p className="truncate text-[11.5px] text-slate-500 dark:text-slate-400">
                      {member.email}
                      {member.createdAt ? ` · joined ${formatDate(member.createdAt)}` : ''}
                    </p>
                  </div>
                  {!member.active ? (
                    <Badge tone="danger">Suspended</Badge>
                  ) : !member.verified ? (
                    <Badge tone="warning">Unverified</Badge>
                  ) : member.inQueue ? (
                    <Badge tone="brand">In a queue</Badge>
                  ) : null}
                </div>
                {confirmingId === member.id ? (
                  <div className="mt-2 pl-11">
                    <p className="text-[12.5px] text-slate-600 dark:text-slate-300">
                      Delete {memberName} permanently? They lose their account and their place in any queue. This can’t
                      be undone.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busyId === member.id}
                        onClick={() =>
                          void run(
                            member,
                            async (id) => {
                              await adminApi.deleteMember(id)
                              void hydrateFromBackend()
                            },
                            `${memberName} deleted`,
                          )
                        }
                      >
                        Delete permanently
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busyId === member.id}
                        onClick={() => setConfirmingId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : member.role === 'NATIVE' ? (
                  <div className="mt-2 flex flex-wrap gap-1.5 pl-11">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === member.id}
                      onClick={() =>
                        void (member.active
                          ? run(member, adminApi.suspendUser, `${memberName} suspended`)
                          : run(member, adminApi.activateUser, `${memberName} reactivated`))
                      }
                    >
                      {member.active ? 'Suspend' : 'Reactivate'}
                    </Button>
                    {member.hasBoundDevice ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busyId === member.id}
                        onClick={() =>
                          void run(member, adminApi.resetDevice, `${memberName} can now sign in on another device`)
                        }
                      >
                        Reset device
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyId === member.id}
                      onClick={() => setConfirmingId(member.id)}
                    >
                      Delete
                    </Button>
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
