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
  /** 3 to 30 characters. */
  userName: string
  email: string
  tempPin: string
  gender: 'MALE' | 'FEMALE'
  phoneNumber?: string
  whatsappNumber?: string
}

export interface PromoteUserRequest {
  email: string
}

export const superAdminApi = {
  async login(credentials: { userIdentifier: string; pin: string }): Promise<{ accessToken: string; refreshToken: string; userId: string; role: string; message: string }> {
    return api.post(API_ENDPOINTS.superAdmin.login, credentials, false)
  },

  async getAdmins(): Promise<AdminRecord[]> {
    const response = await api.get<unknown>(API_ENDPOINTS.superAdmin.admins)
    let items: AdminRecord[] = []
    if (Array.isArray(response)) items = response as AdminRecord[]
    else if (response && typeof response === 'object') {
      const obj = response as Record<string, unknown>
      if (Array.isArray(obj.admins)) items = obj.admins as AdminRecord[]
      else if (Array.isArray(obj.data)) items = obj.data as AdminRecord[]
    }
    // Normalize: backend uses `active` (boolean), `username` (lowercase), `whatsAppNumber` (capital W)
    return items.map((item) => ({
      ...item,
      name: item.name || [item.firstName, item.lastName].filter(Boolean).join(' ') || item.username || item.userName || item.email || 'Unknown',
      active: item.active ?? (item.status === 'ACTIVE'),
      status: item.active ? 'ACTIVE' : (item.active === false ? 'SUSPENDED' : item.status),
      username: item.username ?? item.userName,
      whatsAppNumber: item.whatsAppNumber ?? item.whatsappNumber,
      hasBoundDevice: item.hasBoundDevice ?? Boolean(item.deviceName || item.deviceBoundAt),
      deviceName: item.deviceName ?? null,
      deviceBoundAt: item.deviceBoundAt ?? null,
    }))
  },

  async createAdmin(data: CreateAdminRequest): Promise<void> {
    await api.post(API_ENDPOINTS.superAdmin.createAdmin, data)
  },

  /** Turn an existing member into an admin. */
  async promoteToAdmin(email: string): Promise<void> {
    const query = new URLSearchParams({ email }).toString()
    await api.post(`${API_ENDPOINTS.superAdmin.promoteAdmin}?${query}`)
  },

  async suspendAdmin(id: string): Promise<void> {
    await api.patch(API_ENDPOINTS.superAdmin.suspendAdmin(id))
  },

  async deleteAdmin(id: string): Promise<void> {
    await api.delete(API_ENDPOINTS.superAdmin.deleteAdmin(id))
  },

  async resetDevice(id: string): Promise<void> {
    await api.post(API_ENDPOINTS.superAdmin.resetDevice(id))
  },
}