import { api, ApiError } from './client'
import { API_ENDPOINTS } from './config'
import { normalizeTotpCodeResponse, type TotpCodeResponse } from '../lib/totp'

export interface CreateQueueRequest {
  maxCapacity: number
  name?: string
  recurring?: boolean
}

export interface QueueSettings {
  name: string
  maxCapacity: number
  recurring: boolean
  serviceTimeMinutes: number | null
  gracePeriodMinutes: number | null
  /** "HH:mm" in Lagos time. */
  opensAt: string | null
  closesAt: string | null
}

export interface QueueStats {
  currentOccupancy: number
  availableSpace: number
  maxCapacity: number
}

export interface QueueUser {
  queueId?: string
  username: string
  role?: string
  gender?: string
  cohort?: string
  whatsAppNumber?: string
  numberInQueue: number
  profilePictureUrl?: string | null
  checkedIn?: boolean
  message?: string
}

export interface Queue {
  id: string
  name: string
  recurring?: boolean
  queueDate?: string | null
  isOpen: boolean
  isFull: boolean
  maxCapacity: number
  createdAt?: string
  createdDate?: string
}

export const queuesApi = {
  async createQueue(data: CreateQueueRequest): Promise<Queue> {
    return api.post<Queue>(API_ENDPOINTS.queues.create, data)
  },

  async getAllQueues(): Promise<{ queues: Queue[]; numberOfQueues: number | null }> {
    return api.get<{ queues: Queue[]; numberOfQueues: number | null }>(API_ENDPOINTS.queues.all)
  },

  async getTodayQueues(): Promise<{ queues: Queue[]; numberOfQueues: number | null }> {
    return api.get<{ queues: Queue[]; numberOfQueues: number | null }>(API_ENDPOINTS.queues.today)
  },

  async getQueueUsers(queueId: string): Promise<QueueUser[]> {
    return api.get<QueueUser[]>(API_ENDPOINTS.queues.getUsers(queueId))
  },

  async getQueueStats(queueId: string): Promise<QueueStats> {
    return api.get<QueueStats>(API_ENDPOINTS.queues.getStats(queueId))
  },

  async enterQueue(userId: string, code: string, queueId?: string): Promise<void> {
    const id = userId?.trim()
    if (!id) throw new ApiError('Your account could not be identified. Please sign in again.', 401)
    const params = new URLSearchParams({ code })
    if (queueId) params.set('queueId', queueId)
    return api.post<void>(`${API_ENDPOINTS.queues.enter(id)}?${params.toString()}`)
  },

  async exitQueue(userId: string): Promise<void> {
    const id = userId?.trim()
    if (!id) throw new ApiError('Your account could not be identified. Please sign in again.', 401)
    return api.delete<void>(API_ENDPOINTS.queues.exit(id))
  },

  async closeQueue(queueId: string): Promise<void> {
    return api.post<void>(API_ENDPOINTS.queues.close(queueId))
  },

  /** Saves all of a queue's settings. A missing time or hour removes it. Returns the queue as it is now. */
  async update(queueId: string, settings: QueueSettings): Promise<unknown> {
    return api.put<unknown>(API_ENDPOINTS.queues.update(queueId), settings)
  },

  async updateServiceTime(queueId: string, serviceTimeMinutes: number, gracePeriodMinutes: number): Promise<void> {
    return api.put<void>(API_ENDPOINTS.queues.updateServiceTime(queueId), {
      serviceTimeMinutes,
      gracePeriodMinutes,
    })
  },

  /** Times are "HH:mm" in Lagos time; null removes that limit. Returns the queue as it is now. */
  async updateHours(queueId: string, opensAt: string | null, closesAt: string | null): Promise<unknown> {
    return api.put<unknown>(API_ENDPOINTS.queues.updateHours(queueId), { opensAt, closesAt })
  },

  async deleteQueue(queueId: string): Promise<void> {
    return api.delete<void>(API_ENDPOINTS.queues.delete(queueId))
  },

  async getTotpCode(queueId: string): Promise<TotpCodeResponse> {
    const payload = await api.get<unknown>(API_ENDPOINTS.queues.totpCode(queueId))
    return normalizeTotpCodeResponse(payload)
  },

  async getTotpConfig(): Promise<{ timePeriodSeconds: number }> {
    const result = await api.get<unknown>(API_ENDPOINTS.queues.totpConfig)
    // Handle both envelope format { success, data } and raw { timePeriodSeconds }
    if (result && typeof result === 'object' && 'success' in result) {
      return (result as any).data as { timePeriodSeconds: number }
    }
    return result as { timePeriodSeconds: number }
  },

  async setTotpConfig(timePeriodSeconds: number): Promise<void> {
    return api.put<void>(API_ENDPOINTS.queues.totpConfig, { timePeriodSeconds })
  },

  async getServiceTimerStatus(userId: string): Promise<any> {
    return api.get<any>(API_ENDPOINTS.queues.serviceTimer(userId))
  },

  async startServiceTimer(userId: string): Promise<void> {
    return api.post<void>(API_ENDPOINTS.queues.startServiceTimer(userId))
  },

  async toggleQueue(queueId: string, isOpen: boolean): Promise<void> {
    return api.patch<void>(API_ENDPOINTS.queues.toggle(queueId), { isOpen })
  },

  async reopenQueue(queueId: string): Promise<void> {
    return api.post<void>(API_ENDPOINTS.queues.reopen(queueId))
  },

  async getPosition(userId: string): Promise<{ position: number; queueName: string }> {
    return api.get<{ position: number; queueName: string }>(API_ENDPOINTS.queues.position(userId))
  },
}