import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/api-client', () => ({ apiClient: { get: vi.fn() } }))

import { apiClient } from '../../lib/api-client'
import { cellText } from '../../lib/exportTable'
import { EXPORT_COLUMNS, exportRow, fetchAllVisits, periodLabel, type Visit } from './api'

const get = vi.mocked(apiClient.get)

const visit = (over: Partial<Visit> = {}): Visit => ({
  userId: 'u1',
  userName: 'Ada',
  cohortName: null,
  queueId: 'q1',
  queueName: 'Help desk',
  queueDate: '2026-12-24',
  outcome: 'SERVED',
  position: null,
  joinedAt: '2026-12-24T09:00:00Z',
  endedAt: '2026-12-24T09:12:00Z',
  ...over,
})

describe('queue history export', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('collects every page with the filter that is on', async () => {
    get.mockImplementation(async (url: string) => {
      const page = Number(new URLSearchParams(url.split('?')[1]).get('page'))
      return {
        inQueue: page === 0 ? [visit({ userName: 'Waiting', outcome: null, position: 2, endedAt: null })] : [],
        finished: [visit({ userName: `Page ${page}` })],
        totalFinished: 3,
        page,
        totalPages: 3,
      } as never
    })
    const all = await fetchAllVisits({ q: 'a & b', outcome: 'SERVED', from: '2026-12-01', to: '' })
    expect(all.map((v) => v.userName)).toEqual(['Waiting', 'Page 0', 'Page 1', 'Page 2'])
    for (const [url] of get.mock.calls) {
      const params = new URLSearchParams(url.split('?')[1])
      expect(params.get('q')).toBe('a & b')
      expect(params.get('outcome')).toBe('SERVED')
    }
  })

  it('fills one cell per column, and leaves the end empty for people still waiting', () => {
    const finished = exportRow(visit())
    expect(finished).toHaveLength(EXPORT_COLUMNS.length)
    expect(finished[4]).toBe('Served')
    expect(finished[7]).toBe(12)
    const waiting = exportRow(visit({ outcome: null, position: 3, endedAt: null }))
    expect(waiting[4]).toBe('In queue, #3')
    expect(waiting.slice(6).map(cellText)).toEqual(['—', '—'])
  })
})

describe('periodLabel', () => {
  it.each([
    ['', '', null],
    ['2026-12-24', '2026-12-24', /^\D*24\D*2026$/],
    ['2026-12-01', '2026-12-24', /1.* to .*24/],
    ['2026-12-01', '', /^from .*1/],
    ['', '2026-12-24', /^up to .*24/],
  ])('describes %j to %j', (from, to, expected) => {
    if (expected) expect(periodLabel({ from, to })).toMatch(expected)
    else expect(periodLabel({ from, to })).toBeNull()
  })
})
