export const ROUTES = {
  landing: '/',
  login: '/login',
  adminLogin: '/admin/login',
  verifyEmail: '/verify-email',
  dashboard: '/app/dashboard',
} as const

export function redirectToLogin(reason?: string): void {
  if (typeof window !== 'undefined') {
    const url = new URL(ROUTES.login, window.location.origin)
    if (reason) {
      url.searchParams.set('reason', reason)
    }
    if (window.location.pathname !== ROUTES.login) {
      window.location.replace(url.toString())
    }
  }
}
