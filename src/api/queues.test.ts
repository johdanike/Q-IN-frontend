import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    status: number
    constructor(message: string, status = 0) {
      super(message)
      this.status = status
    }
  },
}))

import { queuesApi } from './queues'
import { api } from './client'
import { API_ENDPOINTS } from './config'

const put = vi.mocked(api.put)

describe('queuesApi.update', () => {
  const settings = {
    name: 'Front desk',
    maxCapacity: 25,
    recurring: true,
    serviceTimeMinutes: 5,
    gracePeriodMinutes: null,
    opensAt: '08:00',
    closesAt: null,
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sends every setting to the queue', async () => {
    put.mockResolvedValueOnce({ queueId: 'q-42' })

    await expect(queuesApi.update('q-42', settings)).resolves.toEqual({ queueId: 'q-42' })

    expect(API_ENDPOINTS.queues.update('q-42')).toBe('/api/queue/q-42')
    expect(put).toHaveBeenCalledWith('/api/queue/q-42', settings)
  })

  it('propagates backend failures so callers cannot report success', async () => {
    const failure = new Error('Backend unreachable')
    put.mockRejectedValueOnce(failure)

    await expect(queuesApi.update('q-42', settings)).rejects.toBe(failure)
  })
})
