import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Queue } from '../lib/types'

const mocks = vi.hoisted(() => ({
  loadTokens: vi.fn(),
  closeQueue: vi.fn(),
  createQueueOnBackend: vi.fn(),
  reopenQueue: vi.fn(),
  enterQueue: vi.fn(),
  checkOut: vi.fn(),
  callNext: vi.fn(),
  serveUser: vi.fn(),
  fetchTicket: vi.fn(),
  fetchQueueById: vi.fn(),
  fetchQueueUsers: vi.fn(),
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
  enterQueue: mocks.enterQueue,
  exitQueue: vi.fn(),
  checkIn: vi.fn(),
  checkOut: mocks.checkOut,
  callNext: mocks.callNext,
  serveUser: mocks.serveUser,
  skipUser: vi.fn(),
  reopenQueue: mocks.reopenQueue,
  fetchTicket: mocks.fetchTicket,
  fetchQueueById: mocks.fetchQueueById,
  fetchQueueUsers: mocks.fetchQueueUsers,
  fetchAllQueues: mocks.fetchAllQueues,
  fetchTodayQueues: mocks.fetchTodayQueues,
  createQueueOnBackend: mocks.createQueueOnBackend,
  fetchCohorts: mocks.fetchCohorts,
  closeQueue: mocks.closeQueue,
  saveTokens: vi.fn(),
  getCachedProfilePictureUrl: vi.fn(() => null),
  setCachedProfilePictureUrl: vi.fn(),
}))

vi.mock('../lib/persist', async (original) => ({
  ...(await original<typeof import('../lib/persist')>()),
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
    updateCohort: vi.fn(async () => {}),
    enableCohort: vi.fn(),
    disableCohort: vi.fn(),
    deleteCohort: vi.fn(),
  },
  queuesApi: {
    updateCapacity: mocks.updateCapacity,
  },
}))

import { cohortsApi } from '../api'
import { loadJSON } from '../lib/persist'
import { mapBackendUserToEntry, migrateStorage, useQueueStore } from './queue'

const TOKENS = { accessToken: 'access', refreshToken: '', userId: 'u-1' }

function makeQueue(id: string, isOpen: boolean): Queue {
  return {
    id,
    name: `Queue ${id}`,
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
    mocks.reopenQueue.mockResolvedValue(undefined)
    mocks.fetchTicket.mockResolvedValue(null)
    mocks.fetchQueueById.mockResolvedValue(null)
    mocks.fetchQueueUsers.mockResolvedValue([])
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
    expect(mocks.reopenQueue).not.toHaveBeenCalled()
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

  it('reopens the same queue instead of creating a new one', async () => {
    useQueueStore.setState({ queues: [makeQueue('q-1', false)] })

    await expect(useQueueStore.getState().toggleQueue('q-1')).resolves.toBe(true)

    expect(mocks.reopenQueue).toHaveBeenCalledWith('q-1')
    expect(mocks.createQueueOnBackend).not.toHaveBeenCalled()
    expect(useQueueStore.getState().queues.map((queue) => [queue.id, queue.isOpen])).toEqual([['q-1', true]])
  })

  it('returns false when opening fails on the backend', async () => {
    useQueueStore.setState({ queues: [makeQueue('q-1', false)] })
    mocks.reopenQueue.mockRejectedValue(new Error('reopen failed'))

    await expect(useQueueStore.getState().toggleQueue('q-1')).resolves.toBe(false)
    expect(mocks.push).toHaveBeenCalledWith('Open failed', 'reopen failed', 'SYSTEM')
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

describe('queue line actions', () => {
  const backendQueue = { id: 'q-1', name: 'Queue q-1', maxCapacity: 10, isOpen: true, isFull: false, currentOccupants: 1 }
  const ticket = {
    queue: backendQueue,
    entry: { userId: 'u-1', username: 'ada', numberInQueue: 1, checkedIn: false },
    estimatedWaitMinutes: 0,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.loadTokens.mockReturnValue(TOKENS)
    mocks.fetchTicket.mockResolvedValue(null)
    mocks.fetchQueueById.mockResolvedValue(backendQueue)
    mocks.fetchQueueUsers.mockResolvedValue([])
    useQueueStore.setState({ queues: [makeQueue('q-1', true)], cohorts: [], activeTicket: null, lastJoinError: null })
  })

  it('takes the ticket from the server after joining', async () => {
    mocks.enterQueue.mockResolvedValue(undefined)
    mocks.fetchTicket.mockResolvedValue(ticket)

    await expect(useQueueStore.getState().joinByCode('123456', 'q-1')).resolves.toBe('joined')

    expect(mocks.enterQueue).toHaveBeenCalledWith('u-1', '123456', 'q-1')
    expect(useQueueStore.getState().activeTicket).toMatchObject({ queueId: 'q-1', position: 1 })
  })

  it('reports a rejected code without creating a ticket', async () => {
    mocks.enterQueue.mockRejectedValue(new Error('Wrong code'))

    await expect(useQueueStore.getState().joinByCode('000000', 'q-1')).resolves.toBe('invalid-code')
    expect(useQueueStore.getState().lastJoinError).toBe('Wrong code')
    expect(useQueueStore.getState().activeTicket).toBeNull()
  })

  it('asks which queue to join when several are open', async () => {
    useQueueStore.setState({ queues: [makeQueue('q-1', true), makeQueue('q-2', true)] })

    await expect(useQueueStore.getState().joinByCode('123456')).resolves.toBe('select-queue')
    expect(mocks.enterQueue).not.toHaveBeenCalled()
  })

  it('keeps the ticket when check-out only undoes a check-in', async () => {
    mocks.checkOut.mockResolvedValue(undefined)
    mocks.fetchTicket.mockResolvedValue({ ...ticket, entry: { ...ticket.entry, numberInQueue: 2 } })
    useQueueStore.setState({
      activeTicket: {
        queueId: 'q-1', entryId: 'u-1', joinedAt: '', position: 2, checkedIn: true, called: false, estimatedWaitMinutes: 5,
      },
    })

    await useQueueStore.getState().checkOut()

    expect(useQueueStore.getState().activeTicket).toMatchObject({ position: 2, checkedIn: false })
  })

  it('returns the name of the person called, or null when nobody is left', async () => {
    mocks.callNext.mockResolvedValueOnce({ served: null, called: { username: 'ada', firstName: 'Ada', numberInQueue: 1 } })
    await expect(useQueueStore.getState().callNext('q-1')).resolves.toBe('Ada')

    mocks.callNext.mockResolvedValueOnce({ served: null, called: null })
    await expect(useQueueStore.getState().callNext('q-1')).resolves.toBeNull()
  })

  it('rejects when serving fails, so no success message is shown', async () => {
    mocks.serveUser.mockRejectedValue(new Error('Not in this queue'))
    await expect(useQueueStore.getState().serveEntry('q-1', 'u-9')).rejects.toThrow('Not in this queue')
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

describe('cohorts', () => {
  it('keeps a saved edit even when refreshing the list fails', async () => {
    mocks.loadTokens.mockReturnValue(TOKENS)
    mocks.fetchCohorts.mockRejectedValue(new Error('offline'))
    vi.mocked(cohortsApi.updateCohort).mockResolvedValue(undefined)
    useQueueStore.setState({
      cohorts: [{ id: 'c-1', name: 'Old', description: '', createdAt: '', isActive: true }],
    })
    await useQueueStore.getState().updateCohort('c-1', 'New', 'Evening group')
    expect(useQueueStore.getState().cohorts[0]).toMatchObject({ name: 'New', description: 'Evening group' })
  })

  it('starts from empty lists when the data saved in the browser is damaged', () => {
    localStorage.setItem('qin:version', '4')
    for (const damaged of [null, {}, { cohorts: null, queues: 'x', activeTicket: 5 }, { cohorts: [{ id: 'c', name: null }] }]) {
      vi.mocked(loadJSON).mockReturnValueOnce(damaged)
      expect(migrateStorage()).toEqual({ cohorts: [], queues: [], activeTicket: null })
    }
  })
})
