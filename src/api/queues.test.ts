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

describe('queuesApi.updateCapacity', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the backend /{queueId}/capacity/{capacity} route', async () => {
    put.mockResolvedValueOnce(undefined)

    await expect(queuesApi.updateCapacity('q-42', 25)).resolves.toBeUndefined()

    expect(API_ENDPOINTS.queues.updateCapacity('q-42', 25)).toBe('/api/queue/q-42/capacity/25')
    expect(put).toHaveBeenCalledWith('/api/queue/q-42/capacity/25')
  })

  it('propagates backend failures so callers cannot report success', async () => {
    const failure = new Error('Backend unreachable')
    put.mockRejectedValueOnce(failure)

    await expect(queuesApi.updateCapacity('q-42', 25)).rejects.toBe(failure)
  })
})
