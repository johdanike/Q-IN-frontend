import { beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenStorage } from '../auth/tokenStorage'
import { API_ENDPOINTS } from './config'
import { refreshAccessToken } from './client'
import { cohortsApi } from './cohorts'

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

function call(index: number): { url: string; init: RequestInit } {
  const [url, init] = fetchMock.mock.calls[index] as [string, RequestInit]
  return { url, init }
}

const refreshed = {
  accessToken: 'new-access',
  refreshToken: 'new-refresh',
  userId: 'u-1',
  role: 'ADMIN',
  message: 'Token refreshed',
}

describe('admin API token refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', fetchMock)
    localStorage.clear()
  })

  it('sends the refresh token as a request parameter and persists the result', async () => {
    tokenStorage.set('expired-access', 'refresh-token', 'u-1')
    fetchMock.mockResolvedValueOnce(envelope(refreshed))

    await expect(refreshAccessToken()).resolves.toBe('new-access')

    const { url, init } = call(0)
    const parsed = new URL(url)
    expect(`${parsed.origin}${parsed.pathname}`).toBe(`${API_ROOT}${API_ENDPOINTS.auth.refreshToken}`)
    expect(parsed.searchParams.get('refreshToken')).toBe('refresh-token')
    expect(init.method).toBe('POST')
    expect(init.body).toBeUndefined()

    expect(tokenStorage.getAccess()).toBe('new-access')
    expect(tokenStorage.getRefresh()).toBe('new-refresh')
    expect(tokenStorage.getUserId()).toBe('u-1')
  })

  it('URL-encodes refresh tokens with reserved characters', async () => {
    tokenStorage.set('expired-access', 'a+b/c=', 'u-1')
    fetchMock.mockResolvedValueOnce(envelope(refreshed))

    await refreshAccessToken()

    expect(new URL(call(0).url).searchParams.get('refreshToken')).toBe('a+b/c=')
  })

  it('renews an expired access token and retries an admin cohort disable', async () => {
    tokenStorage.set('expired-access', 'refresh-token', 'u-1')
    fetchMock
      .mockResolvedValueOnce(rawBody({ success: false, message: 'expired', data: null }, 401))
      .mockResolvedValueOnce(envelope(refreshed))
      .mockResolvedValueOnce(envelope(null))

    await expect(cohortsApi.disableCohort('c-1')).resolves.toBeUndefined()

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(new URL(call(1).url).searchParams.get('refreshToken')).toBe('refresh-token')
    expect(call(2).init.method).toBe('PATCH')
    expect((call(2).init.headers as Record<string, string>).Authorization).toBe('Bearer new-access')
    expect(call(2).url).toBe(`${API_ROOT}${API_ENDPOINTS.cohorts.disable('c-1')}`)
  })

  it('returns null and preserves tokens when the backend rejects the refresh', async () => {
    tokenStorage.set('expired-access', 'refresh-token', 'u-1')
    fetchMock.mockResolvedValueOnce(rawBody({ success: false, message: 'invalid token', data: null }, 401))

    await expect(refreshAccessToken()).resolves.toBeNull()

    expect(tokenStorage.getAccess()).toBe('expired-access')
    expect(tokenStorage.getRefresh()).toBe('refresh-token')
    expect(tokenStorage.getUserId()).toBe('u-1')
  })

  it('returns null and preserves tokens when the refresh request fails', async () => {
    tokenStorage.set('expired-access', 'refresh-token', 'u-1')
    fetchMock.mockRejectedValueOnce(new Error('offline'))

    await expect(refreshAccessToken()).resolves.toBeNull()

    expect(tokenStorage.getAccess()).toBe('expired-access')
    expect(tokenStorage.getRefresh()).toBe('refresh-token')
  })
})
