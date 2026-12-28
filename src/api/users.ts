import { api } from './client'
import { API_ENDPOINTS } from './config'

/** A user as the backend describes them (`UserSummaryResponse`). */
export interface UserSummary {
  id: string
  firstName: string | null
  lastName: string | null
  username: string | null
  email: string
  phoneNumber: string | null
  whatsAppNumber: string | null
  gender: 'MALE' | 'FEMALE' | null
  role: 'NATIVE' | 'ADMIN' | 'SUPER_ADMIN'
  active: boolean
  verified: boolean
  inQueue: boolean
  checkedIn: boolean
  profilePictureUrl: string | null
  cohortId: string | null
  cohortName: string | null
  createdAt: string | null
  deviceName: string | null
  deviceBoundAt: string | null
  hasBoundDevice: boolean
}

export function fullName(user: Pick<UserSummary, 'firstName' | 'lastName' | 'username' | 'email'>): string {
  return [user.firstName, user.lastName].filter(Boolean).join(' ') || user.username || user.email
}

export const usersApi = {
  async me(): Promise<UserSummary> {
    return api.get<UserSummary>(API_ENDPOINTS.users.me)
  },

  async updateMe(data: { firstName: string; lastName: string }): Promise<UserSummary> {
    return api.patch<UserSummary>(API_ENDPOINTS.users.me, data)
  },
}
