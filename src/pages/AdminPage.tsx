import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../components/PageHeader'
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  Modal,
  Select,
  StatTile,
} from '../components/ui'
import {
  IconArrowRight,
  IconCheckCircle,
  IconClock,
  IconEdit,
  IconPause,
  IconPlay,
  IconPlus,
  IconQueue,
  IconShield,
  IconTrash,
  IconUsers,
  IconWebhook,
  IconRefreshCw,
  IconInfo,
  IconRotateCw,
} from '../components/icons'
import type { AdminRecord, Queue } from '../lib/types'
import { fetchTodaySummary, type TodaySummary } from '../lib/api'
import { averageService, cn, timeAgo } from '../lib/utils'
import { hoursLabel } from '../lib/queueHours'
import { useAuthStore } from '../stores/auth'
import { totalWaiting, useQueueStore } from '../stores/queue'
import { useUiStore } from '../stores/ui'
import { superAdminApi, queuesApi } from '../api'
import { WebhooksPanel } from '../components/admin/WebhooksPanel'

function adminName(admin: AdminRecord): string {
  return [admin.firstName, admin.lastName].filter(Boolean).join(' ') || admin.username || admin.email
}

type TabId = 'queues' | 'admins' | 'webhooks'

const ALL_TABS: Array<{ id: TabId; label: string; icon: React.ReactNode; superAdminOnly?: boolean }> = [
  { id: 'queues', label: 'Queues', icon: <IconQueue className="h-4 w-4" /> },
  { id: 'admins', label: 'Admins', icon: <IconShield className="h-4 w-4" />, superAdminOnly: true },
  { id: 'webhooks', label: 'Webhooks', icon: <IconWebhook className="h-4 w-4" />, superAdminOnly: true },
]

export function AdminPage() {
  const [tab, setTab] = useState<TabId>(() => (new URLSearchParams(window.location.search).get('tab') as TabId) ?? 'queues')
  const queues = useQueueStore((state) => state.queues)
  const toggleQueue = useQueueStore((state) => state.toggleQueue)
  const updateQueueCapacity = useQueueStore((state) => state.updateQueueCapacity)
  const deleteQueue = useQueueStore((state) => state.deleteQueue)
  const notify = useUiStore((state) => state.notify)
  const currentUser = useAuthStore((state) => state.user)
  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN'

  const visibleTabs = ALL_TABS.filter((item) => !item.superAdminOnly || isSuperAdmin)

  const [admins, setAdmins] = useState<AdminRecord[]>([])
  const [adminsLoading, setAdminsLoading] = useState(false)
  const [togglingAdminId, setTogglingAdminId] = useState<string | null>(null)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [invite, setInvite] = useState<{ firstName: string; lastName: string; email: string; gender: 'MALE' | 'FEMALE'; phoneNumber: string }>({ firstName: '', lastName: '', email: '', gender: 'MALE', phoneNumber: '' })
  const [inviteError, setInviteError] = useState<string | null>(null)
  const [promoteOpen, setPromoteOpen] = useState(false)
  const [promoteEmail, setPromoteEmail] = useState('')
  const [promoting, setPromoting] = useState(false)
  const [inviting, setInviting] = useState(false)
  const [createdAdmin, setCreatedAdmin] = useState<{ email: string; tempPin: string } | null>(null)
  const [removingAdmin, setRemovingAdmin] = useState<AdminRecord | null>(null)
  const [promoteError, setPromoteError] = useState<string | null>(null)
  const [capacityOpen, setCapacityOpen] = useState(false)
  const [capacityQueue, setCapacityQueue] = useState<{ id: string; name: string; capacity: number } | null>(null)
  const [capacityValue, setCapacityValue] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteQueueId, setDeleteQueueId] = useState<string | null>(null)

  // TOTP config state (string input so clearing/editing doesn't jump to 0)
  const [totpInput, setTotpInput] = useState('30')
  const [savedTotpPeriod, setSavedTotpPeriod] = useState(30)
  const [totpFetching, setTotpFetching] = useState(false)
  const [totpSaving, setTotpSaving] = useState(false)

  // Reset tab if a non-super-admin somehow lands on 'admins'
  useEffect(() => {
    if (!isSuperAdmin && tab !== 'queues') {
      setTab('queues')
    }
  }, [isSuperAdmin, tab])

  useEffect(() => {
    if (!isSuperAdmin) return
    let cancelled = false
    setAdminsLoading(true)
    superAdminApi
      .getAdmins()
      .then((data) => {
        if (!cancelled) setAdmins(Array.isArray(data) ? data : [])
      })
      .catch((error) => {
        if (!cancelled) {
          notify(error instanceof Error ? error.message : 'Failed to load admins', 'error')
        }
      })
      .finally(() => {
        if (!cancelled) setAdminsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isSuperAdmin])

  const loadTotpConfig = useCallback(async () => {
    try {
      setTotpFetching(true)
      const config = await queuesApi.getTotpConfig()
      const seconds = config?.timePeriodSeconds ?? 30
      setSavedTotpPeriod(seconds)
      setTotpInput(String(seconds))
    } catch (error) {
      console.warn('[TOTP Config] Load failed, defaulting to 30s:', error)
      setSavedTotpPeriod(30)
      setTotpInput('30')
    } finally {
      setTotpFetching(false)
    }
  }, [])

  useEffect(() => {
    if (!isSuperAdmin) return
    void loadTotpConfig()
  }, [isSuperAdmin, loadTotpConfig])

  const waiting = totalWaiting(queues.filter((queue) => queue.isOpen))
  const [summary, setSummary] = useState<TodaySummary | null>(null)
  useEffect(() => {
    fetchTodaySummary()
      .then(setSummary)
      .catch(() => {})
  }, [queues])

  const submitInvite = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invite.email)) {
      setInviteError('Enter a valid email address.')
      return
    }
    if (!invite.firstName.trim() || !invite.lastName.trim()) {
      setInviteError('Please enter both first and last name.')
      return
    }
    if (inviting) return
    setInviting(true)
    try {
      const email = invite.email.trim().toLowerCase()
      // The server wants 3 to 30 characters, unique; the digits avoid clashes such as info@a and info@b.
      const digits = () => String(crypto.getRandomValues(new Uint16Array(1))[0] % 9000 + 1000)
      const userName = `${email.split('@')[0].replace(/[^a-z0-9._-]/g, '').slice(0, 24)}${digits()}`
      const tempPin = digits()
      const phone = invite.phoneNumber.trim() || undefined
      await superAdminApi.createAdmin({
        firstName: invite.firstName.trim(),
        lastName: invite.lastName.trim(),
        userName,
        email,
        tempPin,
        gender: invite.gender,
        phoneNumber: phone,
        whatsappNumber: phone,
      })
      setInviteOpen(false)
      setCreatedAdmin({ email, tempPin })
      setInvite({ firstName: '', lastName: '', email: '', gender: 'MALE', phoneNumber: '' })
      setInviteError(null)
      setAdmins(await superAdminApi.getAdmins())
    } catch (error) {
      setInviteError(error instanceof Error ? error.message : 'Failed to create the admin.')
    } finally {
      setInviting(false)
    }
  }

  const submitPromote = async (event: React.FormEvent) => {
    event.preventDefault()
    const email = promoteEmail.trim().toLowerCase()
    if (!email) {
      setPromoteError('Enter the email address of the member.')
      return
    }
    setPromoting(true)
    setPromoteError(null)
    try {
      await superAdminApi.promoteToAdmin(email)
      notify(`${email} is now an admin`)
      setPromoteOpen(false)
      setPromoteEmail('')
      setAdmins(await superAdminApi.getAdmins())
    } catch (error) {
      setPromoteError(error instanceof Error ? error.message : 'Failed to promote member.')
    } finally {
      setPromoting(false)
    }
  }

  const confirmRemoveAdmin = async () => {
    const admin = removingAdmin
    if (!admin) return
    setRemovingAdmin(null)
    try {
      await superAdminApi.deleteAdmin(admin.id)
      setAdmins((current) => current.filter((item) => item.id !== admin.id))
      notify(`${adminName(admin)} removed`, 'info')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to delete admin', 'error')
    }
  }

  const openCapacityModal = (queue: { id: string; name: string; capacity: number }) => {
    setCapacityQueue(queue)
    setCapacityValue(String(queue.capacity ?? 0))
    setCapacityOpen(true)
  }

  const submitCapacity = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!capacityQueue) return
    const newCapacity = Math.max(1, Number(capacityValue) || 1)
    try {
      await updateQueueCapacity(capacityQueue.id, newCapacity)
      notify(`Capacity updated to ${newCapacity}`)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to update capacity', 'error')
      return
    }
    setCapacityOpen(false)
    setCapacityQueue(null)
    setCapacityValue('')
  }

  const openDeleteModal = (queueId: string) => {
    setDeleteQueueId(queueId)
    setDeleteOpen(true)
  }

  const submitDelete = async () => {
    if (!deleteQueueId) return
    try {
      await deleteQueue(deleteQueueId)
      notify('Queue deleted')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to delete queue', 'error')
    }
    
    setDeleteOpen(false)

    setDeleteQueueId(null)
  }

  const submitTotpConfig = async (event: React.FormEvent) => {
    event.preventDefault()
    const parsed = Number(totpInput)
    if (!Number.isInteger(parsed) || parsed < 5 || parsed > 300) {
      notify('Time period must be a whole number between 5 and 300 seconds', 'error')
      return
    }
    try {
      setTotpSaving(true)
      await queuesApi.setTotpConfig(parsed)
      setSavedTotpPeriod(parsed)
      notify(`TOTP time period updated to ${parsed} seconds`, 'success')
    } catch (error) {
      console.error('[TOTP Config] Save failed:', error)
      notify('Failed to update TOTP config', 'error')
    } finally {
      setTotpSaving(false)
    }
  }

  const handleQueueToggle = async (queue: Queue) => {
    const ok = await toggleQueue(queue.id)
    if (ok) notify(`${queue.name} ${queue.isOpen ? 'closed' : 'opened'}`)
    else notify(`Could not ${queue.isOpen ? 'close' : 'open'} ${queue.name}. See notifications for details.`, 'error')
  }

  const handleToggleAdminStatus = async (admin: AdminRecord) => {
    if (!admin || !admin.id) return
    if (admin.id === currentUser?.id) {
      notify('You cannot disable your own account', 'error')
      return
    }
    try {
      setTogglingAdminId(admin.id)
      const isActive = admin.active === true
      await superAdminApi.suspendAdmin(admin.id)
      const nextStatus = isActive ? 'SUSPENDED' : 'ACTIVE'
      setAdmins((current) =>
        current.map((item) => (item.id === admin.id ? { ...item, status: nextStatus, active: nextStatus === 'ACTIVE' } : item)),
      )
      notify(
        nextStatus === 'ACTIVE' ? `${adminName(admin)} enabled` : `${adminName(admin)} disabled`,
        'info',
      )
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to update admin status', 'error')
    } finally {
      setTogglingAdminId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Manage"
        title="Admin console"
        description={isSuperAdmin ? 'Run queues, manage admins and wire up webhooks.' : 'Open, close and adjust queues.'}
        actions={
          isSuperAdmin ? (
            <Badge tone="violet" dot>
              Active admins: {admins.filter((admin) => admin.active === true).length}
            </Badge>
          ) : null
        }
      />

      <div className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
        {visibleTabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={cn(
              'inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-[13px] font-medium transition-colors',
              tab === item.id
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800',
            )}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'queues' ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile
              label="Open queues"
              value={queues.filter((queue) => queue.isOpen).length}
              icon={IconPlay}
              tone="success"
              hint={`${queues.length} total queues`}
            />
            <StatTile label="People waiting" value={waiting} icon={IconUsers} tone="brand" hint="in open queues" />
            <StatTile label="Served today" value={summary?.served ?? '…'} icon={IconCheckCircle} tone="violet" hint={`${summary?.skipped ?? '…'} skipped`} />
            <StatTile
              label="Service time"
              value={averageService(queues.filter((queue) => queue.isOpen))}
              icon={IconClock}
              tone="warning"
              hint="per person, open queues"
            />
          </div>

          <Card>
            <CardHeader
              title="All queues"
              description="Open or close a line instantly."
              action={
                <Link to="/app/queues">
                  <Button size="sm" variant="outline" rightIcon={<IconArrowRight className="h-3.5 w-3.5" />}>
                    Manage
                  </Button>
                </Link>
              }
            />
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[680px] text-left">
                <thead>
                  <tr className="border-y border-slate-100 bg-slate-50/80 text-[10.5px] uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                    <th className="px-5 py-2.5 font-semibold">Queue</th>
                    <th className="px-3 py-2.5 font-semibold">Waiting</th>
                    <th className="px-3 py-2.5 font-semibold">Per person</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {queues.map((queue) => {
                    const count = queue.currentOccupants ?? 0
                    return (
                      <tr key={queue.id} className="text-[13px] hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-3">
                          <Link
                            to={`/app/queues/${queue.id}`}
                            className="font-medium text-slate-900 hover:text-brand-600 dark:text-white dark:hover:text-brand-400"
                          >
                            {queue.name}
                          </Link>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {queue.capacity ?? 0} capacity{queue.queueDate ? ` · ${queue.queueDate}` : ''}
                            {queue.recurring ? ' · Recurring daily' : ''}
                            {hoursLabel(queue) ? ` · ${hoursLabel(queue)}` : ''}
                          </p>
                        </td>
                        <td className="px-3 py-3 font-medium text-slate-700 dark:text-slate-300">{count}</td>
                        <td className="px-3 py-3 text-slate-500 dark:text-slate-400">{(queue.avgServiceMinutes ?? 0)}m</td>
                        <td className="px-3 py-3">
                          <Badge tone={queue.isOpen ? 'success' : 'neutral'} dot>
                            {queue.isOpen ? 'Open' : 'Closed'}
                          </Badge>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="ghost"
                              leftIcon={<IconEdit className="h-3.5 w-3.5" />}
                              onClick={() => openCapacityModal({ id: queue.id, name: queue.name, capacity: queue.capacity ?? 0 })}
                              aria-label={`Edit capacity for ${queue.name}`}
                            />
                            <Button
                              size="sm"
                              variant="outline"
                              leftIcon={queue.isOpen ? <IconPause className="h-3.5 w-3.5" /> : <IconPlay className="h-3.5 w-3.5" />}
                              onClick={() => void handleQueueToggle(queue)}
                            >
                              {queue.isOpen ? 'Close' : 'Open'}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                              leftIcon={<IconTrash className="h-3.5 w-3.5" />}
                              onClick={() => openDeleteModal(queue.id)}
                              aria-label={`Delete ${queue.name}`}
                            />
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {isSuperAdmin ? (
            <Card>
              <CardHeader
                title="TOTP Configuration"
                description="Configure the TOTP code validity period (5–300 seconds). Changes affect all queues globally."
              />
              <CardBody className="space-y-4">
                <form onSubmit={submitTotpConfig} className="space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <label
                        htmlFor="totp-period"
                        className="mb-1.5 block text-[13px] font-medium text-slate-700 dark:text-slate-300"
                      >
                        TOTP Code Validity Period (seconds)
                      </label>
                      <Input
                        id="totp-period"
                        type="number"
                        min={5}
                        max={300}
                        step={1}
                        value={totpInput}
                        disabled={totpFetching || totpSaving}
                        onChange={(event) => setTotpInput(event.target.value)}
                        placeholder="30"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Button type="submit" loading={totpSaving} disabled={totpFetching}>
                        Save Changes
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => void loadTotpConfig()}
                        disabled={totpFetching || totpSaving}
                        leftIcon={<IconRefreshCw className={cn('h-4 w-4', totpFetching && 'animate-spin')} />}
                      >
                        Refresh
                      </Button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 border-t border-slate-100 pt-3 text-[13px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <IconInfo className="h-4 w-4 shrink-0" />
                    <span>
                      TOTP codes currently rotate every <strong>{savedTotpPeriod} seconds</strong>. Minimum 5 seconds,
                      maximum 300 seconds. Changes apply globally to all queues immediately.
                    </span>
                  </div>
                </form>
              </CardBody>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === 'admins' && isSuperAdmin ? (
        <Card>
          <CardHeader
            title="Admin management"
            description="View all admins and quickly enable, disable, or reset their access."
            action={
              <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setPromoteOpen(true)}>
                Promote member
              </Button>
              <Button size="sm" leftIcon={<IconPlus className="h-3.5 w-3.5" />} onClick={() => setInviteOpen(true)}>
                New admin
              </Button>
              </div>
            }
          />
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead>
                <tr className="border-y border-slate-100 bg-slate-50/80 text-[10.5px] uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                  <th className="px-5 py-2.5 font-semibold">Admin</th>
                  <th className="px-3 py-2.5 font-semibold">Role</th>
                  <th className="px-3 py-2.5 font-semibold">Access</th>
                  <th className="px-3 py-2.5 font-semibold">Device</th>
                  <th className="px-3 py-2.5 font-semibold">Last sign-in</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {adminsLoading ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-slate-500 dark:text-slate-400">
                      Loading admins...
                    </td>
                  </tr>
                ) : !Array.isArray(admins) || admins.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-slate-500 dark:text-slate-400">
                      No admins found. Invite an admin to get started.
                    </td>
                  </tr>
                ) : (
                  admins.map((admin) => {
      const isActive = admin.active === true
                    const isSelf = admin.id === currentUser?.id
                    const isBusy = togglingAdminId === admin.id
                    const displayName = [admin.firstName, admin.lastName].filter(Boolean).join(' ') || admin.username || admin.userName || admin.email || 'Unknown'

                    return (
                      <tr key={admin.id} className="text-[13px] hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2.5">
                            <Avatar name={displayName} size="sm" />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-slate-900 dark:text-white">
                                {displayName}
                                {isSelf ? (
                                  <span className="ml-1.5 text-[11px] font-normal text-slate-400">(You)</span>
                                ) : null}
                              </p>
                              <p className="truncate text-[11.5px] text-slate-500 dark:text-slate-400">{admin.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <Badge tone={admin.role === 'SUPER_ADMIN' ? 'violet' : 'brand'}>
                            {admin.role === 'SUPER_ADMIN' ? 'Super admin' : 'Admin'}
                          </Badge>
                        </td>
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            disabled={isSelf || isBusy}
                            onClick={() => void handleToggleAdminStatus(admin)}
                            title={
                              isSelf
                                ? 'Cannot disable your own account'
                                : isActive
                                  ? `Click to disable ${adminName(admin)}`
                                  : `Click to enable ${adminName(admin)}`
                            }
                            className={cn(
                              'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors',
                              isActive
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20'
                                : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20',
                              (isSelf || isBusy) && 'cursor-not-allowed opacity-60',
                            )}
                          >
                            <span
                              className={cn(
                                'h-1.5 w-1.5 rounded-full',
                                isActive ? 'bg-emerald-500' : 'bg-rose-500',
                              )}
                            />
                            {isBusy ? 'Updating...' : isActive ? 'Enabled · Disable' : 'Disabled · Enable'}
                          </button>
                        </td>
                        <td className="px-3 py-3">
                          {admin.hasBoundDevice ? (
                            <div className="flex flex-col gap-0.5">
                              <Badge tone="success" className="w-fit text-[10px]">
                                {admin.deviceName ?? 'Bound'}
                              </Badge>
                              <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                {admin.deviceBoundAt ? timeAgo(admin.deviceBoundAt) : 'Unknown'}
                              </span>
                            </div>
                          ) : (
                            <Badge tone="neutral" className="text-[10px]">
                              Unbound
                            </Badge>
                          )}
                        </td>
                        <td className="px-3 py-3 text-slate-500 dark:text-slate-400">
                          {admin.lastLoginAt ? timeAgo(admin.lastLoginAt) : 'Not recorded yet'}
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {admin.hasBoundDevice ? (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-amber-500 hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-500/10"
                                aria-label={`Reset device for ${adminName(admin)}`}
                                onClick={async () => {
                                  try {
                                    await superAdminApi.resetDevice(admin.id)
                                    setAdmins((current) =>
                                      current.map((item) =>
                                        item.id === admin.id
                                          ? { ...item, hasBoundDevice: false, deviceName: null, deviceBoundAt: null }
                                          : item,
                                      ),
                                    )
                                    notify(`Device binding reset for ${adminName(admin)}`, 'success')
                                  } catch {
                                    notify('Failed to reset device', 'error')
                                  }
                                }}
                              >
                                <IconRotateCw className="h-4 w-4" />
                              </Button>
                            ) : null}
                            {!isSelf && admin.role !== 'SUPER_ADMIN' ? (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-rose-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                                aria-label={`Remove ${adminName(admin)}`}
                                onClick={() => setRemovingAdmin(admin)}
                              >
                                <IconTrash className="h-4 w-4" />
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {tab === 'webhooks' && isSuperAdmin ? <WebhooksPanel /> : null}

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="New admin"
        description="We create the account and show you a temporary PIN to pass on."
        footer={
          <>
            <Button variant="ghost" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submitInvite} loading={inviting}>
              Create admin
            </Button>
          </>
        }
      >
        <form onSubmit={submitInvite} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="First name"
              name="invite-first-name"
              placeholder="Ada"
              value={invite.firstName}
              onChange={(event) => setInvite({ ...invite, firstName: event.target.value })}
              required
            />
            <Input
              label="Last name"
              name="invite-last-name"
              placeholder="Okafor"
              value={invite.lastName}
              onChange={(event) => setInvite({ ...invite, lastName: event.target.value })}
              required
            />
          </div>
          <Input
            label="Email address"
            name="invite-email"
            type="email"
            placeholder="colleague@example.com"
            value={invite.email}
            onChange={(event) => setInvite({ ...invite, email: event.target.value })}
            required
          />
          <Input
            label="Phone number (optional)"
            name="invite-phone"
            type="tel"
            placeholder="+234..."
            value={invite.phoneNumber}
            onChange={(event) => setInvite({ ...invite, phoneNumber: event.target.value })}
          />
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Gender"
              name="invite-gender"
              value={invite.gender}
              onChange={(event) => setInvite({ ...invite, gender: event.target.value as 'MALE' | 'FEMALE' })}
            >
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
            </Select>
          </div>
          {inviteError ? (
            <p className="text-[13px] font-medium text-rose-600 dark:text-rose-400">{inviteError}</p>
          ) : null}
        </form>
      </Modal>

      <Modal
        open={createdAdmin !== null}
        onClose={() => setCreatedAdmin(null)}
        title="Admin created"
        description="Pass these sign-in details on privately. The PIN is only shown now."
        footer={<Button onClick={() => setCreatedAdmin(null)}>Done</Button>}
      >
        <dl className="space-y-2 text-[13.5px]">
          <div className="flex justify-between gap-3">
            <dt className="text-slate-500 dark:text-slate-400">Email</dt>
            <dd className="font-medium text-slate-900 dark:text-white">{createdAdmin?.email}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-slate-500 dark:text-slate-400">Temporary PIN</dt>
            <dd className="font-mono text-lg font-bold tracking-widest text-slate-900 dark:text-white">
              {createdAdmin?.tempPin}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-[12.5px] text-slate-500 dark:text-slate-400">
          They sign in at /admin/login and can change the PIN in Settings.
        </p>
      </Modal>

      <Modal
        open={promoteOpen}
        onClose={() => setPromoteOpen(false)}
        title="Make a member an admin"
        description="They keep their account and cohort, and can manage queues and cohorts."
        footer={
          <>
            <Button variant="ghost" onClick={() => setPromoteOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submitPromote} loading={promoting}>
              Make admin
            </Button>
          </>
        }
      >
        <form onSubmit={submitPromote}>
          <Input
            label="Member's email address"
            name="promote-email"
            type="email"
            value={promoteEmail}
            onChange={(event) => setPromoteEmail(event.target.value)}
          />
          {promoteError ? (
            <p className="mt-3 text-[13px] font-medium text-rose-600 dark:text-rose-400">{promoteError}</p>
          ) : null}
        </form>
      </Modal>

      <Modal
        open={removingAdmin !== null}
        onClose={() => setRemovingAdmin(null)}
        title="Remove admin"
        description="Their account is deleted. This cannot be undone."
        footer={
          <>
            <Button variant="ghost" onClick={() => setRemovingAdmin(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void confirmRemoveAdmin()}>
              Remove admin
            </Button>
          </>
        }
      >
        <p className="text-[13.5px] text-slate-600 dark:text-slate-300">
          Remove {removingAdmin ? adminName(removingAdmin) : 'this admin'} ({removingAdmin?.email})?
        </p>
      </Modal>

      <Modal
        open={capacityOpen}
        onClose={() => {
          setCapacityOpen(false)
          setCapacityQueue(null)
          setCapacityValue('')
        }}
        title="Update queue capacity"
        description="Set the maximum number of people allowed in this queue."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setCapacityOpen(false)
                setCapacityQueue(null)
                setCapacityValue('')
              }}
            >
              Cancel
            </Button>
            <Button onClick={submitCapacity}>Save capacity</Button>
          </>
        }
      >
        <form onSubmit={submitCapacity} className="space-y-4">
          <Input
            label="Capacity"
            name="queue-capacity"
            type="number"
            min="1"
            placeholder="20"
            value={capacityValue}
            onChange={(event) => setCapacityValue(event.target.value)}
            required
          />
          {capacityQueue ? (
            <p className="text-[13px] text-slate-500 dark:text-slate-400">
              Current capacity: <span className="font-medium">{capacityQueue.capacity}</span>
            </p>
          ) : null}
        </form>
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => {
          setDeleteOpen(false)
          setDeleteQueueId(null)
        }}
        title="Delete queue"
        description="This action cannot be undone. All queue data will be permanently removed."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setDeleteOpen(false)
                setDeleteQueueId(null)
              }}
            >
              Cancel
            </Button>
            <Button variant="danger" onClick={submitDelete}>
              Delete queue
            </Button>
          </>
        }
      >
        <p className="text-slate-600 dark:text-slate-400">
          Are you sure you want to delete this queue? Everyone in line loses their place. This cannot be undone.
        </p>
      </Modal>
    </div>
  )
}