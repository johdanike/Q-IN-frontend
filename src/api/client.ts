import { API_BASE_URL, API_ENDPOINTS } from './config'
import { tokenStorage } from '../auth/tokenStorage'
import { getOrCreateDeviceId } from '../lib/device'

export interface ApiResponse<T = unknown> {
  success: boolean
  message: string
  data: T
}

export interface PaginatedResponse<T> {
  totalPages: number
  totalElements: number
  size: number
  content: T[]
  number: number
  sort: {
    empty: boolean
    sorted: boolean
    unsorted: boolean
  }
  pageable: {
    offset: number
    paged: boolean
    pageNumber: number
    pageSize: number
    sort: {
      empty: boolean
      sorted: boolean
      unsorted: boolean
    }
    unpaged: boolean
  }
  numberOfElements: number
  first: boolean
  last: boolean
  empty: boolean
}

export class ApiError extends Error {
  public status: number
  public data?: unknown
  public code?: string

  constructor(message: string, status: number, data?: unknown, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
    this.code = code
  }
}


async function getAuthToken(): Promise<string | null> {
  return tokenStorage.getAccess()
}

async function getRefreshToken(): Promise<string | null> {
  return tokenStorage.getRefresh()
}

function setTokens(accessToken: string, refreshToken: string, userId?: string): void {
  // Prefer a non-empty id from the refresh response over a possibly empty stored id.
  tokenStorage.set(accessToken, refreshToken, userId || tokenStorage.getUserId() || undefined)
}

function clearTokens(): void {
  tokenStorage.clear()
}

let refreshing: Promise<string | null> | null = null

/** Ends the session. Imported lazily because the stores import this module. */
async function endSession(reason: 'EXPIRED' | 'SESSION_INVALIDATED' | 'DEVICE_MISMATCH'): Promise<void> {
  const { terminateSession } = await import('../session/sessionTermination')
  await terminateSession(reason)
}

/**
 * Exchange the refresh token for a new access token. Concurrent callers share
 * one exchange. Resolves to null, leaving the tokens alone, when it fails.
 */
function refreshAccessToken(): Promise<string | null> {
  refreshing ??= exchangeRefreshToken().finally(() => {
    refreshing = null
  })
  return refreshing
}

let refreshRejected = false

/** Refresh the access token; sign out if the server says the refresh token is no longer valid. */
async function refreshOrSignOut(): Promise<string | null> {
  const token = await refreshAccessToken()
  if (!token && refreshRejected) await endSession('EXPIRED')
  return token
}

async function exchangeRefreshToken(): Promise<string | null> {
  refreshRejected = false
  const refreshToken = await getRefreshToken()
  if (!refreshToken) return null

  try {
    // Backend expects the refresh token as a request parameter, not a JSON body.
    const query = new URLSearchParams({ refreshToken }).toString()
    const response = await fetch(`${API_BASE_URL}${API_ENDPOINTS.auth.refreshToken}?${query}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Id': getOrCreateDeviceId(),
      },
    })

    const data: ApiResponse<{ accessToken: string; refreshToken: string; userId: string }> = await response.json()

    if (data.success && data.data.accessToken) {
      setTokens(data.data.accessToken, data.data.refreshToken, data.data.userId)
      return data.data.accessToken
    }
    refreshRejected = response.status >= 400 && response.status < 500 && response.status !== 429
  } catch {
    // Ignore refresh errors — tokens are preserved; callers handle the failure.
  }

  return null
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
  requiresAuth = true,
  isRetry = false
): Promise<T> {
  const headers: Record<string, string> = { 'X-Device-Id': getOrCreateDeviceId() }
  // The browser sets the multipart boundary itself for uploads.
  if (!(options.body instanceof FormData)) headers['Content-Type'] = 'application/json'

  if (requiresAuth) {
    const token = await getAuthToken()
    if (token) headers['Authorization'] = `Bearer ${token}`
  }

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, { ...options, headers })
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0, undefined, 'NETWORK')
  }

  let data: ApiResponse<T> & { code?: string }
  try {
    data = await response.json()
  } catch {
    throw new ApiError('Invalid response from server', response.status, undefined, 'INVALID_RESPONSE')
  }

  if (response.ok && data.success) return data.data as T

  if (response.status === 401 && requiresAuth) {
    if (data.code === 'SESSION_INVALIDATED' || data.code === 'DEVICE_MISMATCH') {
      await endSession(data.code)
    } else if (!isRetry && (await refreshOrSignOut())) {
      return request<T>(endpoint, options, requiresAuth, true)
    }
  }

  throw new ApiError(data.message ?? 'Request failed', response.status, data.data, data.code)
}

export const api = {
  get: <T>(endpoint: string, requiresAuth = true) =>
    request<T>(endpoint, { method: 'GET' }, requiresAuth),

  post: <T>(endpoint: string, body?: unknown, requiresAuth = true) =>
    request<T>(endpoint, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    }, requiresAuth),

  patch: <T>(endpoint: string, body?: unknown, requiresAuth = true) =>
    request<T>(endpoint, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    }, requiresAuth),

  put: <T>(endpoint: string, body?: unknown, requiresAuth = true) =>
    request<T>(endpoint, {
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
    }, requiresAuth),

  delete: <T>(endpoint: string, requiresAuth = true) =>
    request<T>(endpoint, { method: 'DELETE' }, requiresAuth),

  upload: <T>(endpoint: string, formData: FormData, requiresAuth = true) =>
    request<T>(endpoint, { method: 'POST', body: formData }, requiresAuth),
}

export { getAuthToken, getRefreshToken, setTokens, clearTokens, refreshAccessToken, refreshOrSignOut }
