import { create } from 'zustand'
import type { Role, User } from '../lib/types'
import { loadJSON, saveJSON } from '../lib/persist'
import { terminateSession } from '../session/sessionTermination'
import { tokenStorage } from '../auth/tokenStorage'
import { authApi, type LoginResponse, type RegisterResponse } from '../api'
import { ApiError } from '../api/client'

const USER_KEY = 'qin:user'

function mapLoginResponseToUser(response: LoginResponse, userIdentifier: string): User {
  // Backend returns userId and role in login response; email is in JWT
  // If userIdentifier looks like an email, use it; otherwise leave empty
  const email = userIdentifier.includes('@') ? userIdentifier : ''
  // Derive name from email prefix or leave empty
  const name = email ? email.split('@')[0].replace(/[._-]/g, ' ') : ''

  return {
    id: response.userId,
    name,
    email,
    role: response.role as Role,
    emailVerified: true,
    createdAt: new Date().toISOString(),
    profilePictureUrl: response.profilePictureUrl ?? undefined,
    avatar: response.profilePictureUrl ?? undefined,
  }
}

// Multi-tab synchronization: listen for auth storage changes
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === 'qin:user' && event.newValue === null) {
      // Auth was cleared in another tab - clear local state
      try {
        const { useAuthStore } = require('./stores/auth')
        useAuthStore.setState({ user: null, error: null })
      } catch {}
    }
  })
}

interface AuthState {
  user: User | null
  loading: boolean
  error: string | null
  login: (userIdentifier: string, pin: string, isAdmin?: boolean, isSuperAdmin?: boolean) => Promise<void>
  register: (data: {
    firstName: string
    lastName: string
    userName?: string | null
    pin: string
    email: string
    phoneNumber?: string | null
    whatsappNumber?: string | null
    gender: 'MALE' | 'FEMALE'
    cohortId: string
  }) => Promise<void>
  verifyEmail: (email: string, otp: string) => Promise<void>
  verifyEmailAndLogin: (email: string, otp: string) => Promise<void>
  resendVerification: (email: string) => Promise<void>
  forgotPassword: (email: string) => Promise<void>
  resetPassword: (token: string, newPassword: string) => Promise<void>
  refreshToken: () => Promise<void>
  updatePassword: (oldPassword: string, newPassword: string) => Promise<void>
  updateProfile: (patch: Partial<Pick<User, 'name'>>) => void
  setProfilePicture: (url: string | null) => void
  logout: () => Promise<void>
  clearError: () => void
  fetchUserProfile: () => Promise<void>
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: loadJSON<User | null>(USER_KEY, null),
  loading: false,
  error: null,

  login: async (userIdentifier, pin, isAdmin = false, isSuperAdmin = false) => {
    set({ loading: true, error: null })

    try {
      let response: LoginResponse
      if (isSuperAdmin) {
        response = await authApi.superAdminLogin({ userIdentifier, pin })
      } else if (isAdmin) {
        response = await authApi.adminLogin({ userIdentifier, pin })
      } else {
        response = await authApi.login({ userIdentifier, pin })
      }

      const user = mapLoginResponseToUser(response, userIdentifier)
      saveJSON(USER_KEY, user)
      set({ user, loading: false, error: null })

      // Persist auth tokens so subsequent API requests are authenticated
      tokenStorage.set(response.accessToken, response.refreshToken, response.userId)

      await get().fetchUserProfile()
    } catch (error) {
      let message = 'Login failed. Please try again.'
      if (error instanceof ApiError) {
        if (error.code === 'DEVICE_MISMATCH') {
          message = 'This account is already linked to another device. Please contact your admin to reset your device binding.'
        } else if (error.code === 'SESSION_INVALIDATED') {
          message = 'Your session has been invalidated. Please log in again.'
        } else if (error.status === 401) {
          const data = error.data as { message?: string } | undefined
          message = data?.message ?? 'Invalid email/username or PIN.'
        } else if (error.status === 403) {
          message = 'Account not verified. Please check your email.'
        } else if (error.status === 429) {
          message = 'Too many attempts. Please wait a moment.'
        } else if (error.status >= 500) {
          message = 'Server error. Please try again later.'
        } else {
          const data = error.data as { message?: string } | undefined
          message = data?.message ?? error.message
        }
      } else if (error instanceof Error) {
        message = error.message
      }
      set({ loading: false, error: message })
      throw error
    }
  },

  register: async (data) => {
    set({ loading: true, error: null })

    try {
      const response: RegisterResponse = await authApi.register(data)
      const user: User = {
        id: response.userId,
        name: `${data.firstName} ${data.lastName}`,
        email: data.email,
        role: 'NATIVE',
        emailVerified: false,
        createdAt: new Date().toISOString(),
      }
      saveJSON(USER_KEY, user)
      set({ user, loading: false, error: null })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Registration failed. Please try again.'
      set({ loading: false, error: message })
      throw error
    }
  },

  verifyEmail: async (email, otp) => {
    set({ loading: true, error: null })
    try {
      await authApi.verifyEmail({ email, otp })
      const user = get().user
      if (user) {
        const next = { ...user, emailVerified: true }
        saveJSON(USER_KEY, next)
        set({ user: next, loading: false, error: null })
      } else {
        set({ loading: false, error: null })
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Email verification failed.'
      set({ loading: false, error: message })
      throw error
    }
  },

  verifyEmailAndLogin: async (email, otp) => {
    set({ loading: true, error: null })
    try {
      const response = await authApi.verifyEmailAndLogin({ email, otp })
      const user = mapLoginResponseToUser(response, email)
      saveJSON(USER_KEY, user)
      set({ user, loading: false, error: null })

      tokenStorage.set(response.accessToken, response.refreshToken, response.userId)

      await get().fetchUserProfile()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Email verification failed.'
      set({ loading: false, error: message })
      throw error
    }
  },

  resendVerification: async (email) => {
    set({ loading: true, error: null })
    try {
      await authApi.resendVerification(email)
      set({ loading: false, error: null })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to resend verification.'
      set({ loading: false, error: message })
      throw error
    }
  },

  forgotPassword: async (email) => {
    set({ loading: true, error: null })
    try {
      await authApi.forgotPassword(email)
      set({ loading: false, error: null })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to send reset email.'
      set({ loading: false, error: message })
      throw error
    }
  },

  resetPassword: async (token, newPassword) => {
    set({ loading: true, error: null })
    try {
      await authApi.resetPassword(token, newPassword)
      set({ loading: false, error: null })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Password reset failed.'
      set({ loading: false, error: message })
      throw error
    }
  },

  refreshToken: async () => {
    try {
      const refreshToken = localStorage.getItem('qin:refreshToken')
      if (!refreshToken) throw new Error('No refresh token')
      const response = await authApi.refreshToken(refreshToken)
      localStorage.setItem('qin:accessToken', response.accessToken)
      localStorage.setItem('qin:refreshToken', response.refreshToken)
    } catch {
      localStorage.removeItem('qin:accessToken')
      localStorage.removeItem('qin:refreshToken')
      localStorage.removeItem(USER_KEY)
      set({ user: null, error: null })
      throw new Error('Session expired')
    }
  },

  updatePassword: async (oldPassword, newPassword) => {
    set({ loading: true, error: null })
    try {
      await authApi.updatePassword({ oldPassword, newPassword })
      set({ loading: false, error: null })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Password update failed.'
      set({ loading: false, error: message })
      throw error
    }
  },

  updateProfile: (patch) => {
    const user = get().user
    if (!user) return
    const next = { ...user, ...patch }
    saveJSON(USER_KEY, next)
    set({ user: next })
  },

  setProfilePicture: (url: string | null) => {
    const user = get().user
    if (!user) return
    const next = { ...user, profilePictureUrl: url, avatar: url ?? undefined }
    saveJSON(USER_KEY, next)
    set({ user: next })
  },

  logout: async () => {
    await terminateSession()
  },

  fetchUserProfile: async () => {
    // This would fetch the full user profile from an API endpoint
    // For now, we'll use the stored user data
    // TODO: Implement actual profile fetch when API endpoint is available
  },

  clearError: () => set({ error: null }),
}))