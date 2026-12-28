import { api } from './client'
import { API_ENDPOINTS } from './config'

export interface AdminLoginRequest {
  userIdentifier: string
  pin: string
}

export interface AdminLoginResponse {
  accessToken: string
  refreshToken: string
  userId: string
  role: string
  message: string
}

export const adminApi = {
  async login(credentials: AdminLoginRequest): Promise<AdminLoginResponse> {
    return api.post<AdminLoginResponse>(API_ENDPOINTS.admin.login, credentials, false)
  },

  async activateUser(userId: string): Promise<void> {
    await api.patch<void>(API_ENDPOINTS.admin.activateUser(userId))
  },

  async resetDevice(userId: string): Promise<void> {
    await api.post<void>(API_ENDPOINTS.superAdmin.resetDevice(userId))
  },

  async suspendUser(userId: string): Promise<void> {
    await api.patch<void>(API_ENDPOINTS.admin.suspendUser(userId))
  },

  async deleteMember(userId: string): Promise<void> {
    await api.delete<void>(API_ENDPOINTS.admin.deleteMember(userId))
  },
}