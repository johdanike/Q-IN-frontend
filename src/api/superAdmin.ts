import { api } from './client'
import { API_ENDPOINTS } from './config'
import type { AdminRecord } from '../lib/types'

export interface SuperAdminLoginRequest {
  userIdentifier: string
  pin: string
}

export interface SuperAdminLoginResponse {
  accessToken: string
  refreshToken: string
  userId: string
  role: string
  message: string
}

export interface CreateAdminRequest {
  firstName: string
  lastName: string
  userName: string
  email: string
  tempPin: string
  gender: 'MALE' | 'FEMALE'
  phoneNumber: string
  whatsappNumber: string
}

export interface PromoteUserRequest {
  email: string
}

export const superAdminApi = {
  async login(credentials: { userIdentifier: string; pin: string }): Promise<{ accessToken: string; refreshToken: string; userId: string; role: string; message: string }> {
    return api.post(API_ENDPOINTS.superAdmin.login, credentials, false)
  },

  async getAdmins(): Promise<AdminRecord[]> {
    const response = await api.get<AdminRecord[]>(API_ENDPOINTS.superAdmin.admins)
    return response || []
  },

  async createAdmin(data: CreateAdminRequest): Promise<void> {
    await api.post(API_ENDPOINTS.superAdmin.createAdmin, data)
  },

  async promoteAdmin(email: string): Promise<void> {
    const query = new URLSearchParams({ email }).toString()
    await api.post(`${API_ENDPOINTS.superAdmin.promoteAdmin}?${query}`)
  },

  async suspendAdmin(id: string): Promise<void> {
    await api.patch(API_ENDPOINTS.superAdmin.suspendAdmin(id))
  },

  async activateAdmin(id: string): Promise<void> {
    await api.patch(API_ENDPOINTS.superAdmin.activateAdmin(id))
  },

  async deleteAdmin(id: string): Promise<void> {
    await api.delete(API_ENDPOINTS.superAdmin.deleteAdmin(id))
  },

  async resetDevice(id: string): Promise<void> {
    await api.post(API_ENDPOINTS.superAdmin.resetDevice(id))
  },
}