import { create } from 'zustand'
import type { ActiveTicket, Cohort, Queue, QueueEntry } from '../lib/types'
import { loadJSON, debouncedSaveJSON } from '../lib/persist'
import { uid, normalizeJoinCode } from '../lib/utils'
import { useNotificationStore } from './notifications'
import {
  ApiError,
  loadTokens,
  enterQueue,
  exitQueue,
  fetchAllQueues,
  fetchTodayQueues,
  createQueueOnBackend,
  fetchCohorts,
  closeQueue as closeQueueOnBackend,
  type BackendQueueUser,
  type BackendQueue,
  getCachedProfilePictureUrl,
  setCachedProfilePictureUrl,
} from '../lib/api'
import { cohortsApi } from '../api'

const KEY = 'qin:data:v3'
const STORAGE_VERSION = 3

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

function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

function migrateStorage(): PersistedData {
  const stored = loadJSON<PersistedData>(KEY, emptySeed)
  const version = parseInt(localStorage.getItem('qin:version') ?? '0', 10)
  if (version < STORAGE_VERSION) {
    localStorage.setItem('qin:version', String(STORAGE_VERSION))
    return emptySeed
  }
  return stored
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

function joinableQueues(queues: Queue[], date = todayISO()): Queue[] {
  return queues.filter((q) => q.isOpen && (q.queueDate ? q.queueDate === date : true))
}

/** Map backend queue user/entry to frontend entry. */
function mapBackendUserToEntry(user: BackendQueueUser): QueueEntry {
  const id = user.id ?? user.username
  const avatar = user.profilePictureUrl ?? getCachedProfilePictureUrl(id) ?? undefined
  if (user.profilePictureUrl) setCachedProfilePictureUrl(id, user.profilePictureUrl)

  const name =
    (user.firstName || user.lastName)
      ? `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim()
      : user.username

  return {
    id: `bqe_${id}`,
    name,
    joinedAt: new Date().toISOString(),
    status: user.checkedIn ? 'SERVED' : 'WAITING',
    avatar,
    role: user.role,
    gender: user.gender ?? undefined,
    cohort: user.cohort,
    whatsAppNumber: user.whatsAppNumber,
    checkedIn: Boolean(user.checkedIn),
  }
}

/** Map a backend queue to the frontend Queue shape. */
function mapBackendQueue(backend: BackendQueue, index = 0, users?: BackendQueueUser[]): Queue {
  const name = backend.name?.trim() || `Queue ${index + 1}`
  // Normalize queueDate to date-only (YYYY-MM-DD) to match todayISO() comparisons.
  const rawDate = backend.queueDate ?? (backend.createdAt ? backend.createdAt.slice(0, 10) : null)
  const queueDate = rawDate ? rawDate.slice(0, 10) : null
  return {
    id: backend.id,
    cohortId: 'cohort_live',
    name,
    description: backend.recurring ? `Recurring queue${queueDate ? ` · ${queueDate}` : ''}` : 'Queueni live queue — join with the rotating access code.',
    capacity: backend.maxCapacity,
    isOpen: Boolean(backend.isOpen),
    isFull: Boolean(backend.isFull),
    recurring: Boolean(backend.recurring),
    queueDate,
    avgServiceMinutes: backend.serviceTimeMinutes ?? 6,
    serviceTimeMinutes: backend.serviceTimeMinutes,
    gracePeriodMinutes: backend.gracePeriodMinutes,
    joinCode: 'TOTP',
    createdAt: backend.createdAt ?? backend.createdDate ?? new Date().toISOString(),
    entries: (users ?? [])
      .filter((user) => user.inQueue !== false && !user.checkedIn)
      .sort((a, b) => (a.numberInQueue ?? 0) - (b.numberInQueue ?? 0))
      .map((user) => mapBackendUserToEntry(user)),
  }
}

interface QueueState extends PersistedData {
  lastJoinError: string | null
  joinQueue: (queueId: string, name: string, avatar?: string) => JoinResult
  joinByCode: (code: string, name: string, avatar?: string, queueId?: string) => Promise<JoinResult>
  leaveQueue: () => Promise<void>
  hydrateFromBackend: () => Promise<void>
  hydrateTodayQueues: () => Promise<void>
  callNext: (queueId: string) => void
  serveEntry: (queueId: string, entryId: string) => void
  skipEntry: (queueId: string, entryId: string) => void
  toggleQueue: (queueId: string) => Promise<void>
  addCohort: (name: string, description: string) => void
  enableCohort: (id: string) => Promise<void>
  disableCohort: (id: string) => Promise<void>
  deleteCohort: (id: string) => Promise<void>
  addQueue: (input: {
    name: string
    cohortId?: string
    description: string
    capacity: number
    avgServiceMinutes: number
    recurring?: boolean
    serviceTimeMinutes?: number
    gracePeriodMinutes?: number
  }) => Promise<void>
  updateQueueCapacity: (queueId: string, capacity: number) => Promise<void>
  deleteQueue: (queueId: string) => Promise<void>
  closeQueue: (queueId: string) => Promise<void>
}

function persist(state: PersistedData) {
  debouncedSaveJSON(KEY, {
    cohorts: state.cohorts,
    queues: state.queues,
    activeTicket: state.activeTicket,
  })
}

export const useQueueStore = create<QueueState>((set, get) => ({
  ...migrateStorage(),
  lastJoinError: null,

  joinQueue: (queueId, name, avatar) => {
    const { queues, activeTicket } = get()
    const queue = queues.find((item) => item.id === queueId)
    if (!queue) return 'missing'
    if (!queue.isOpen) return 'closed'
    if (activeTicket) return 'already-in-queue'
    if (queue.entries.filter((entry) => entry.status === 'WAITING').length >= queue.capacity) {
      return 'full'
    }

    const newEntry: QueueEntry = {
      id: uid('ent'),
      name,
      joinedAt: new Date().toISOString(),
      status: 'WAITING',
      avatar,
    }

    const nextQueues = queues.map((item) =>
      item.id === queueId ? { ...item, entries: [...item.entries, newEntry] } : item,
    )
    const nextTicket: ActiveTicket = {
      queueId,
      entryId: newEntry.id,
      joinedAt: newEntry.joinedAt,
    }

    persist({ cohorts: get().cohorts, queues: nextQueues, activeTicket: nextTicket })
    set({ queues: nextQueues, activeTicket: nextTicket })
    useNotificationStore
      .getState()
      .push('You joined the queue', `You are in line for ${queue.name}. We'll let you know when you're close.`)
    return 'joined'
  },

  hydrateFromBackend: async () => {
    if (!loadTokens()) {
      console.warn('[hydrateFromBackend] No auth tokens available')
      return
    }
    try {
      const result = await fetchAllQueues()
      const backendQueues = result?.queues ?? (Array.isArray(result) ? result : [])
      
      // Deduplicate by ID in case backend returns duplicates
      const seen = new Set<string>()
      const uniqueQueues = backendQueues.filter((q) => {
        if (seen.has(q.id)) return false
        seen.add(q.id)
        return true
      })
      
      const mapped = uniqueQueues.map((queue, index) => mapBackendQueue(queue, index))

      // Apply local overrides for today's queues
      const today = new Date().toISOString().slice(0, 10)
      const overridden = mapped.map((queue) => {
        const overrideKey = `qin:queue-override:${queue.id}`
        try {
          const stored = localStorage.getItem(overrideKey)
          if (stored) {
            const override = JSON.parse(stored)
            if (override.date === today && override.isOpen === true) {
              return { ...queue, isOpen: true }
            }
          }
        } catch { /* ignore */ }
        return queue
      })

      const backendCohorts = await fetchCohorts().catch(() => [])
      const mappedCohorts: Cohort[] = backendCohorts.map((c) => ({
        id: c.id,
        name: c.name,
        description: '',
        memberCount: 0,
        createdAt: new Date().toISOString(),
      }))

      set({ queues: overridden, cohorts: mappedCohorts.length ? mappedCohorts : get().cohorts })
      persist({ cohorts: get().cohorts, queues: overridden, activeTicket: get().activeTicket })
      console.log('[hydrateFromBackend] Synced', overridden.length, 'queues')
    } catch (error) {
      console.error('[hydrateFromBackend] Failed to sync queues:', error)
      // Backend unreachable — keep whatever local state exists.
    }
  },

  hydrateTodayQueues: async () => {
    if (!loadTokens()) {
      console.warn('[hydrateTodayQueues] No auth tokens available')
      return
    }
    try {
      const result = await fetchTodayQueues()
      const backendQueues = result?.queues ?? (Array.isArray(result) ? result : [])
      
      // Deduplicate by ID
      const seen = new Set<string>()
      const uniqueQueues = backendQueues.filter((q) => {
        if (seen.has(q.id)) return false
        seen.add(q.id)
        return true
      })
      
      const mapped = uniqueQueues.map((queue, index) => mapBackendQueue(queue, index))

      // Apply local overrides for today's queues
      const today = new Date().toISOString().slice(0, 10)
      const overridden = mapped.map((queue) => {
        const overrideKey = `qin:queue-override:${queue.id}`
        try {
          const stored = localStorage.getItem(overrideKey)
          if (stored) {
            const override = JSON.parse(stored)
            if (override.date === today && override.isOpen === true) {
              return { ...queue, isOpen: true }
            }
          }
        } catch { /* ignore */ }
        return queue
      })

      set({ queues: overridden })
      persist({ cohorts: get().cohorts, queues: overridden, activeTicket: get().activeTicket })
      console.log('[hydrateTodayQueues] Synced', overridden.length, "today's queues")
    } catch (error) {
      console.error('[hydrateTodayQueues] Failed to sync today queues:', error)
    }
  },

  joinByCode: async (code, name, avatar, queueId) => {
    const normalized = normalizeJoinCode(code)
    if (!normalized) {
      set({ lastJoinError: null })
      return 'invalid-code'
    }

    const tokens = loadTokens()
    if (tokens) {
      set({ lastJoinError: null })
      if (get().activeTicket) return 'already-in-queue'

      // If multiple active queues today, require explicit selection
      const active = joinableQueues(get().queues)
      if (!queueId && active.length > 1) {
        set({ lastJoinError: 'Multiple active queues available. Please select a queue.' })
        return 'select-queue'
      }
      const targetQueueId = queueId ?? active[0]?.id

      try {
        const entry = await enterQueue(tokens.userId, normalized, targetQueueId)
        let queues = get().queues
        const resolvedQueueId = entry.queueId || targetQueueId
        let queue = resolvedQueueId ? queues.find((item) => item.id === resolvedQueueId) : undefined
        if (!queue) {
          try {
            const { queues: backendQueues } = await fetchAllQueues()
            const backend = backendQueues.find((item) => item.id === resolvedQueueId) ?? backendQueues[0]
            if (backend) {
              queue = mapBackendQueue(backend, backendQueues.indexOf(backend))
            }
          } catch {
            // ignore
          }
        }
        if (!queue) {
          set({ lastJoinError: 'That queue could not be found.' })
          return 'missing'
        }
        if (!queues.some((q) => q.id === queue.id)) queues = [queue, ...queues]

        const newEntry: QueueEntry = {
          id: `bqe_self_${tokens.userId}`,
          name,
          joinedAt: new Date().toISOString(),
          status: 'WAITING',
          avatar,
        }
        const nextQueues = queues.map((item) =>
          item.id === queue.id ? { ...item, entries: [...item.entries, newEntry] } : item,
        )
        const nextTicket: ActiveTicket = {
          queueId: queue.id,
          entryId: newEntry.id,
          joinedAt: newEntry.joinedAt,
        }
        persist({ cohorts: get().cohorts, queues: nextQueues, activeTicket: nextTicket })
        set({ queues: nextQueues, activeTicket: nextTicket })
        useNotificationStore
          .getState()
          .push('You joined the queue', `You are in line for ${queue.name}. We'll let you know when you're close.`)
        return 'joined'
      } catch (error) {
        const message =
          error instanceof ApiError
            ? error.message
            : 'Could not reach the backend — it may be waking up. Try again shortly.'
        set({ lastJoinError: message })
        if (error instanceof ApiError && /multiple active queues/i.test(error.message)) {
          return 'select-queue'
        }
        return 'invalid-code'
      }
    }

    const { queues } = get()
    const queue = queues.find(
      (item) => item.joinCode.toUpperCase() === normalized || item.id === normalized.toLowerCase(),
    )
    if (!queue) return 'invalid-code'
    return get().joinQueue(queue.id, name, avatar)
  },

  leaveQueue: async () => {
    const { queues, activeTicket, cohorts } = get()
    if (!activeTicket) return

    const tokens = loadTokens()
    if (tokens) {
      try {
        await exitQueue(tokens.userId)
      } catch (error) {
        if (error instanceof ApiError && error.status >= 400) {
          useNotificationStore.getState().push('Could not leave', error.message)
          return
        }
      }
    }

    const nextQueues = queues.map((queue) =>
      queue.id === activeTicket.queueId
        ? { ...queue, entries: queue.entries.filter((item) => item.id !== activeTicket.entryId) }
        : queue,
    )

    persist({ cohorts, queues: nextQueues, activeTicket: null })
    set({ queues: nextQueues, activeTicket: null })
    useNotificationStore.getState().push('You left the queue', 'Your spot was released to the next person.')
  },

  callNext: (queueId) => {
    const { queues, cohorts, activeTicket } = get()
    const queue = queues.find((item) => item.id === queueId)
    if (!queue) return
    const next = queue.entries.find((item) => item.status === 'WAITING')
    if (!next) return

    const nextQueues = queues.map((item) =>
      item.id === queueId
        ? {
            ...item,
            entries: item.entries.map((entryItem) =>
              entryItem.id === next.id ? { ...entryItem, status: 'SERVED' as const } : entryItem,
            ),
          }
        : item,
    )
    const nextTicket = activeTicket?.entryId === next.id ? null : activeTicket
    persist({ cohorts, queues: nextQueues, activeTicket: nextTicket })
    set({ queues: nextQueues, activeTicket: nextTicket })
    useNotificationStore.getState().push('Now serving', `${next.name} was called for ${queue.name}.`, 'QUEUE')
  },

  serveEntry: (queueId, entryId) => {
    const { queues, cohorts, activeTicket } = get()
    const queue = queues.find((item) => item.id === queueId)
    if (!queue) return
    const target = queue.entries.find((item) => item.id === entryId)
    if (!target || target.status !== 'WAITING') return

    const nextQueues = queues.map((item) =>
      item.id === queueId
        ? {
            ...item,
            entries: item.entries.map((entryItem) =>
              entryItem.id === entryId ? { ...entryItem, status: 'SERVED' as const } : entryItem,
            ),
          }
        : item,
    )
    const nextTicket = activeTicket?.entryId === entryId ? null : activeTicket
    persist({ cohorts, queues: nextQueues, activeTicket: nextTicket })
    set({ queues: nextQueues, activeTicket: nextTicket })
    useNotificationStore.getState().push('Now serving', `${target.name} was called for ${queue.name}.`, 'QUEUE')
  },

  skipEntry: (queueId, entryId) => {
    const { queues, cohorts, activeTicket } = get()
    const nextQueues = queues.map((item) =>
      item.id === queueId
        ? {
            ...item,
            entries: item.entries.map((entryItem) =>
              entryItem.id === entryId ? { ...entryItem, status: 'SKIPPED' as const } : entryItem,
            ),
          }
        : item,
    )
    const nextTicket = activeTicket?.entryId === entryId ? null : activeTicket
    persist({ cohorts, queues: nextQueues, activeTicket: nextTicket })
    set({ queues: nextQueues, activeTicket: nextTicket })
  },

toggleQueue: async (queueId) => {
    const { queues, cohorts, activeTicket } = get()
    const current = queues.find((q) => q.id === queueId)
    if (!current) return

    const wasOpen = current.isOpen

    // Closing via backend endpoint for today's instance (spec)
    if (wasOpen && loadTokens()) {
      try {
        await closeQueueOnBackend(queueId)
      } catch (error) {
        useNotificationStore.getState().push('Close failed', error instanceof Error ? error.message : 'Failed to close queue', 'SYSTEM')
        return
      }
    }

    // Opening: try to reopen the SAME queue via backend (if endpoint exists)
    if (!wasOpen && loadTokens()) {
      const today = new Date().toISOString().slice(0, 10)
      const isSameDay = current.queueDate === today

      if (isSameDay) {
        // Try to reopen the same queue via PATCH (if backend supports it)
        try {
          const { api } = await import('../api/client')
          const response = await api.patch<{ isOpen: boolean }>(`/api/queue/${queueId}`, { isOpen: true })
          if (response && typeof response.isOpen === 'boolean') {
            // Backend supports reopen - update local state with backend response
            const nextQueues = queues.map((item) =>
              item.id === queueId ? { ...item, isOpen: true } : item,
            )
            persist({ cohorts, queues: nextQueues, activeTicket })
            set({ queues: nextQueues })
            useNotificationStore.getState().push('Queue opened', `${current.name} is now accepting people.`, 'SYSTEM')
            return
          }
        } catch {
          // Backend doesn't support reopen endpoint - fall through to local override
        }

        // Store local override for today's queue
        const overrideKey = `qin:queue-override:${queueId}`
        try {
          localStorage.setItem(overrideKey, JSON.stringify({ isOpen: true, date: new Date().toISOString().slice(0, 10) }))
        } catch { /* ignore */ }

        // Apply local toggle
        const nextQueues = queues.map((item) =>
          item.id === queueId ? { ...item, isOpen: true } : item,
        )
        persist({ cohorts, queues: nextQueues, activeTicket })
        set({ queues: nextQueues })
        useNotificationStore.getState().push(
          'Queue opened (local)',
          `${current.name} is now accepting people. This change is local and will persist for today.`,
          'SYSTEM',
        )
        return
      } else {
        // Different day or no date - create new queue instance (recurring behavior)
        try {
          const backend = await createQueueOnBackend({
            queueId: uid('queue'),
            maxCapacity: current.capacity,
            name: current.name,
            recurring: current.recurring,
            serviceTimeMinutes: current.serviceTimeMinutes,
            gracePeriodMinutes: current.gracePeriodMinutes,
          }) as any
          if (backend && backend.id) {
            const created = mapBackendQueue(backend as BackendQueue, queues.length)
            const nextQueues = queues.map((item) => item.id === queueId ? created : item)
            persist({ cohorts, queues: nextQueues, activeTicket })
            set({ queues: nextQueues })
            useNotificationStore.getState().push('Queue opened', `${created.name} is now accepting people.`, 'SYSTEM')
            return
          }
        } catch (error) {
          useNotificationStore.getState().push('Open failed', error instanceof Error ? error.message : 'Failed to open queue', 'SYSTEM')
          return
        }
      }
    }

    // No auth - cannot toggle
    if (!loadTokens()) {
      useNotificationStore.getState().push('Not authenticated', 'Please sign in to toggle queues', 'SYSTEM')
      return
    }
  },

  closeQueue: async (queueId) => {
    const { queues, cohorts, activeTicket } = get()
    if (!loadTokens()) {
      useNotificationStore.getState().push('Not authenticated', 'Please sign in to close queues', 'SYSTEM')
      return
    }
    try {
      await closeQueueOnBackend(queueId)
    } catch (error) {
      useNotificationStore.getState().push('Close failed', error instanceof Error ? error.message : 'Failed to close queue', 'SYSTEM')
      return
    }
    const nextQueues = queues.map((item) => (item.id === queueId ? { ...item, isOpen: false } : item))
    persist({ cohorts, queues: nextQueues, activeTicket })
    set({ queues: nextQueues })
  },

addCohort: async (name, description) => {
    const { cohorts, queues, activeTicket } = get()

    if (!loadTokens()) {
      useNotificationStore.getState().push('Not authenticated', 'Please sign in to create cohorts', 'SYSTEM')
      return
    }

    try {
      const backendCohort = await cohortsApi.createCohort({ name, description })
      const newCohort: Cohort = {
        id: backendCohort.id,
        name: backendCohort.name,
        description,
        memberCount: 0,
        createdAt: new Date().toISOString(),
        isActive: true,
      }
      const nextCohorts: Cohort[] = [newCohort, ...cohorts]
      persist({ cohorts: nextCohorts, queues, activeTicket })
      set({ cohorts: nextCohorts })
      useNotificationStore.getState().push('Cohort created', `${newCohort.name} created successfully.`, 'SYSTEM')
    } catch (error) {
      useNotificationStore.getState().push('Creation failed', error instanceof Error ? error.message : 'Failed to create cohort', 'SYSTEM')
    }
  },

  disableCohort: async (id: string) => {
    const { cohorts, queues, activeTicket } = get()
    const current = cohorts.find((c) => c.id === id)
    if (!current || !current.isActive) return

    if (!loadTokens()) {
      useNotificationStore.getState().push('Not authenticated', 'Please sign in to disable cohorts', 'SYSTEM')
      return
    }

    try {
      await cohortsApi.disableCohort(id)
    } catch (error) {
      useNotificationStore.getState().push('Disable failed', error instanceof Error ? error.message : 'Failed to disable cohort', 'SYSTEM')
      return
    }

    const nextCohorts = cohorts.map((c) => (c.id === id ? { ...c, isActive: false } : c))
    persist({ cohorts: nextCohorts, queues, activeTicket })
    set({ cohorts: nextCohorts })
    useNotificationStore.getState().push('Cohort disabled', `${current.name} is now inactive.`)
  },

  enableCohort: async (id: string) => {
    const { cohorts, queues, activeTicket } = get()
    const current = cohorts.find((c) => c.id === id)
    if (!current || current.isActive) return

    if (!loadTokens()) {
      useNotificationStore.getState().push('Not authenticated', 'Please sign in to enable cohorts', 'SYSTEM')
      return
    }

    try {
      await cohortsApi.enableCohort(id)
    } catch (error) {
      useNotificationStore.getState().push('Enable failed', error instanceof Error ? error.message : 'Failed to enable cohort', 'SYSTEM')
      return
    }

    const nextCohorts = cohorts.map((c) => (c.id === id ? { ...c, isActive: true } : c))
    persist({ cohorts: nextCohorts, queues, activeTicket })
    set({ cohorts: nextCohorts })
    useNotificationStore.getState().push('Cohort enabled', `${current.name} is now active.`)
  },

  deleteCohort: async (id: string) => {
    const { cohorts, queues, activeTicket } = get()
    const current = cohorts.find((c) => c.id === id)
    if (!current) return

    if (loadTokens()) {
      try {
        await cohortsApi.deleteCohort(id)
      } catch (error) {
        useNotificationStore.getState().push('Could not delete cohort', error instanceof Error ? error.message : 'Backend unreachable.')
        return
      }
    }

    const nextCohorts = cohorts.filter((c) => c.id !== id)
    persist({ cohorts: nextCohorts, queues, activeTicket })
    set({ cohorts: nextCohorts })
    useNotificationStore.getState().push('Cohort deleted', `${current.name} was removed.`)
  },

  addQueue: async (input) => {
    const { cohorts, queues, activeTicket } = get()
    let created: Queue | null = null

    if (!loadTokens()) {
      useNotificationStore.getState().push('Authentication required', 'Please sign in to create a queue.')
      return
    }

    try {
      const backend = await createQueueOnBackend({
        queueId: uid('queue'),
        maxCapacity: input.capacity,
        name: input.name,
        recurring: input.recurring,
        serviceTimeMinutes: input.serviceTimeMinutes,
        gracePeriodMinutes: input.gracePeriodMinutes,
      }) as any
      if (backend && backend.id) {
        created = mapBackendQueue(backend as BackendQueue, queues.length)
      }
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400) {
        useNotificationStore.getState().push('Backend queue not created', error.message)
        return
      }
      useNotificationStore.getState().push('Queue creation failed', 'Network error. Please try again.')
      return
    }

    if (!created) {
      useNotificationStore.getState().push('Queue creation failed', 'No queue returned from backend.')
      return
    }

    const nextQueues: Queue[] = [created, ...queues]
    persist({ cohorts: cohorts, queues: nextQueues, activeTicket })
    set({ queues: nextQueues })
    useNotificationStore.getState().push('Queue created', `${created.name} is now available.`)
  },

  updateQueueCapacity: async (queueId, capacity) => {
    const { queues, cohorts, activeTicket } = get()

    if (!loadTokens()) {
      useNotificationStore.getState().push('Not authenticated', 'Please sign in to update queue capacity', 'SYSTEM')
      return
    }

    try {
      const { queuesApi } = await import('../api')
      await queuesApi.updateCapacity(capacity)
    } catch (error) {
      useNotificationStore.getState().push('Update failed', error instanceof Error ? error.message : 'Failed to update capacity', 'SYSTEM')
      return
    }

    const nextQueues = queues.map((item) => (item.id === queueId ? { ...item, capacity } : item))
    persist({ cohorts, queues: nextQueues, activeTicket })
    set({ queues: nextQueues })
  },

  deleteQueue: async (queueId) => {
    const { queues, cohorts, activeTicket } = get()
    const queue = queues.find((q) => q.id === queueId)
    const queueName = queue?.name ?? 'Queue'

    if (loadTokens()) {
      try {
        const { queuesApi } = await import('../api')
        await queuesApi.deleteQueue(queueId)
        useNotificationStore.getState().push('Queue deleted', `${queueName} was removed.`, 'SYSTEM')
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to delete queue on backend.'
        useNotificationStore.getState().push('Delete failed', message, 'SYSTEM')
        console.error('Failed to delete queue on backend:', error)
        throw error
      }
    } else {
      useNotificationStore.getState().push('Not authenticated', 'Please sign in to delete queues.', 'SYSTEM')
      throw new Error('Not authenticated')
    }

    const nextQueues = queues.filter((item) => item.id !== queueId)
    const nextTicket = activeTicket?.queueId === queueId ? null : activeTicket
    persist({ cohorts, queues: nextQueues, activeTicket: nextTicket })
    set({ queues: nextQueues, activeTicket: nextTicket })
  },
}))

export function waitingEntries(queue: Queue): QueueEntry[] {
  return queue.entries.filter((item) => item.status === 'WAITING')
}

export function positionOf(queue: Queue, entryId: string): number {
  const waiting = waitingEntries(queue)
  const index = waiting.findIndex((item) => item.id === entryId)
  return index === -1 ? 0 : index + 1
}

export function totalWaiting(queues: Queue[]): number {
  return queues.reduce((sum, queue) => sum + waitingEntries(queue).length, 0)
}

export function getJoinableQueues(queues: Queue[], date = todayISO()): Queue[] {
  return joinableQueues(queues, date)
}