import { create } from 'zustand'
import type { ActiveTicket, Cohort, Queue, QueueEntry } from '../lib/types'
import { isAdmin } from '../lib/auth'
import { loadJSON, loadRecords, debouncedSaveJSON } from '../lib/persist'
import { normalizeJoinCode } from '../lib/utils'
import { useNotificationStore } from './notifications'
import {
  ApiError,
  loadTokens,
  callNext as callNextOnBackend,
  checkIn as checkInOnBackend,
  checkOut as checkOutOnBackend,
  enterQueue,
  exitQueue,
  fetchAllQueues,
  fetchQueueById,
  fetchQueueUsers,
  fetchTicket,
  fetchTodayQueues,
  createQueueOnBackend,
  fetchCohorts,
  closeQueue as closeQueueOnBackend,
  normalizeBackendQueue,
  reopenQueue as reopenQueueOnBackend,
  serveUser,
  skipUser,
  type BackendQueueUser,
  type BackendQueue,
  type BackendTicket,
  getCachedProfilePictureUrl,
  setCachedProfilePictureUrl,
} from '../lib/api'
import { cohortsApi, queuesApi } from '../api'
import { toTimeInput } from '../lib/queueHours'

const KEY = 'qin:data:v3'
const STORAGE_VERSION = 4

interface PersistedData {
  cohorts: Cohort[]
  queues: Queue[]
  activeTicket: ActiveTicket | null
}

const emptySeed: PersistedData = {
  cohorts: [],
  queues: [],
  activeTicket: null,
}

/** Today's date where the queues are run, matching the backend's calendar. */
export function todayISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date())
}

export function migrateStorage(): PersistedData {
  const stored = loadJSON<Partial<PersistedData> | null>(KEY, null)
  const version = parseInt(localStorage.getItem('qin:version') ?? '0', 10)
  if (version < STORAGE_VERSION) {
    localStorage.setItem('qin:version', String(STORAGE_VERSION))
    return emptySeed
  }
  const ticket = stored?.activeTicket
  return {
    cohorts: loadRecords<Cohort>(stored?.cohorts, ['id', 'name']),
    queues: loadRecords<Queue>(stored?.queues, ['id', 'name']).map((queue) => ({
      ...queue,
      entries: loadRecords<QueueEntry>(queue.entries, ['id', 'name']),
    })),
    activeTicket: typeof ticket?.queueId === 'string' ? ticket : null,
  }
}

export type JoinResult =
  | 'joined'
  | 'already-in-queue'
  | 'closed'
  | 'full'
  | 'missing'
  | 'invalid-code'
  | 'select-queue'

export function joinResultMessage(result: JoinResult): string {
  switch (result) {
    case 'joined':
      return 'You joined the queue — we will keep you posted.'
    case 'already-in-queue':
      return 'Leave your current queue first.'
    case 'closed':
      return 'This queue is closed right now.'
    case 'full':
      return 'This queue is full — try again once someone is served.'
    case 'invalid-code':
      return 'That code does not match any open queue.'
    case 'select-queue':
      return 'Multiple active queues available. Please select a queue.'
    default:
      return 'That queue could not be found.'
  }
}

/** Map backend queue user/entry to frontend entry. */
export function mapBackendUserToEntry(user: BackendQueueUser): QueueEntry {
  const id = user.userId ?? user.id ?? user.username
  const avatar = user.profilePictureUrl ?? getCachedProfilePictureUrl(id) ?? undefined
  if (user.profilePictureUrl) setCachedProfilePictureUrl(id, user.profilePictureUrl)

  return {
    id,
    userId: user.userId ?? user.id,
    name: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.username || 'Unknown',
    joinedAt: user.joinedAt ?? '',
    calledAt: user.calledAt ?? null,
    position: user.numberInQueue,
    status: 'WAITING',
    avatar,
    role: user.role,
    gender: user.gender ?? undefined,
    cohort: user.cohortName ?? user.cohort,
    whatsAppNumber: user.whatsAppNumber ?? undefined,
    checkedIn: Boolean(user.checkedIn),
  }
}

/** Map a backend queue to the frontend shape, keeping a line that was already loaded. */
function mapBackendQueue(backend: BackendQueue, known?: Queue): Queue {
  const queueDate = (backend.queueDate ?? backend.createdAt)?.slice(0, 10) ?? null
  return {
    id: backend.id,
    name: backend.name?.trim() || 'Queue',
    description: backend.recurring
      ? 'Opens again every day. Join with the code shown by the admin.'
      : 'Join with the code shown by the admin.',
    capacity: backend.maxCapacity,
    isOpen: Boolean(backend.isOpen),
    isFull: Boolean(backend.isFull),
    recurring: Boolean(backend.recurring),
    queueDate,
    // Without a set time the server estimates waits at 2 minutes a person.
    avgServiceMinutes: backend.serviceTimeMinutes || 2,
    serviceTimeMinutes: backend.serviceTimeMinutes ?? undefined,
    gracePeriodMinutes: backend.gracePeriodMinutes ?? undefined,
    opensAt: toTimeInput(backend.opensAt) || undefined,
    closesAt: toTimeInput(backend.closesAt) || undefined,
    createdAt: backend.createdAt ?? backend.createdDate ?? '',
    currentOccupants: backend.currentOccupants ?? 0,
    availableSpace: backend.availableSpace ?? 0,
    entries: known?.entries ?? [],
  }
}

function mapQueues(list: BackendQueue[], known: Queue[]): Queue[] {
  const knownById = new Map(known.map((queue) => [queue.id, queue]))
  const unique = new Map(list.map((queue) => [queue.id, queue]))
  return [...unique.values()].map((queue) => mapBackendQueue(queue, knownById.get(queue.id)))
}

function upsertQueue(queues: Queue[], backend: BackendQueue): Queue[] {
  const known = queues.find((queue) => queue.id === backend.id)
  const next = mapBackendQueue(backend, known)
  return known ? queues.map((queue) => (queue.id === next.id ? next : queue)) : [next, ...queues]
}

function mapTicket(ticket: BackendTicket): ActiveTicket {
  return {
    queueId: ticket.queue.id,
    entryId: ticket.entry.userId ?? ticket.entry.username,
    joinedAt: ticket.entry.joinedAt ?? '',
    position: ticket.entry.numberInQueue,
    checkedIn: Boolean(ticket.entry.checkedIn),
    called: Boolean(ticket.entry.calledAt),
    estimatedWaitMinutes: ticket.estimatedWaitMinutes,
  }
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

/** Put a problem in the notification list; the caller decides whether to also show a toast. */
function report(title: string, message: string): void {
  useNotificationStore.getState().push(title, message, 'SYSTEM')
}

/** Throws when signed out, so a page can never report success for something that did not happen. */
function requireSession(action: string): string {
  const tokens = loadTokens()
  if (!tokens) throw new Error(`Please sign in to ${action}`)
  return tokens.userId
}

export interface QueueInput {
  name: string
  capacity: number
  recurring?: boolean
  serviceTimeMinutes?: number
  gracePeriodMinutes?: number
  opensAt?: string
  closesAt?: string
}

interface QueueState extends PersistedData {
  lastJoinError: string | null
  /** Why the last sync failed, or null when the data is current. */
  syncError: string | null
  /** Reload what this user can see: every queue for admins, today's for members. */
  refresh: () => Promise<void>
  hydrateFromBackend: () => Promise<void>
  hydrateTodayQueues: () => Promise<void>
  refreshTicket: () => Promise<void>
  /** Load one queue and, where the user may see it, the people in line. */
  loadEntries: (queueId: string) => Promise<void>
  joinByCode: (code: string, queueId?: string) => Promise<JoinResult>
  /** The actions below reject with a readable message when the backend refuses. */
  leaveQueue: () => Promise<void>
  checkIn: () => Promise<void>
  checkOut: () => Promise<void>
  /** Resolves to the name of the person called, or null when nobody is left. */
  callNext: (queueId: string) => Promise<string | null>
  serveEntry: (queueId: string, userId: string) => Promise<void>
  skipEntry: (queueId: string, userId: string) => Promise<void>
  /** Resolve to whether the backend accepted the change; failures are reported as notifications. */
  toggleQueue: (queueId: string) => Promise<boolean>
  closeQueue: (queueId: string) => Promise<boolean>
  addCohort: (name: string, description: string) => Promise<void>
  updateCohort: (id: string, name: string, description: string) => Promise<void>
  enableCohort: (id: string) => Promise<void>
  disableCohort: (id: string) => Promise<void>
  deleteCohort: (id: string) => Promise<void>
  addQueue: (input: QueueInput) => Promise<void>
  /** Saves all settings at once; the ones left out are removed. */
  updateQueue: (queueId: string, input: QueueInput) => Promise<void>
  updateQueueServiceTime: (queueId: string, serviceTimeMinutes: number, gracePeriodMinutes: number) => Promise<void>
  updateQueueHours: (queueId: string, opensAt: string, closesAt: string) => Promise<void>
  deleteQueue: (queueId: string) => Promise<void>
}

export const useQueueStore = create<QueueState>((set, get) => {
  /** Update state and the offline copy together. */
  const commit = (patch: Partial<PersistedData>) => {
    set(patch)
    const { cohorts, queues, activeTicket } = get()
    debouncedSaveJSON(KEY, { cohorts, queues, activeTicket })
  }

  const patchQueue = (queueId: string, patch: Partial<Queue>) =>
    commit({ queues: get().queues.map((queue) => (queue.id === queueId ? { ...queue, ...patch } : queue)) })

  const sync = async (load: () => Promise<{ queues: BackendQueue[] }>) => {
    if (!loadTokens()) return
    try {
      const { queues } = await load()
      // Signed out while loading: do not put the old account's data back.
      if (!loadTokens()) return
      commit({ queues: mapQueues(queues ?? [], get().queues) })
      set({ syncError: null })
    } catch (error) {
      set({ syncError: errorMessage(error, 'Could not load queues.') })
      return
    }
    await get().refreshTicket()
  }

  const loadCohorts = async () => {
    const list = isAdmin() ? await cohortsApi.getAdminCohorts() : await fetchCohorts()
    commit({
      cohorts: list.map((cohort) => ({
        id: cohort.id,
        name: cohort.name,
        description: ('description' in cohort && (cohort.description as string | undefined)) || '',
        memberCount: 'memberCount' in cohort ? (cohort.memberCount as number | undefined) : undefined,
        createdAt: '',
        isActive: !('isActive' in cohort) || Boolean(cohort.isActive),
      })),
    })
  }

  const patchCohort = (id: string, change: Partial<Cohort>) =>
    commit({ cohorts: get().cohorts.map((cohort) => (cohort.id === id ? { ...cohort, ...change } : cohort)) })

  /** The change is already saved by now, so failing to refresh the list must not look like a failed change. */
  const refreshCohorts = () => loadCohorts().catch(() => {})

  /** After an action on a line, show the server's version of it. */
  const reloadLine = async (queueId: string) => {
    await Promise.all([get().loadEntries(queueId), get().refreshTicket()])
  }

  const setOpen = async (queueId: string, open: boolean): Promise<boolean> => {
    const verb = open ? 'open' : 'close'
    try {
      await (open ? reopenQueueOnBackend : closeQueueOnBackend)(queueId)
    } catch (error) {
      report(open ? 'Open failed' : 'Close failed', errorMessage(error, `Failed to ${verb} queue`))
      return false
    }
    patchQueue(queueId, { isOpen: open })
    return true
  }

  return {
    ...migrateStorage(),
    lastJoinError: null,
    syncError: null,

    refresh: () => (isAdmin() ? get().hydrateFromBackend() : get().hydrateTodayQueues()),

    hydrateFromBackend: async () => {
      await Promise.all([sync(fetchAllQueues), loadTokens() ? loadCohorts().catch(() => {}) : undefined])
    },

    hydrateTodayQueues: () => sync(fetchTodayQueues),

    refreshTicket: async () => {
      const userId = loadTokens()?.userId
      if (!userId) return
      try {
        const ticket = await fetchTicket(userId)
        if (!loadTokens()) return
        commit(
          ticket
            ? { activeTicket: mapTicket(ticket), queues: upsertQueue(get().queues, ticket.queue) }
            : { activeTicket: null },
        )
      } catch {
        // Keep the last known ticket; the next sync retries.
      }
    },

    loadEntries: async (queueId) => {
      if (!loadTokens()) return
      const backend = await fetchQueueById(queueId).catch((error: unknown) => {
        // Deleted queues disappear; anything else is temporary.
        if (error instanceof ApiError && error.status === 404) {
          commit({ queues: get().queues.filter((queue) => queue.id !== queueId) })
        }
        return null
      })
      if (!backend || !loadTokens()) return
      commit({ queues: upsertQueue(get().queues, backend) })
      if (!isAdmin() && get().activeTicket?.queueId !== queueId) {
        patchQueue(queueId, { entries: [] })
        return
      }
      try {
        const users = await fetchQueueUsers(queueId)
        patchQueue(queueId, {
          entries: users.map(mapBackendUserToEntry).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
        })
      } catch {
        // The next sync retries.
      }
    },

    joinByCode: async (code, queueId) => {
      set({ lastJoinError: null })
      const normalized = normalizeJoinCode(code)
      if (!normalized) return 'invalid-code'

      const tokens = loadTokens()
      if (!tokens) {
        set({ lastJoinError: 'Please sign in to join a queue.' })
        return 'invalid-code'
      }
      if (get().activeTicket) return 'already-in-queue'

      const open = getJoinableQueues(get().queues)
      if (!queueId && open.length > 1) return 'select-queue'

      try {
        await enterQueue(tokens.userId, normalized, queueId ?? open[0]?.id)
      } catch (error) {
        const message = errorMessage(error, 'Could not reach the server. Try again shortly.')
        set({ lastJoinError: message })
        return /multiple active queues/i.test(message) ? 'select-queue' : 'invalid-code'
      }
      await get().refreshTicket()
      return 'joined'
    },

    leaveQueue: async () => {
      const queueId = get().activeTicket?.queueId
      await exitQueue(requireSession('leave the queue'))
      commit({ activeTicket: null })
      if (queueId) await get().loadEntries(queueId)
    },

    checkIn: async () => {
      await checkInOnBackend(requireSession('check in'))
      await get().refreshTicket()
    },

    checkOut: async () => {
      const queueId = get().activeTicket?.queueId
      await checkOutOnBackend(requireSession('check out'))
      // Only the front of the line finishes here; further back this undoes the check-in.
      await get().refreshTicket()
      if (queueId) await get().loadEntries(queueId)
    },

    callNext: async (queueId) => {
      requireSession('call the next person')
      const { called } = await callNextOnBackend(queueId)
      await reloadLine(queueId)
      return called ? mapBackendUserToEntry(called).name : null
    },

    serveEntry: async (queueId, userId) => {
      requireSession('serve people')
      await serveUser(queueId, userId)
      await reloadLine(queueId)
    },

    skipEntry: async (queueId, userId) => {
      requireSession('skip people')
      await skipUser(queueId, userId)
      await reloadLine(queueId)
    },

    toggleQueue: async (queueId) => {
      const current = get().queues.find((queue) => queue.id === queueId)
      if (!current) return false
      if (!loadTokens()) {
        report('Not authenticated', 'Please sign in to toggle queues')
        return false
      }
      return setOpen(queueId, !current.isOpen)
    },

    closeQueue: async (queueId) => {
      if (!loadTokens()) {
        report('Not authenticated', 'Please sign in to close queues')
        return false
      }
      return setOpen(queueId, false)
    },

    addCohort: async (name, description) => {
      requireSession('create cohorts')
      await cohortsApi.createCohort({ name, description })
      await refreshCohorts()
    },

    updateCohort: async (id, name, description) => {
      requireSession('edit cohorts')
      await cohortsApi.updateCohort(id, { name, description })
      patchCohort(id, { name, description })
      await refreshCohorts()
    },

    enableCohort: async (id) => {
      requireSession('enable cohorts')
      await cohortsApi.enableCohort(id)
      patchCohort(id, { isActive: true })
      await refreshCohorts()
    },

    disableCohort: async (id) => {
      requireSession('disable cohorts')
      await cohortsApi.disableCohort(id)
      patchCohort(id, { isActive: false })
      await refreshCohorts()
    },

    deleteCohort: async (id) => {
      requireSession('delete cohorts')
      await cohortsApi.deleteCohort(id)
      commit({ cohorts: get().cohorts.filter((cohort) => cohort.id !== id) })
    },

    addQueue: async (input) => {
      requireSession('create a queue')
      const created = await createQueueOnBackend({
        maxCapacity: input.capacity,
        name: input.name,
        recurring: input.recurring,
        serviceTimeMinutes: input.serviceTimeMinutes,
        gracePeriodMinutes: input.gracePeriodMinutes,
        opensAt: input.opensAt || null,
        closesAt: input.closesAt || null,
      })
      if (!created) throw new Error('The server did not return the new queue.')
      commit({ queues: upsertQueue(get().queues, created) })
    },

    updateQueue: async (queueId, input) => {
      requireSession('edit queues')
      const saved = await queuesApi.update(queueId, {
        name: input.name,
        maxCapacity: input.capacity,
        recurring: Boolean(input.recurring),
        serviceTimeMinutes: input.serviceTimeMinutes ?? null,
        gracePeriodMinutes: input.gracePeriodMinutes ?? null,
        opensAt: input.opensAt || null,
        closesAt: input.closesAt || null,
      })
      // New hours can open or close the queue at once, so take the server's version of it.
      const updated = normalizeBackendQueue(saved)
      if (updated) commit({ queues: upsertQueue(get().queues, updated) })
    },

    updateQueueServiceTime: async (queueId, serviceTimeMinutes, gracePeriodMinutes) => {
      requireSession('update service time')
      await queuesApi.updateServiceTime(queueId, serviceTimeMinutes, gracePeriodMinutes)
      patchQueue(queueId, { serviceTimeMinutes, gracePeriodMinutes, avgServiceMinutes: serviceTimeMinutes })
    },

    updateQueueHours: async (queueId, opensAt, closesAt) => {
      requireSession('change queue hours')
      // New hours can open or close the queue at once, so take the server's version of it.
      const updated = normalizeBackendQueue(await queuesApi.updateHours(queueId, opensAt || null, closesAt || null))
      if (updated) commit({ queues: upsertQueue(get().queues, updated) })
    },

    deleteQueue: async (queueId) => {
      requireSession('delete queues')
      await queuesApi.deleteQueue(queueId)
      const { queues, activeTicket } = get()
      commit({
        queues: queues.filter((queue) => queue.id !== queueId),
        activeTicket: activeTicket?.queueId === queueId ? null : activeTicket,
      })
    },
  }
})

/** Whether a queue can still be changed: earlier days' queues are finished. */
export function isEditable(queue: Queue, date = todayISO()): boolean {
  return !queue.queueDate || queue.queueDate === date
}

export function totalWaiting(queues: Queue[]): number {
  return queues.reduce((sum, queue) => sum + (queue.currentOccupants ?? 0), 0)
}

export function getJoinableQueues(queues: Queue[], date = todayISO()): Queue[] {
  return queues.filter((queue) => queue.isOpen && (!queue.queueDate || queue.queueDate === date))
}
