import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Queue } from '../lib/types'

const mocks = vi.hoisted(() => ({
  loadTokens: vi.fn(),
  closeQueue: vi.fn(),
  createQueueOnBackend: vi.fn(),
  fetchAllQueues: vi.fn(),
  fetchTodayQueues: vi.fn(),
  fetchCohorts: vi.fn(),
  updateCapacity: vi.fn(),
  push: vi.fn(),
}))

vi.mock('../lib/api', () => ({
  ApiError: class ApiError extends Error {
    status: number
    constructor(message: string, status = 0) {
      super(message)
      this.status = status
    }
  },
  loadTokens: mocks.loadTokens,
  enterQueue: vi.fn(),
  exitQueue: vi.fn(),
  fetchAllQueues: mocks.fetchAllQueues,
  fetchTodayQueues: mocks.fetchTodayQueues,
  createQueueOnBackend: mocks.createQueueOnBackend,
  fetchCohorts: mocks.fetchCohorts,
  closeQueue: mocks.closeQueue,
  refreshAccessToken: vi.fn(),
  saveTokens: vi.fn(),
  getCachedProfilePictureUrl: vi.fn(() => null),
  setCachedProfilePictureUrl: vi.fn(),
}))

vi.mock('../lib/persist', () => ({
  loadJSON: vi.fn(() => ({ cohorts: [], queues: [], activeTicket: null })),
  debouncedSaveJSON: vi.fn(),
  saveJSON: vi.fn(),
}))

vi.mock('./notifications', () => ({
  useNotificationStore: { getState: () => ({ push: mocks.push }) },
}))

vi.mock('./auth', () => ({
  useAuthStore: { getState: () => ({ user: null }) },
}))

vi.mock('../api', () => ({
  cohortsApi: {
    getAdminCohorts: vi.fn(async () => []),
    createCohort: vi.fn(),
    enableCohort: vi.fn(),
    disableCohort: vi.fn(),
    deleteCohort: vi.fn(),
  },
  queuesApi: {
    updateCapacity: mocks.updateCapacity,
  },
}))

import { mapBackendUserToEntry, useQueueStore } from './queue'

const TOKENS = { accessToken: 'access', refreshToken: '', userId: 'u-1' }

function makeQueue(id: string, isOpen: boolean): Queue {
  return {
    id,
    name: `Queue ${id}`,
    cohortId: 'cohort_live',
    description: 'test queue',
    capacity: 10,
    isOpen,
    avgServiceMinutes: 6,
    entries: [],
    createdAt: '2026-01-01T00:00:00.000Z',
  }
}

describe('queue store mutation results', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.loadTokens.mockReturnValue(TOKENS)
    mocks.closeQueue.mockResolvedValue(undefined)
    mocks.createQueueOnBackend.mockResolvedValue({
      id: 'created-1',
      maxCapacity: 10,
      isOpen: true,
      isFull: false,
    })
    mocks.fetchAllQueues.mockResolvedValue({ queues: [], message: '', numberOfQueues: 0 })
    mocks.fetchTodayQueues.mockResolvedValue({ queues: [], message: '', numberOfQueues: 0 })
    mocks.fetchCohorts.mockResolvedValue([])
    mocks.updateCapacity.mockResolvedValue(undefined)
    useQueueStore.setState({
      queues: [makeQueue('q-1', true)],
      cohorts: [],
      activeTicket: null,
      lastJoinError: null,
    })
  })

  it('returns false when the queue to toggle does not exist', async () => {
    useQueueStore.setState({ queues: [] })

    await expect(useQueueStore.getState().toggleQueue('q-1')).resolves.toBe(false)
    expect(mocks.closeQueue).not.toHaveBeenCalled()
  })

  it('returns false without a backend call when toggling while unauthenticated', async () => {
    mocks.loadTokens.mockReturnValue(null)

    await expect(useQueueStore.getState().toggleQueue('q-1')).resolves.toBe(false)
    expect(mocks.closeQueue).not.toHaveBeenCalled()
    expect(mocks.createQueueOnBackend).not.toHaveBeenCalled()
    expect(mocks.push).toHaveBeenCalledWith(
      'Not authenticated',
      'Please sign in to toggle queues',
      'SYSTEM',
    )
  })

  it('returns false and keeps the queue open when closing fails on the backend', async () => {
    mocks.closeQueue.mockRejectedValue(new Error('boom'))

    await expect(useQueueStore.getState().toggleQueue('q-1')).resolves.toBe(false)
    expect(useQueueStore.getState().queues[0].isOpen).toBe(true)
    expect(mocks.push).toHaveBeenCalledWith('Close failed', 'boom', 'SYSTEM')
  })

  it('returns true when closing succeeds, with no failure notification', async () => {
    await expect(useQueueStore.getState().toggleQueue('q-1')).resolves.toBe(true)

    expect(mocks.closeQueue).toHaveBeenCalledWith('q-1')
    expect(useQueueStore.getState().queues.find((queue) => queue.id === 'q-1')?.isOpen).toBe(false)
    expect(mocks.push).not.toHaveBeenCalledWith('Close failed', expect.anything(), expect.anything())
  })

  it('returns true when opening succeeds and refreshes from the backend', async () => {
    useQueueStore.setState({ queues: [makeQueue('q-1', false)] })
    const hydrate = vi.spyOn(useQueueStore.getState(), 'hydrateFromBackend').mockResolvedValue()

    await expect(useQueueStore.getState().toggleQueue('q-1')).resolves.toBe(true)

    expect(mocks.createQueueOnBackend).toHaveBeenCalledTimes(1)
    expect(hydrate).toHaveBeenCalledTimes(1)
    expect(useQueueStore.getState().queues.some((queue) => queue.id === 'created-1')).toBe(true)
    expect(mocks.push).not.toHaveBeenCalledWith('Open failed', expect.anything(), expect.anything())
  })

  it('returns false when opening fails on the backend', async () => {
    useQueueStore.setState({ queues: [makeQueue('q-1', false)] })
    mocks.createQueueOnBackend.mockRejectedValue(new Error('create failed'))

    await expect(useQueueStore.getState().toggleQueue('q-1')).resolves.toBe(false)
    expect(mocks.push).toHaveBeenCalledWith('Open failed', 'create failed', 'SYSTEM')
  })

  it('returns false from closeQueue without auth and without a backend call', async () => {
    mocks.loadTokens.mockReturnValue(null)

    await expect(useQueueStore.getState().closeQueue('q-1')).resolves.toBe(false)
    expect(mocks.closeQueue).not.toHaveBeenCalled()
  })

  it('returns false from closeQueue when the backend fails', async () => {
    mocks.closeQueue.mockRejectedValue(new Error('offline'))

    await expect(useQueueStore.getState().closeQueue('q-1')).resolves.toBe(false)
    expect(useQueueStore.getState().queues[0].isOpen).toBe(true)
  })

  it('returns true from closeQueue on success, so AdminPage cannot show a false failure toast', async () => {
    await expect(useQueueStore.getState().closeQueue('q-1')).resolves.toBe(true)

    expect(mocks.closeQueue).toHaveBeenCalledWith('q-1')
    expect(useQueueStore.getState().queues[0].isOpen).toBe(false)
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it('passes queueId and capacity to the backend and updates local capacity on success', async () => {
    await expect(useQueueStore.getState().updateQueueCapacity('q-1', 42)).resolves.toBeUndefined()

    expect(mocks.updateCapacity).toHaveBeenCalledWith('q-1', 42)
    expect(useQueueStore.getState().queues[0].capacity).toBe(42)
  })

  it('propagates capacity update failures without changing local state', async () => {
    mocks.updateCapacity.mockRejectedValueOnce(new Error('bad capacity'))

    await expect(useQueueStore.getState().updateQueueCapacity('q-1', 99)).rejects.toThrow('bad capacity')

    expect(mocks.updateCapacity).toHaveBeenCalledWith('q-1', 99)
    expect(useQueueStore.getState().queues[0].capacity).toBe(10)
  })

  it('throws when capacity is updated without authentication', async () => {
    mocks.loadTokens.mockReturnValue(null)

    await expect(useQueueStore.getState().updateQueueCapacity('q-1', 12)).rejects.toThrow(
      'Please sign in to update queue capacity',
    )
    expect(mocks.updateCapacity).not.toHaveBeenCalled()
  })
})

describe('backend queue user cohort mapping', () => {
  it('maps cohortName from current backend responses to the entry cohort', () => {
    const entry = mapBackendUserToEntry({
      username: 'ada',
      numberInQueue: 1,
      cohortName: 'Cohort 4',
    })

    expect(entry.cohort).toBe('Cohort 4')
  })

  it('falls back to the legacy cohort field from older backend responses', () => {
    const entry = mapBackendUserToEntry({
      username: 'grace',
      numberInQueue: 2,
      cohort: 'Cohort 2',
    })

    expect(entry.cohort).toBe('Cohort 2')
  })
})
