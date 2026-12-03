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
  EmptyState,
  Input,
  Modal,
  Select,
  StatTile,
  Toggle,
} from '../components/ui'
import {
  IconActivity,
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
import type { AdminRecord, Role, WebhookRecord, Queue } from '../lib/types'
import { cn, formatDate, timeAgo } from '../lib/utils'
import { useAuthStore } from '../stores/auth'
import { useQueueStore } from '../stores/queue'
import { useUiStore } from '../stores/ui'
import { webhooksApi, superAdminApi, queuesApi } from '../api'

type TabId = 'queues' | 'admins' | 'webhooks'

const ALL_TABS: Array<{ id: TabId; label: string; icon: React.ReactNode; superAdminOnly?: boolean }> = [
  { id: 'queues', label: 'Queues', icon: <IconQueue className="h-4 w-4" /> },
  { id: 'admins', label: 'Admins', icon: <IconShield className="h-4 w-4" />, superAdminOnly: true },
  { id: 'webhooks', label: 'Webhooks', icon: <IconWebhook className="h-4 w-4" /> },
]

export function AdminPage() {
  const [tab, setTab] = useState<TabId>('queues')
  const queues = useQueueStore((state) => state.queues)
  const hydrateFromBackend = useQueueStore((state) => state.hydrateFromBackend)
  const cohorts = useQueueStore((state) => state.cohorts)
  const toggleQueue = useQueueStore((state) => state.toggleQueue)
  const closeQueue = useQueueStore((state) => state.closeQueue)
  const updateQueueCapacity = useQueueStore((state) => state.updateQueueCapacity)
  const deleteQueue = useQueueStore((state) => state.deleteQueue)
  const notify = useUiStore((state) => state.notify)
  const currentUser = useAuthStore((state) => state.user)
  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN'

  const visibleTabs = ALL_TABS.filter((item) => !item.superAdminOnly || isSuperAdmin)

  const [admins, setAdmins] = useState<AdminRecord[]>([])
  const [adminsLoading, setAdminsLoading] = useState(false)
  const [togglingAdminId, setTogglingAdminId] = useState<string | null>(null)
  const [webhooks, setWebhooks] = useState<WebhookRecord[]>([])
  const [webhooksLoading, setWebhooksLoading] = useState(true)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [invite, setInvite] = useState<{ firstName: string; lastName: string; email: string; role: Role; gender: 'MALE' | 'FEMALE'; phoneNumber: string }>({ firstName: '', lastName: '', email: '', role: 'ADMIN', gender: 'MALE', phoneNumber: '' })
  const [inviteError, setInviteError] = useState<string | null>(null)
  const [promoteOpen, setPromoteOpen] = useState(false)
  const [promoteAdminId, setPromoteAdminId] = useState<string | null>(null)
  const [promoteError, setPromoteError] = useState<string | null>(null)
  const [webhookOpen, setWebhookOpen] = useState(false)
  const [webhookForm, setWebhookForm] = useState({ endpoint: '', events: ['queue.opened'] })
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
    if (!isSuperAdmin && tab === 'admins') {
      setTab('queues')
    }
  }, [isSuperAdmin, tab])

  useEffect(() => {
    const hydrate = () => void hydrateFromBackend()
    hydrate()
    const id = window.setInterval(hydrate, 15000)
    window.addEventListener('focus', hydrate)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('focus', hydrate)
    }
  }, [hydrateFromBackend])

  useEffect(() => {
    let cancelled = false
    webhooksApi
      .getAll()
      .then((data) => {
        if (!cancelled) {
          setWebhooks(
            data.map((w) => ({
              id: w.id,
              endpoint: w.url,
              events: w.events,
              active: w.active,
              deliveries: 0,
              failures: 0,
              createdAt: w.createdAt,
            })),
          )
        }
      })
      .catch((error) => {
        if (!cancelled) {
          notify(error instanceof Error ? error.message : 'Failed to load webhooks', 'error')
        }
      })
      .finally(() => {
        if (!cancelled) setWebhooksLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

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

  const waiting = queues.reduce(
    (sum, queue) => sum + queue.entries.filter((entry) => entry.status === 'WAITING').length,
    0,
  )
  const served = queues.reduce(
    (sum, queue) => sum + queue.entries.filter((entry) => entry.status === 'SERVED').length,
    0,
  )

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
    if (!invite.phoneNumber.trim()) {
      setInviteError('Please enter a phone number.')
      return
    }
    try {
      const userName = invite.email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '')
      const tempPin = Math.floor(1000 + Math.random() * 9000).toString()
      await superAdminApi.createAdmin({
        firstName: invite.firstName.trim(),
        lastName: invite.lastName.trim(),
        userName: userName || invite.email.split('@')[0].toLowerCase(),
        email: invite.email.toLowerCase(),
        tempPin,
        gender: invite.gender,
        phoneNumber: invite.phoneNumber.trim(),
        whatsappNumber: invite.phoneNumber.trim(),
      })
      notify('Admin invited successfully')
      setInviteOpen(false)
      setInvite({ firstName: '', lastName: '', email: '', role: 'ADMIN', gender: 'MALE', phoneNumber: '' })
      setInviteError(null)
      // Refresh admins list from backend
      if (isSuperAdmin) {
        setAdminsLoading(true)
        try {
          const data = await superAdminApi.getAdmins()
          setAdmins(data)
        } finally {
          setAdminsLoading(false)
        }
      }
    } catch (error) {
      setInviteError(error instanceof Error ? error.message : 'Failed to send invitation.')
    }
  }

  const handlePromoteAdmin = async () => {
    if (!promoteAdminId) return
    try {
      const admin = admins.find((a) => a.id === promoteAdminId)
      if (!admin) return
      await superAdminApi.promoteAdmin(admin.email)
      setAdmins((current) =>
        current.map((item) =>
          item.id === promoteAdminId ? { ...item, role: 'SUPER_ADMIN' } : item,
        ),
      )
      notify(`${[admin.firstName, admin.lastName].filter(Boolean).join(" ") || admin.username || admin.userName || admin.email || "Unknown"} promoted to super admin`, 'success')
      setPromoteOpen(false)
      setPromoteAdminId(null)
      setPromoteError(null)
    } catch (error) {
      setPromoteError(error instanceof Error ? error.message : 'Failed to promote admin.')
    }
  }

  const submitWebhook = (event: React.FormEvent) => {
    event.preventDefault()
    if (!/^https?:\/\/.+/.test(webhookForm.endpoint)) {
      notify('Enter a valid https endpoint.', 'error')
      return
    }
    setWebhooks((current) => [
      {
        id: `wh_${Date.now()}`,
        endpoint: webhookForm.endpoint,
        events: webhookForm.events,
        active: true,
        deliveries: 0,
        failures: 0,
        createdAt: new Date().toISOString(),
      },
      ...current,
    ])
    notify('Webhook added')
    setWebhookOpen(false)
    setWebhookForm({ endpoint: '', events: ['queue.opened'] })
  }

  const openCapacityModal = (queue: { id: string; name: string; capacity: number }) => {
    setCapacityQueue(queue)
    setCapacityValue(String(queue.capacity))
    setCapacityOpen(true)
  }

  const submitCapacity = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!capacityQueue) return
    const newCapacity = Math.max(1, Number(capacityValue) || 1)
    try {
      await updateQueueCapacity(capacityQueue.id, newCapacity)
      notify(`Capacity updated to ${newCapacity}`)
    } catch {
      notify('Failed to update capacity', 'error')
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
    } catch {
      notify('Failed to delete queue', 'error')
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
    try {
      if (queue.isOpen) {
        await closeQueue(queue.id)
      } else {
        await toggleQueue(queue.id)
      }
      notify(`${queue.name} ${queue.isOpen ? 'closed' : 'opened'}`, 'success')
    } catch {
      notify(`Could not ${queue.isOpen ? 'close' : 'open'} ${queue.name}`, 'error')
    }
  }

  const handleToggleAdminStatus = async (admin: AdminRecord) => {
    if (!admin || !admin.id) return
    if (admin.id === currentUser?.id) {
      notify('You cannot disable your own account', 'error')
      return
    }
    try {
      setTogglingAdminId(admin.id)
      const isActive = admin.status === 'ACTIVE'
      if (isActive) {
        await superAdminApi.suspendAdmin(admin.id)
      } else {
        await superAdminApi.activateAdmin(admin.id)
      }
      const nextStatus = isActive ? 'SUSPENDED' : 'ACTIVE'
      setAdmins((current) =>
        current.map((item) => (item.id === admin.id ? { ...item, status: nextStatus, active: nextStatus === 'ACTIVE' } : item)),
      )
      notify(
        nextStatus === 'ACTIVE' ? `${[admin.firstName, admin.lastName].filter(Boolean).join(" ") || admin.username || admin.userName || admin.email || "Unknown"} enabled` : `${[admin.firstName, admin.lastName].filter(Boolean).join(" ") || admin.username || admin.userName || admin.email || "Unknown"} disabled`,
        'info',
      )
    } catch {
      notify('Failed to update admin status', 'error')
    } finally {
      setTogglingAdminId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Manage"
        title="Admin console"
        description="Keep queues healthy, manage admins and wire up event delivery."
        actions={
          isSuperAdmin ? (
            <Badge tone="violet" dot>
              {Array.isArray(admins) ? admins.filter((admin) => admin.status === 'ACTIVE').length : 0} active admins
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
            <StatTile label="People waiting" value={waiting} icon={IconUsers} tone="brand" hint="across all cohorts" />
            <StatTile label="Served today" value={served} icon={IconCheckCircle} tone="violet" hint="completed entries" />
            <StatTile
              label="Avg service"
              value={`${Math.round(queues.reduce((sum, queue) => sum + queue.avgServiceMinutes, 0) / Math.max(1, queues.length))}m`}
              icon={IconClock}
              tone="warning"
              hint="per person"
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
                    <th className="px-3 py-2.5 font-semibold">Cohort</th>
                    <th className="px-3 py-2.5 font-semibold">Waiting</th>
                    <th className="px-3 py-2.5 font-semibold">Avg</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {queues.map((queue) => {
                    const count = queue.entries.filter((entry) => entry.status === 'WAITING').length
                    return (
                      <tr key={queue.id} className="text-[13px] hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-3">
                          <Link
                            to={`/app/queues/${queue.id}`}
                            className="font-medium text-slate-900 hover:text-brand-600 dark:text-white dark:hover:text-brand-400"
                          >
                            {queue.name}
                          </Link>
                          <p className="text-[11px] text-slate-400 dark:text-slate-500">
                            {queue.capacity} capacity{queue.queueDate ? ` · ${queue.queueDate}` : ''}
                            {queue.recurring ? ' · Recurring daily' : ''}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-slate-500 dark:text-slate-400">
                          {cohorts.find((cohort) => cohort.id === queue.cohortId)?.name ?? '—'}
                        </td>
                        <td className="px-3 py-3 font-medium text-slate-700 dark:text-slate-300">{count}</td>
                        <td className="px-3 py-3 text-slate-500 dark:text-slate-400">{queue.avgServiceMinutes}m</td>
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
                              onClick={() => openCapacityModal({ id: queue.id, name: queue.name, capacity: queue.capacity })}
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
              <Button size="sm" leftIcon={<IconPlus className="h-3.5 w-3.5" />} onClick={() => setInviteOpen(true)}>
                Invite admin
              </Button>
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
                  <th className="px-3 py-2.5 font-semibold">Last active</th>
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
                    const isActive = admin.status === 'ACTIVE'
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
                                  ? `Click to disable ${[admin.firstName, admin.lastName].filter(Boolean).join(" ") || admin.username || admin.userName || admin.email || "Unknown"}`
                                  : `Click to enable ${[admin.firstName, admin.lastName].filter(Boolean).join(" ") || admin.username || admin.userName || admin.email || "Unknown"}`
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
                              <span className="text-[10px] text-slate-400 dark:text-slate-500">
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
                          {admin.lastActive ? timeAgo(admin.lastActive) : '—'}
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {admin.hasBoundDevice ? (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-amber-500 hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-500/10"
                                aria-label={`Reset device for ${[admin.firstName, admin.lastName].filter(Boolean).join(" ") || admin.username || admin.userName || admin.email || "Unknown"}`}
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
                                    notify(`Device binding reset for ${[admin.firstName, admin.lastName].filter(Boolean).join(" ") || admin.username || admin.userName || admin.email || "Unknown"}`, 'success')
                                  } catch {
                                    notify('Failed to reset device', 'error')
                                  }
                                }}
                              >
                                <IconRotateCw className="h-4 w-4" />
                              </Button>
                            ) : null}
                            {!isSelf ? (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-rose-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                                aria-label={`Remove ${[admin.firstName, admin.lastName].filter(Boolean).join(" ") || admin.username || admin.userName || admin.email || "Unknown"}`}
                                onClick={async () => {
                                  try {
                                    await superAdminApi.deleteAdmin(admin.id)
                                    setAdmins((current) => current.filter((item) => item.id !== admin.id))
                                    notify(`${[admin.firstName, admin.lastName].filter(Boolean).join(" ") || admin.username || admin.userName || admin.email || "Unknown"} removed`, 'info')
                                  } catch {
                                    notify('Failed to delete admin', 'error')
                                  }
                                }}
                              >
                                <IconTrash className="h-4 w-4" />
                              </Button>
                            ) : null}
                            {isSuperAdmin && !isSelf && admin.role !== 'SUPER_ADMIN' ? (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-violet-500 hover:bg-violet-50 hover:text-violet-600 dark:hover:bg-violet-500/10"
                                disabled={togglingAdminId !== null}
                                aria-label={`Promote ${[admin.firstName, admin.lastName].filter(Boolean).join(" ") || admin.username || admin.userName || admin.email || "Unknown"} to super admin`}
                                onClick={() => {
                                  setPromoteAdminId(admin.id)
                                  setPromoteOpen(true)
                                }}
                              >
                                <IconShield className="h-4 w-4" />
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

      {tab === 'webhooks' ? (
        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Webhooks"
              description="Send queue events to your own systems."
              action={
                <Button size="sm" leftIcon={<IconPlus className="h-3.5 w-3.5" />} onClick={() => setWebhookOpen(true)}>
                  Add webhook
                </Button>
              }
            />
          </Card>

          {webhooksLoading ? (
            <Card>
              <div className="flex items-center justify-center py-12">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
                <span className="ml-3 text-slate-500 dark:text-slate-400">Loading webhooks...</span>
              </div>
            </Card>
          ) : webhooks.length === 0 ? (
            <Card>
              <EmptyState
                icon={<IconWebhook className="h-5 w-5" />}
                title="No webhooks yet"
                description="Add an endpoint to start receiving queue events."
              />
            </Card>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {webhooks.map((webhook) => (
                <Card key={webhook.id} className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[12.5px] font-medium text-slate-900 dark:text-white">
                        {webhook.endpoint}
                      </p>
                      <p className="mt-1 text-[11.5px] text-slate-500 dark:text-slate-400">
                        Added {formatDate(webhook.createdAt)}
                      </p>
                    </div>
                    <Toggle
                      checked={webhook.active}
                      label="Toggle webhook"
                      onChange={(next) => {
                        setWebhooks((current) =>
                          current.map((item) => (item.id === webhook.id ? { ...item, active: next } : item)),
                        )
                        notify(next ? 'Webhook enabled' : 'Webhook disabled', 'info')
                      }}
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {webhook.events.map((event) => (
                      <span
                        key={event}
                        className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                      >
                        {event}
                      </span>
                    ))}
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                    <div>
                      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Deliveries</p>
                      <p className="mt-0.5 text-[13px] font-semibold text-slate-800 dark:text-slate-200">
                        {webhook.deliveries.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Failures</p>
                      <p
                        className={cn(
                          'mt-0.5 text-[13px] font-semibold',
                          webhook.failures > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400',
                        )}
                      >
                        {webhook.failures}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between">
                    <Badge tone={webhook.active ? 'success' : 'neutral'} dot>
                      {webhook.active ? 'Active' : 'Paused'}
                    </Badge>
                    <div className="flex gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        leftIcon={<IconActivity className="h-3.5 w-3.5" />}
                        onClick={() => {
                          setWebhooks((current) =>
                            current.map((item) =>
                              item.id === webhook.id ? { ...item, deliveries: item.deliveries + 1 } : item,
                            ),
                          )
                          notify('Test event delivered')
                        }}
                      >
                        Send test
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                        aria-label="Delete webhook"
                        onClick={() => {
                          setWebhooks((current) => current.filter((item) => item.id !== webhook.id))
                          notify('Webhook removed', 'info')
                        }}
                      >
                        <IconTrash className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : null}

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite an admin"
        description="They will get an email with a secure sign-up link."
        footer={
          <>
            <Button variant="ghost" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submitInvite}>Send invite</Button>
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
            label="Phone number"
            name="invite-phone"
            type="tel"
            placeholder="+234..."
            value={invite.phoneNumber}
            onChange={(event) => setInvite({ ...invite, phoneNumber: event.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Role"
              name="invite-role"
              value={invite.role}
              onChange={(event) => setInvite({ ...invite, role: event.target.value as Role })}
            >
              <option value="ADMIN">Admin</option>
              {isSuperAdmin ? <option value="SUPER_ADMIN">Super admin</option> : null}
            </Select>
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
        open={promoteOpen}
        onClose={() => setPromoteOpen(false)}
        title="Promote to super admin"
        description="This will grant full super admin privileges across all queues and admin settings."
        footer={
          <>
            <Button variant="ghost" onClick={() => setPromoteOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handlePromoteAdmin} loading={togglingAdminId !== null}>
              Promote
            </Button>
          </>
        }
      >
        <p className="text-slate-600 dark:text-slate-400">
          Promote this admin to super admin? They will be able to manage all admins, queues, and webhooks.
        </p>
        {promoteError ? (
          <p className="text-[13px] font-medium text-rose-600 dark:text-rose-400">{promoteError}</p>
        ) : null}
      </Modal>

      <Modal
        open={webhookOpen}
        onClose={() => setWebhookOpen(false)}
        title="Add a webhook"
        description="We will POST a JSON payload to this endpoint."
        footer={
          <>
            <Button variant="ghost" onClick={() => setWebhookOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submitWebhook}>Add webhook</Button>
          </>
        }
      >
        <form onSubmit={submitWebhook} className="space-y-4">
          <Input
            label="Endpoint URL"
            name="webhook-endpoint"
            placeholder="https://example.com/hooks/qin"
            value={webhookForm.endpoint}
            onChange={(event) => setWebhookForm({ ...webhookForm, endpoint: event.target.value })}
          />
          <div>
            <p className="mb-1.5 text-[13px] font-medium text-slate-700 dark:text-slate-300">Events</p>
            <div className="grid grid-cols-2 gap-2">
              {['queue.opened', 'queue.closed', 'entry.joined', 'entry.called', 'entry.served', 'entry.skipped'].map(
                (event) => {
                  const checked = webhookForm.events.includes(event)
                  return (
                    <label
                      key={event}
                      className={cn(
                        'flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 font-mono text-[11px] transition-colors',
                        checked
                          ? 'border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-300'
                          : 'border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(event_) =>
                          setWebhookForm((current) => ({
                            ...current,
                            events: event_.target.checked
                              ? [...current.events, event]
                              : current.events.filter((item) => item !== event),
                          }))
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600"
                      />
                      {event}
                    </label>
                  )
                },
              )}
            </div>
          </div>
        </form>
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
          Are you sure you want to delete this queue? This will remove all entries and cannot be undone.
        </p>
      </Modal>
    </div>
  )
}