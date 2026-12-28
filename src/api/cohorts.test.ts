import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

import { cohortsApi } from './cohorts'
import { api } from './client'
import { API_ENDPOINTS } from './config'

const get = vi.mocked(api.get)

function mockGet(payload: unknown): void {
  get.mockResolvedValue(payload as never)
}

describe('cohortsApi payload unwrapping', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('accepts the already-unwrapped payload returned by api.client', async () => {
    mockGet([
      { id: 'c-1', name: 'Cohort One', active: false },
      { id: 2, name: 'Cohort Two', isActive: true },
    ])

    await expect(cohortsApi.getAdminCohorts()).resolves.toEqual([
      { id: 'c-1', name: 'Cohort One', isActive: false, createdAt: undefined },
      { id: '2', name: 'Cohort Two', isActive: true, createdAt: undefined },
    ])
    expect(get).toHaveBeenCalledWith(API_ENDPOINTS.cohorts.adminList)
  })

  it('sends an empty description so an edit can clear it', async () => {
    await cohortsApi.updateCohort('c-1', { name: 'Cohort One', description: '' })
    expect(api.patch).toHaveBeenCalledWith('/api/v1/admin/c-1', { name: 'Cohort One', description: '' })
  })

  it('accepts legacy wrapped responses for both admin and public cohort lists', async () => {
    const wrapped = {
      success: true,
      message: 'ok',
      data: [{ id: 'c-2', name: 'Legacy', active: false, createdAt: '2026-01-01' }],
    }

    mockGet(wrapped)
    await expect(cohortsApi.getAdminCohorts()).resolves.toEqual([
      { id: 'c-2', name: 'Legacy', isActive: false, createdAt: '2026-01-01' },
    ])

    mockGet(wrapped)
    await expect(cohortsApi.getAllCohorts()).resolves.toEqual([
      { id: 'c-2', name: 'Legacy', isActive: false, createdAt: '2026-01-01' },
    ])
    expect(get).toHaveBeenCalledWith(API_ENDPOINTS.cohorts.list, false)
  })

  it('keeps the member count sent by the server', async () => {
    mockGet([{ id: 'c-9', name: 'Counted', active: true, memberCount: 16 }])
    await expect(cohortsApi.getAdminCohorts()).resolves.toMatchObject([{ id: 'c-9', memberCount: 16 }])
  })

  it('accepts a { cohorts: [...] } payload and preserves active:false', async () => {
    mockGet({ cohorts: [{ id: 'c-3', name: 'Disabled', active: false }] })

    const cohorts = await cohortsApi.getAllCohorts()

    expect(cohorts).toHaveLength(1)
    expect(cohorts[0]).toMatchObject({ id: 'c-3', name: 'Disabled', isActive: false })
  })

  it('defaults a missing active flag to true but never flips an explicit false', async () => {
    mockGet([{ id: 'c-4', name: 'Default active' }])
    await expect(cohortsApi.getAllCohorts()).resolves.toEqual([
      { id: 'c-4', name: 'Default active', isActive: true, createdAt: undefined },
    ])

    mockGet([{ id: 'c-5', name: 'Explicit inactive', isActive: false }])
    await expect(cohortsApi.getAllCohorts()).resolves.toEqual([
      { id: 'c-5', name: 'Explicit inactive', isActive: false, createdAt: undefined },
    ])
  })
})
