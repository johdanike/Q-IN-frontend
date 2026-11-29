import { describe, expect, it } from 'vitest'
import { normalizeTotpCodeResponse } from './totp'

describe('normalizeTotpCodeResponse', () => {
  it('uses the backend validForSeconds field', () => {
    expect(normalizeTotpCodeResponse({ code: '123456', validForSeconds: 30 })).toEqual({
      code: '123456',
      expiresIn: 30,
    })
  })

  it('falls back to the legacy expiresIn field', () => {
    expect(normalizeTotpCodeResponse({ code: '654321', expiresIn: 45 })).toEqual({
      code: '654321',
      expiresIn: 45,
    })
  })

  it('defaults to 30 when the countdown field is missing', () => {
    expect(normalizeTotpCodeResponse({ code: '111111' })).toEqual({ code: '111111', expiresIn: 30 })
    expect(normalizeTotpCodeResponse({})).toEqual({ code: '', expiresIn: 30 })
    expect(normalizeTotpCodeResponse(null)).toEqual({ code: '', expiresIn: 30 })
  })

  it('defaults zero, negative and invalid countdowns to 30', () => {
    for (const seconds of [0, -5, 'not-a-number', null, undefined, NaN]) {
      expect(normalizeTotpCodeResponse({ code: '000000', validForSeconds: seconds }).expiresIn).toBe(30)
      expect(normalizeTotpCodeResponse({ code: '000000', expiresIn: seconds }).expiresIn).toBe(30)
    }
  })

  it('floors fractional positive countdowns', () => {
    expect(normalizeTotpCodeResponse({ code: '222222', validForSeconds: 45.9 }).expiresIn).toBe(45)
    expect(normalizeTotpCodeResponse({ code: '222222', expiresIn: '30' }).expiresIn).toBe(30)
  })
})
