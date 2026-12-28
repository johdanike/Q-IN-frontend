import { tokenStorage } from '../auth/tokenStorage'
import { API_BASE_URL } from '../api/config'
import { getOrCreateDeviceId } from '../lib/device'
import { realtime } from '../realtime/queueWebSocket'
import { resetAppCache } from '../cache/resetAppCache'
import { ROUTES, redirectToLogin } from '../navigation/routes'

export type TerminationReason = 'EXPIRED' | 'SESSION_INVALIDATED' | 'DEVICE_MISMATCH' | 'MANUAL'

let inFlight: Promise<void> | null = null

async function logoutWithTimeout(ms = 1200): Promise<void> {
  const token = tokenStorage.getAccess()
  if (!token) return
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), ms)
  try {
    await fetch(`${API_BASE_URL}/api/v1/users/logout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Device-Id': getOrCreateDeviceId(),
      },
      signal: controller.signal,
    })
  } catch {
    /* best-effort: local cleanup remains authoritative */
  } finally {
    clearTimeout(timeout)
  }
}

export async function terminateSession(
  reason: TerminationReason = 'MANUAL',
  opts?: { navigate?: (to: string, options?: { replace?: boolean }) => void }
): Promise<void> {
  if (inFlight) return inFlight
  inFlight = (async () => {
    try {
      // The server has already ended the session in every other case.
      if (reason === 'MANUAL') await logoutWithTimeout()
    } finally {
      await realtime.disconnect().catch(() => {})
      tokenStorage.clear()
      await resetAppCache().catch(() => {})
      try {
        localStorage.removeItem('qin:queues')
        localStorage.removeItem('qin:cohorts')
      } catch {}
      // lazy import to avoid circular deps
      try {
        const { useAuthStore } = await import('../stores/auth')
        useAuthStore.setState({ user: null, error: null })
      } catch {}
      try {
        const { useUiStore } = await import('../stores/ui')
        useUiStore.setState({ toast: null, sidebarOpen: false })
      } catch {}
      if (opts?.navigate) {
        opts.navigate(ROUTES.login, { replace: true })
      } else {
        try {
          redirectToLogin(reason)
        } catch {}
      }
    }
  })().finally(() => {
    inFlight = null
  })
  return inFlight
}
