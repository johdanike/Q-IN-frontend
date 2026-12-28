import { describe, expect, it } from 'vitest'
import { hoursError, hoursLabel, toTimeInput } from './queueHours'

describe('queue hours', () => {
  it('reads server times and copes with missing ones', () => {
    expect(toTimeInput('08:30:00')).toBe('08:30')
    expect(toTimeInput('08:30')).toBe('08:30')
    expect(toTimeInput(null)).toBe('')
  })

  it('describes the hours, including midnight and noon', () => {
    expect(hoursLabel({ opensAt: '01:00', closesAt: '08:30' })).toBe('1:00 AM to 8:30 AM')
    expect(hoursLabel({ opensAt: '00:00', closesAt: '12:05' })).toBe('12:00 AM to 12:05 PM')
    expect(hoursLabel({ closesAt: '17:00' })).toBe('Closes at 5:00 PM')
    expect(hoursLabel({})).toBeNull()
  })

  it('refuses a closing time that is not after the opening time', () => {
    expect(hoursError('08:30', '08:30')).toMatch(/later/)
    expect(hoursError('01:00', '08:30')).toBeNull()
    expect(hoursError('', '08:30')).toBeNull()
  })
})
