import { api, type ApiResponse } from './client'
import { API_ENDPOINTS } from './config'

export interface Cohort {
  id: string
  name: string
  isActive: boolean
  createdAt?: string
}

export interface CohortResponse {
  id: string
  name: string
  active?: boolean
  /** Some endpoints expose the flag with an `is` prefix. */
  isActive?: boolean
  createdAt?: string
}

export interface CreateCohortRequest {
  name: string
  description?: string
}

/**
 * `api.get/post/patch` already unwrap the backend's `{ success, message, data }`
 * envelope. Accept the legacy wrapped shape too so this module works during
 * the migration regardless of which client performs the request.
 */
type MaybeWrapped<T> = T | ApiResponse<T>

function unwrapPayload<T>(payload: MaybeWrapped<T> | null | undefined): T | null {
  if (payload && typeof payload === 'object' && 'success' in payload && 'data' in payload) {
    return (payload as ApiResponse<T>).data
  }
  return (payload ?? null) as T | null
}

function asArray<T>(payload: unknown): T[] {
  const data = unwrapPayload(payload as MaybeWrapped<unknown> | null)
  if (Array.isArray(data)) return data as T[]
  // Defensive: some list endpoints wrap the array in `{ cohorts: [...] }`.
  if (data && typeof data === 'object' && 'cohorts' in data && Array.isArray((data as { cohorts: unknown }).cohorts)) {
    return (data as { cohorts: T[] }).cohorts
  }
  return []
}

function toCohort(value: CohortResponse | null | undefined): Cohort | null {
  if (!value || value.id == null) return null
  return {
    id: String(value.id),
    name: String(value.name ?? ''),
    isActive: value.active ?? value.isActive ?? true,
    createdAt: value.createdAt,
  }
}

function toCohorts(payload: unknown): Cohort[] {
  return asArray<CohortResponse>(payload)
    .map(toCohort)
    .filter((cohort): cohort is Cohort => cohort !== null)
}

export const cohortsApi = {
  async getAllCohorts(): Promise<Cohort[]> {
    const payload = await api.get<MaybeWrapped<CohortResponse[]>>(API_ENDPOINTS.cohorts.list, false)
    return toCohorts(payload)
  },

  async createCohort(data: CreateCohortRequest): Promise<Cohort> {
    const payload = await api.post<MaybeWrapped<CohortResponse>>(API_ENDPOINTS.cohorts.create, data)
    const created = toCohort(unwrapPayload(payload))
    if (!created) throw new Error('Backend did not return a cohort')
    return created
  },

  async enableCohort(id: string): Promise<void> {
    await api.patch<void>(API_ENDPOINTS.cohorts.enable(id))
  },

  async disableCohort(id: string): Promise<void> {
    await api.patch<void>(API_ENDPOINTS.cohorts.disable(id))
  },

  async deleteCohort(id: string): Promise<void> {
    await api.delete<void>(API_ENDPOINTS.cohorts.delete(id))
  },

  // Admin-specific cohort functions
  async getAdminCohorts(): Promise<Cohort[]> {
    const payload = await api.get<MaybeWrapped<CohortResponse[]>>(API_ENDPOINTS.cohorts.adminList)
    return toCohorts(payload)
  },

  async getAdminCohortUsers(id: string): Promise<any[]> {
    const payload = await api.get<MaybeWrapped<any[]>>(API_ENDPOINTS.cohorts.adminUsers(id))
    return asArray<any>(payload)
  },

  async getCohortMemberCounts(): Promise<Record<string, number>> {
    try {
      const cohorts = await this.getAdminCohorts()
      const cohortUsers = await Promise.all(
        cohorts.map(async (cohort) => {
          try {
            const users = await this.getAdminCohortUsers(cohort.id)
            return { cohortId: cohort.id, count: users.length }
          } catch {
            return { cohortId: cohort.id, count: 0 }
          }
        })
      )
      return Object.fromEntries(cohortUsers.map(({ cohortId, count }) => [cohortId, count]))
    } catch {
      return {}
    }
  },
}
