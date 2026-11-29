import { create } from 'zustand'
import type { ActiveTicket, Cohort, Queue, QueueEntry } from '../lib/types'
import { loadJSON, debouncedSaveJSON } from '../lib/persist'
import { uid, normalizeJoinCode } from '../lib/utils'
import { useAuthStore } from './auth'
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
  refreshAccessToken,
  saveTokens,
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

/**
 * Admins read the full cohort list (including disabled cohorts) from the
 * admin endpoint; everyone else sees only active public cohorts.
 */
async function fetchCohortsForCurrentUser(existing: Cohort[] = []): Promise<Cohort[]> {
  const role = useAuthStore.getState().user?.role
  const isAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN'
  const backendCohorts: { id: string; name: string; isActive: boolean }[] = isAdmin
    ? await cohortsApi.getAdminCohorts()
    : (await fetchCohorts()).map((c) => ({ id: c.id, name: c.name, isActive: true }))

  const byId = new Map(existing.map((cohort) => [cohort.id, cohort]))
  return backendCohorts.map((c) => {
    const previous = byId.get(c.id)
    return {
      id: c.id,
      name: c.name,
      description: previous?.description ?? '',
      memberCount: previous?.memberCount ?? 0,
      createdAt: previous?.createdAt ?? new Date().toISOString(),
      isActive: c.isActive,
    }
  })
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
  /** Resolves true only after the backend confirms the change. */
  toggleQueue: (queueId: string) => Promise<boolean>
  addCohort: (name: string, description: string) => Promise<boolean>
  enableCohort: (id: string) => Promise<boolean>
  disableCohort: (id: string) => Promise<boolean>
  deleteCohort: (id: string) => Promise<boolean>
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
  closeQueue: (queueId: string) => Promise<boolean>
}

function persist(state: PersistedData) {
  debouncedSaveJSON(KEY, {
    cohorts: state.cohorts,
    queues: state.queues,
    activeTicket: state.activeTicket,
  })
}

type PersistedPatch = PersistedData & Partial<QueueState>

/**
 * Re-apply queue/cohort mutations against the latest store state. Backend
 * calls can take up to 90s while AdminPage hydrates every 15s, so snapshots
 * captured before `await` must never be written back.
 */
function commitPersisted(
  set: (updater: (state: QueueState) => QueueState | Partial<QueueState>) => void,
  updater: (state: QueueState) => PersistedPatch,
) {
  set((state) => {
    const next = updater(state)
    persist(next)
    return next
  })
}

/** Keep local entries when the backend queue list has no user details. */
function mergeBackendQueues(backendQueues: BackendQueue[], existing: Queue[]): Queue[] {
  const seen = new Set<string>()
  return backendQueues
    .filter((backend) => {
      if (!backend.id || seen.has(backend.id)) return false
      seen.add(backend.id)
      return true
    })
    .map((backend, index) => {
      const mapped = mapBackendQueue(backend, index)
      const previous = existing.find((queue) => queue.id === mapped.id)
      return previous ? { ...mapped, entries: previous.entries } : mapped
    })
}

/**
 * Resolve a non-empty user id before building `/api/queue/{userId}/...` URLs.
 * Refresh-only sessions store an empty id, so fall back to the authenticated
 * user and then to the refresh response.
 */
async function resolveUserId(): Promise<string> {
  const tokens = loadTokens()
  const storedId = tokens?.userId?.trim()
  if (storedId) return storedId

  const authenticatedId = useAuthStore.getState().user?.id?.trim()
  if (authenticatedId) {
    if (tokens) saveTokens({ ...tokens, userId: authenticatedId })
    return authenticatedId
  }

  if (tokens?.refreshToken) {
    try {
      const refreshed = await refreshAccessToken(tokens.refreshToken)
      return refreshed.userId?.trim() ?? ''
    } catch {
      return ''
    }
  }

  return ''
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

      // Admins need the full list (including disabled cohorts) to be able to re-enable them.
      const mappedCohorts = await fetchCohortsForCurrentUser(get().cohorts).catch(() => [])

      commitPersisted(set, (state) => {
        const mapped = mergeBackendQueues(backendQueues, state.queues)
        return {
          ...state,
          queues: mapped,
          cohorts: mappedCohorts.length ? mappedCohorts : state.cohorts,
        }
      })
      console.log('[hydrateFromBackend] Synced', get().queues.length, 'queues')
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

      commitPersisted(set, (state) => ({
        ...state,
        queues: mergeBackendQueues(backendQueues, state.queues),
      }))
      console.log('[hydrateTodayQueues] Synced', get().queues.length, "today's queues")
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
        const userId = await resolveUserId()
        if (!userId) {
          set({ lastJoinError: 'Sign in to join a queue.' })
          return 'invalid-code'
        }

        const entry = await enterQueue(userId, normalized, targetQueueId)
        const resolvedQueueId = entry.queueId || targetQueueId
        let backendQueue: BackendQueue | null = null
        if (resolvedQueueId && !get().queues.some((item) => item.id === resolvedQueueId)) {
          try {
            const { queues: backendQueues } = await fetchAllQueues()
            backendQueue = backendQueues.find((item) => item.id === resolvedQueueId) ?? null
          } catch {
            // Hydration is best effort; keep the locally known queue if it exists.
          }
        }
        if (get().activeTicket) return 'already-in-queue'

        const queue = get().queues.find((item) => item.id === resolvedQueueId)
          ?? (backendQueue ? mapBackendQueue(backendQueue, 0) : null)
        if (!queue) {
          set({ lastJoinError: 'That queue could not be found.' })
          return 'missing'
        }

        const newEntry: QueueEntry = {
          id: `bqe_self_${userId}`,
          name,
          joinedAt: new Date().toISOString(),
          status: 'WAITING',
          avatar,
        }
        let applied = false
        let queueName = queue.name
        commitPersisted(set, (state) => {
          if (state.activeTicket) return state
          applied = true
          const currentQueue = state.queues.find((item) => item.id === queue.id) ?? queue
          queueName = currentQueue.name
          const queues = state.queues.some((item) => item.id === currentQueue.id)
            ? state.queues
            : [currentQueue, ...state.queues]
          return {
            ...state,
            queues: queues.map((item) =>
              item.id === currentQueue.id ? { ...item, entries: [...item.entries, newEntry] } : item,
            ),
            activeTicket: {
              queueId: currentQueue.id,
              entryId: newEntry.id,
              joinedAt: newEntry.joinedAt,
            },
            lastJoinError: null,
          }
        })
        if (!applied) return 'already-in-queue'
        useNotificationStore
          .getState()
          .push('You joined the queue', `You are in line for ${queueName}. We'll let you know when you're close.`)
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

    // No offline/demo join: every entry must be validated by the backend.
    set({ lastJoinError: 'Sign in to join a queue.' })
    return 'invalid-code'
  },

  leaveQueue: async () => {
    if (!get().activeTicket) return

    const tokens = loadTokens()
    if (tokens) {
      const userId = await resolveUserId()
      if (!userId) {
        useNotificationStore.getState().push('Could not leave', 'Your account could not be identified. Please sign in again.')
        return
      }
      try {
        await exitQueue(userId)
      } catch (error) {
        if (error instanceof ApiError && error.status >= 400) {
          useNotificationStore.getState().push('Could not leave', error.message)
          return
        }
      }
    }

    let left = false
    commitPersisted(set, (state) => {
      const ticket = state.activeTicket
      if (!ticket) return state
      left = true
      return {
        ...state,
        queues: state.queues.map((queue) =>
          queue.id === ticket.queueId
            ? { ...queue, entries: queue.entries.filter((item) => item.id !== ticket.entryId) }
            : queue,
        ),
        activeTicket: null,
      }
    })
    if (left) {
      useNotificationStore.getState().push('You left the queue', 'Your spot was released to the next person.')
    }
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
    const current = get().queues.find((q) => q.id === queueId)
    if (!current) return false

    if (!loadTokens()) {
      useNotificationStore.getState().push('Not authenticated', 'Please sign in to toggle queues', 'SYSTEM')
      return false
    }

    const wasOpen = current.isOpen

    // Closing via backend endpoint for today's instance (spec)
    if (wasOpen) {
      try {
        await closeQueueOnBackend(queueId)
      } catch (error) {
        useNotificationStore.getState().push('Close failed', error instanceof Error ? error.message : 'Failed to close queue', 'SYSTEM')
        return false
      }
      commitPersisted(set, (state) => ({
        ...state,
        queues: state.queues.map((item) => (item.id === queueId ? { ...item, isOpen: false } : item)),
      }))
      return true
    }

    // Opening: create a new backend queue instance (which is open by default
    // per API spec). Keep the closed instance and its local entries intact.
    try {
      const backend = await createQueueOnBackend({
        queueId: uid('queue'), // Backend may ignore this and generate its own
        maxCapacity: current.capacity,
        name: current.name,
        recurring: current.recurring,
        serviceTimeMinutes: current.serviceTimeMinutes,
        gracePeriodMinutes: current.gracePeriodMinutes,
      })
      if (!backend) throw new Error('Backend did not return a queue')

      const created = mapBackendQueue(backend, get().queues.length)
      commitPersisted(set, (state) => ({
        ...state,
        queues: state.queues.some((item) => item.id === created.id)
          ? state.queues
          : [...state.queues, created],
      }))

      // Backend /all returns both today's closed instance and the new open
      // instance, so make the state authoritative immediately after opening.
      await get().hydrateFromBackend()
      return true
    } catch (error) {
      useNotificationStore.getState().push('Open failed', error instanceof Error ? error.message : 'Failed to open queue', 'SYSTEM')
      return false
    }
  },

  closeQueue: async (queueId) => {
    if (!loadTokens()) {
      useNotificationStore.getState().push('Not authenticated', 'Please sign in to close queues', 'SYSTEM')
      return false
    }
    try {
      await closeQueueOnBackend(queueId)
    } catch (error) {
      useNotificationStore.getState().push('Close failed', error instanceof Error ? error.message : 'Failed to close queue', 'SYSTEM')
      return false
    }
    commitPersisted(set, (state) => ({
      ...state,
      queues: state.queues.map((item) => (item.id === queueId ? { ...item, isOpen: false } : item)),
    }))
    return true
  },

  addCohort: async (name, description) => {
    if (!loadTokens()) {
      useNotificationStore.getState().push('Not authenticated', 'Please sign in to create cohorts', 'SYSTEM')
      return false
    }

    try {
      const backendCohort = await cohortsApi.createCohort({ name, description })
      const newCohort: Cohort = {
        id: backendCohort.id,
        name: backendCohort.name,
        description,
        memberCount: 0,
        createdAt: new Date().toISOString(),
        isActive: backendCohort.isActive,
      }
      commitPersisted(set, (state) => ({
        ...state,
        cohorts: state.cohorts.some((cohort) => cohort.id === newCohort.id)
          ? state.cohorts
          : [newCohort, ...state.cohorts],
      }))
      useNotificationStore.getState().push('Cohort created', `${newCohort.name} created successfully.`, 'SYSTEM')
      return true
    } catch (error) {
      useNotificationStore.getState().push('Creation failed', error instanceof Error ? error.message : 'Failed to create cohort', 'SYSTEM')
      return false
    }
  },

  disableCohort: async (id: string) => {
    const current = get().cohorts.find((c) => c.id === id)
    if (!current || !current.isActive) return false

    if (!loadTokens()) {
      useNotificationStore.getState().push('Not authenticated', 'Please sign in to disable cohorts', 'SYSTEM')
      return false
    }

    try {
      await cohortsApi.disableCohort(id)
    } catch (error) {
      useNotificationStore.getState().push('Disable failed', error instanceof Error ? error.message : 'Failed to disable cohort', 'SYSTEM')
      return false
    }

    commitPersisted(set, (state) => ({
      ...state,
      cohorts: state.cohorts.map((c) => (c.id === id ? { ...c, isActive: false } : c)),
    }))
    // Re-read the admin list so disabled cohorts stay visible with backend state.
    const syncedCohorts = await fetchCohortsForCurrentUser(get().cohorts).catch(() => [])
    if (syncedCohorts.length) {
      commitPersisted(set, (state) => ({ ...state, cohorts: syncedCohorts }))
    }
    useNotificationStore.getState().push('Cohort disabled', `${current.name} is now inactive.`)
    return true
  },

  enableCohort: async (id: string) => {
    const current = get().cohorts.find((c) => c.id === id)
    if (!current || current.isActive) return false

    if (!loadTokens()) {
      useNotificationStore.getState().push('Not authenticated', 'Please sign in to enable cohorts', 'SYSTEM')
      return false
    }

    try {
      await cohortsApi.enableCohort(id)
    } catch (error) {
      useNotificationStore.getState().push('Enable failed', error instanceof Error ? error.message : 'Failed to enable cohort', 'SYSTEM')
      return false
    }

    commitPersisted(set, (state) => ({
      ...state,
      cohorts: state.cohorts.map((c) => (c.id === id ? { ...c, isActive: true } : c)),
    }))
    const syncedCohorts = await fetchCohortsForCurrentUser(get().cohorts).catch(() => [])
    if (syncedCohorts.length) {
      commitPersisted(set, (state) => ({ ...state, cohorts: syncedCohorts }))
    }
    useNotificationStore.getState().push('Cohort enabled', `${current.name} is now active.`)
    return true
  },

  deleteCohort: async (id: string) => {
    const current = get().cohorts.find((c) => c.id === id)
    if (!current) return false

    if (loadTokens()) {
      try {
        await cohortsApi.deleteCohort(id)
      } catch (error) {
        useNotificationStore.getState().push('Could not delete cohort', error instanceof Error ? error.message : 'Backend unreachable.')
        return false
      }
    }

    commitPersisted(set, (state) => ({
      ...state,
      cohorts: state.cohorts.filter((c) => c.id !== id),
    }))
    useNotificationStore.getState().push('Cohort deleted', `${current.name} was removed.`)
    return true
  },

  addQueue: async (input) => {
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
      })
      if (backend) {
        created = mapBackendQueue(backend, get().queues.length)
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

    const newQueue = created
    commitPersisted(set, (state) => ({
      ...state,
      queues: state.queues.some((item) => item.id === newQueue.id)
        ? state.queues
        : [newQueue, ...state.queues],
    }))
    useNotificationStore.getState().push('Queue created', `${created.name} is now available.`)
  },

  updateQueueCapacity: async (queueId, capacity) => {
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

    commitPersisted(set, (state) => ({
      ...state,
      queues: state.queues.map((item) => (item.id === queueId ? { ...item, capacity } : item)),
    }))
  },

  deleteQueue: async (queueId) => {
    const queueName = get().queues.find((q) => q.id === queueId)?.name ?? 'Queue'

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

    commitPersisted(set, (state) => ({
      ...state,
      queues: state.queues.filter((item) => item.id !== queueId),
      activeTicket: state.activeTicket?.queueId === queueId ? null : state.activeTicket,
    }))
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