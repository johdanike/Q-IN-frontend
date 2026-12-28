import { describe, expect, it } from 'vitest'
import { clearSavedPageData, loadRecords } from './persist'

describe('saved browser data', () => {
  it('ignores anything that is not a list of records with text where text is needed', () => {
    expect(loadRecords(undefined, ['id'])).toEqual([])
    expect(loadRecords({ id: 'a' }, ['id'])).toEqual([])
    expect(loadRecords([null, 'x', { id: 'a', name: null }, { id: 'b', name: 'B' }], ['id', 'name'])).toEqual([
      { id: 'b', name: 'B' },
    ])
  })

  it('clears saved pages but keeps the person signed in', () => {
    localStorage.setItem('qin:data:v3', '{}')
    localStorage.setItem('qin:notifications', '[]')
    localStorage.setItem('qin:tokens', 'keep')
    clearSavedPageData()
    expect(localStorage.getItem('qin:data:v3')).toBeNull()
    expect(localStorage.getItem('qin:notifications')).toBeNull()
    expect(localStorage.getItem('qin:tokens')).toBe('keep')
  })
})
