import { create } from 'zustand'
import type { Role, User } from '../lib/types'
import { loadJSON, loadRecords, saveJSON } from '../lib/persist'
import { terminateSession } from '../session/sessionTermination'
import { tokenStorage } from '../auth/tokenStorage'
import { authApi, fullName, usersApi, type LoginResponse, type RegisterResponse, type UserSummary } from '../api'
import { ApiError } from '../api/client'

const USER_KEY = 'qin:user'

function mapLoginResponseToUser(response: LoginResponse, userIdentifier: string): User {
  // The login response has no name or email; fetchUserProfile fills those in right after.
  const isEmail = userIdentifier.includes('@')
  return {
    id: response.userId,
    name: isEmail ? userIdentifier.split('@')[0] : userIdentifier,
    email: isEmail ? userIdentifier : '',
    role: response.role as Role,
    emailVerified: true,
    createdAt: new Date().toISOString(),
    profilePictureUrl: response.profilePictureUrl ?? undefined,
    avatar: response.profilePictureUrl ?? undefined,
  }
}

function mapProfileToUser(profile: UserSummary): User {
  return {
    id: profile.id,
    name: fullName(profile),
    email: profile.email,
    role: profile.role,
    emailVerified: profile.verified,
    createdAt: profile.createdAt ?? new Date().toISOString(),
    profilePictureUrl: profile.profilePictureUrl,
    avatar: profile.profilePictureUrl ?? undefined,
    cohortId: profile.cohortId,
    cohortName: profile.cohortName,
  }
}

/** The backend prefixes device problems with a code, e.g. "DEVICE_MISMATCH: …". */
function loginErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Login failed. Please try again.'
  if (error.message.startsWith('DEVICE_MISMATCH')) {
    return 'This account is already linked to another device. Please contact your admin to reset your device binding.'
  }
  if (error.status >= 500) return 'Server error. Please try again later.'
  return error.message.replace(/^[A-Z_]+: /, '')
}

interface AuthState {
  user: User | null
  loading: boolean
  error: string | null
  /** `asAdmin` uses the admin entrance, which refuses members and accepts super admins. */
  login: (userIdentifier: string, pin: string, asAdmin?: boolean) => Promise<void>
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
  verifyEmailAndLogin: (email: string, otp: string) => Promise<void>
  resendVerification: (email: string) => Promise<void>
  forgotPassword: (email: string) => Promise<void>
  resetPassword: (token: string, newPassword: string) => Promise<void>
  updatePassword: (oldPassword: string, newPassword: string) => Promise<void>
  updateProfile: (names: { firstName: string; lastName: string }) => Promise<void>
  setProfilePicture: (url: string | null) => void
  logout: () => Promise<void>
  clearError: () => void
  fetchUserProfile: () => Promise<void>
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: loadRecords<User>([loadJSON<unknown>(USER_KEY, null)], ['id', 'name', 'role'])[0] ?? null,
  loading: false,
  error: null,

  login: async (userIdentifier, pin, asAdmin = false) => {
    set({ loading: true, error: null })
    const identifier = userIdentifier.trim()

    try {
      const response = await (asAdmin ? authApi.adminLogin : authApi.login)({ userIdentifier: identifier, pin })
      // Store the tokens first: pages start loading data as soon as `user` is set.
      tokenStorage.set(response.accessToken, response.refreshToken, response.userId)
      const user = mapLoginResponseToUser(response, identifier)
      saveJSON(USER_KEY, user)
      set({ user })
      await get().fetchUserProfile()
      set({ loading: false })
    } catch (error) {
      set({ loading: false, error: loginErrorMessage(error) })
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

  verifyEmailAndLogin: async (email, otp) => {
    set({ loading: true, error: null })
    try {
      const response = await authApi.verifyEmailAndLogin({ email, otp })
      tokenStorage.set(response.accessToken, response.refreshToken, response.userId)
      const user = mapLoginResponseToUser(response, email)
      saveJSON(USER_KEY, user)
      set({ user })
      await get().fetchUserProfile()
      set({ loading: false })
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

  updateProfile: async (names) => {
    const next = mapProfileToUser(await usersApi.updateMe(names))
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
    if (!tokenStorage.getAccess() && !tokenStorage.getRefresh()) return
    try {
      const next = mapProfileToUser(await usersApi.me())
      saveJSON(USER_KEY, next)
      set({ user: next })
    } catch {
      // Keep the stored profile; an ended session is handled by the API client.
    }
  },

  clearError: () => set({ error: null }),
}))

// Signing out in one tab signs out the others.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === USER_KEY && event.newValue === null) useAuthStore.setState({ user: null, error: null })
  })
}
