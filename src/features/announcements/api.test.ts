import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '../../lib/api-client'
import { pinAnnouncement, saveAnnouncement } from './api'

vi.mock('../../lib/api-client', () => ({ apiClient: { post: vi.fn(), put: vi.fn(), delete: vi.fn() } }))

const input = { title: 'Closed Friday', message: 'Public holiday', category: 'IMPORTANT' as const }

describe('saveAnnouncement', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('posts a new announcement', async () => {
    await saveAnnouncement(input)
    expect(apiClient.post).toHaveBeenCalledWith('/api/announcements', input)
    expect(apiClient.put).not.toHaveBeenCalled()
  })

  it('saves changes to an existing one', async () => {
    await saveAnnouncement({ id: 'a-1', ...input })
    expect(apiClient.put).toHaveBeenCalledWith('/api/announcements/a-1', input)
    expect(apiClient.post).not.toHaveBeenCalled()
  })
})

describe('pinAnnouncement', () => {
  it('pins and unpins', async () => {
    await pinAnnouncement({ id: 'a-1', pinned: true })
    expect(apiClient.put).toHaveBeenCalledWith('/api/announcements/a-1/pin')
    await pinAnnouncement({ id: 'a-1', pinned: false })
    expect(apiClient.delete).toHaveBeenCalledWith('/api/announcements/a-1/pin')
  })
})
