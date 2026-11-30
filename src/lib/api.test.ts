import { beforeEach, describe, expect, it, vi } from 'vitest'

// lib/api imports session termination (which pulls in stores); these tests only
// exercise the transport boundary, so keep that dependency inert and offline.
vi.mock('../session/sessionTermination', () => ({ terminateSession: vi.fn() }))

import {
  ApiError,
  createQueueOnBackend,
  enterQueue,
  exitQueue,
  fetchAllQueues,
  fetchTodayQueues,
  fetchTotpCode,
  loadTokens,
  normalizeBackendQueue,
  saveTokens,
} from './api'

const fetchMock = vi.fn()
const API_ROOT = 'https://api.test.invalid'

function envelope<T>(data: T, status = 200): Response {
  return new Response(JSON.stringify({ success: true, message: 'ok', data }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function rawBody<T>(body: T, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function headers(callIndex: number): Record<string, string> {
  return (fetchMock.mock.calls[callIndex][1] as RequestInit | undefined)?.headers as Record<string, string>
}

describe('normalizeBackendQueue', () => {
  it('maps queueId/open/full to canonical id/isOpen/isFull with a real string id', () => {
    const queue = normalizeBackendQueue({
      queueId: 'q-1',
      name: 'Alpha',
      maxCapacity: 10,
      open: true,
      full: false,
    })

    expect(queue).not.toBeNull()
    expect(queue).toMatchObject({ id: 'q-1', queueId: 'q-1', isOpen: true, isFull: false })
    expect(typeof queue?.id).toBe('string')
    expect(queue?.id).not.toBeUndefined()
    expect(Object.prototype.hasOwnProperty.call(queue, 'id')).toBe(true)
  })

  it('prefers canonical fields when both wire and canonical fields are present', () => {
    expect(
      normalizeBackendQueue({
        id: 'q-2',
        queueId: 'q-9',
        isOpen: false,
        open: true,
        isFull: true,
        full: false,
      }),
    ).toMatchObject({ id: 'q-2', isOpen: false, isFull: true })
  })

  it('rejects payloads without any usable id', () => {
    expect(normalizeBackendQueue({ open: true })).toBeNull()
    expect(normalizeBackendQueue(null)).toBeNull()
  })
})

describe('queue list/create normalization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', fetchMock)
  })

  it('normalizes a direct array from fetchAllQueues', async () => {
    fetchMock.mockResolvedValueOnce(
      envelope([{ queueId: 'all-1', name: 'One', maxCapacity: 5, open: true, full: false }]),
    )

    const result = await fetchAllQueues()

    expect(fetchMock.mock.calls[0][0]).toBe(`${API_ROOT}/api/queue/all`)
    expect(result.queues).toHaveLength(1)
    expect(result.queues[0]).toMatchObject({ id: 'all-1', isOpen: true, isFull: false })
    expect(typeof result.queues[0].id).toBe('string')
    expect(result.numberOfQueues).toBe(1)
  })

  it('normalizes the wrapped { queues } shape from fetchAllQueues', async () => {
    fetchMock.mockResolvedValueOnce(
      rawBody({
        queues: [{ queueId: 'all-2', maxCapacity: 3, open: false, full: true }],
        message: 'all good',
        numberOfQueues: 1,
      }),
    )

    const result = await fetchAllQueues()

    expect(result.queues[0]).toMatchObject({ id: 'all-2', isOpen: false, isFull: true })
    expect(result.message).toBe('all good')
    expect(result.numberOfQueues).toBe(1)
  })

  it('normalizes fetchTodayQueues responses', async () => {
    fetchMock.mockResolvedValueOnce(
      rawBody({ queues: [{ queueId: 'today-1', maxCapacity: 8, open: true, full: false }] }),
    )

    const result = await fetchTodayQueues()

    expect(fetchMock.mock.calls[0][0]).toBe(`${API_ROOT}/api/queue/today`)
    expect(result.queues[0]).toMatchObject({ id: 'today-1', isOpen: true, isFull: false })
    expect(result.numberOfQueues).toBe(1)
  })

  it('normalizes the queue returned by createQueueOnBackend', async () => {
    fetchMock.mockResolvedValueOnce(
      envelope({ queueId: 'created-1', name: 'Live', maxCapacity: 20, open: true, full: false }),
    )
    const payload = { queueId: 'local-id', maxCapacity: 20, name: 'Live' }

    const created = await createQueueOnBackend(payload)

    expect(fetchMock.mock.calls[0][0]).toBe(`${API_ROOT}/api/queue/create`)
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)).toEqual(payload)
    expect(created).toMatchObject({ id: 'created-1', isOpen: true, isFull: false })
    expect(typeof created?.id).toBe('string')
    expect(created?.id).not.toBeUndefined()
  })

  it('normalizes TOTP responses at the API boundary', async () => {
    fetchMock.mockResolvedValueOnce(envelope({ code: '123456', validForSeconds: 30 }))
    await expect(fetchTotpCode('q-1')).resolves.toEqual({ code: '123456', expiresIn: 30 })

    fetchMock.mockResolvedValueOnce(envelope({ code: '654321', expiresIn: 45 }))
    await expect(fetchTotpCode('q-1')).resolves.toEqual({ code: '654321', expiresIn: 45 })
  })
})

describe('loadTokens and authorization headers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', fetchMock)
  })

  it('returns null without any token', () => {
    expect(loadTokens()).toBeNull()
  })

  it('accepts an access-only session', () => {
    saveTokens({ accessToken: 'access-only', refreshToken: '', userId: 'u-1' })
    expect(loadTokens()).toEqual({ accessToken: 'access-only', refreshToken: '', userId: 'u-1' })
  })

  it('accepts a refresh-only session', () => {
    saveTokens({ accessToken: '', refreshToken: 'refresh-only', userId: 'u-2' })
    expect(loadTokens()).toEqual({ accessToken: '', refreshToken: 'refresh-only', userId: 'u-2' })
  })

  it('accepts both tokens', () => {
    saveTokens({ accessToken: 'access', refreshToken: 'refresh', userId: 'u-3' })
    expect(loadTokens()).toEqual({ accessToken: 'access', refreshToken: 'refresh', userId: 'u-3' })
  })

  it('attaches the bearer token when an access token is available', async () => {
    saveTokens({ accessToken: 'access', refreshToken: '', userId: 'u-1' })
    fetchMock.mockResolvedValueOnce(envelope([]))

    await fetchAllQueues()

    expect(fetchMock.mock.calls[0][0]).toBe(`${API_ROOT}/api/queue/all`)
    expect(headers(0)).toMatchObject({ Authorization: 'Bearer access' })
  })

  it('refreshes a refresh-only session and retries with the new bearer token', async () => {
    saveTokens({ accessToken: '', refreshToken: 'refresh-only', userId: 'u-2' })
    fetchMock
      .mockResolvedValueOnce(rawBody({ success: false, message: 'expired', data: null }, 401))
      .mockResolvedValueOnce(
        envelope({ accessToken: 'new-access', refreshToken: 'new-refresh', userId: 'u-2' }),
      )
      .mockResolvedValueOnce(envelope([]))

    await fetchAllQueues()

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(headers(0)).not.toHaveProperty('Authorization')
    expect(fetchMock.mock.calls[1][0]).toContain('/api/v1/users/refresh-token?refreshToken=refresh-only')
    expect(fetchMock.mock.calls[2][0]).toBe(`${API_ROOT}/api/queue/all`)
    expect(headers(2)).toMatchObject({ Authorization: 'Bearer new-access' })
  })

  it('never builds a user-scoped enter URL with an empty id', async () => {
    await expect(enterQueue('', '123456')).rejects.toMatchObject({ status: 401 })
    await expect(enterQueue('   ', '123456')).rejects.toMatchObject({ status: 401 })
    await expect(exitQueue('')).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('uses a real user id in the enter URL', async () => {
    fetchMock.mockResolvedValueOnce(
      envelope({ queueId: 'q-1', username: 'u-1', numberInQueue: 1 }),
    )

    await enterQueue('u-1', '123456', 'q-1')

    const url = fetchMock.mock.calls[0][0] as string
    expect(url).toBe(`${API_ROOT}/api/queue/u-1/enter?code=123456&queueId=q-1`)
    expect(url).not.toContain('/queue//')
  })

  it('surfaces an ApiError when no refresh token can recover a 401', async () => {
    saveTokens({ accessToken: 'expired-access', refreshToken: '', userId: 'u-1' })
    fetchMock.mockResolvedValueOnce(rawBody({ success: false, message: 'expired', data: null }, 401))

    await expect(fetchAllQueues()).rejects.toBeInstanceOf(ApiError)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
