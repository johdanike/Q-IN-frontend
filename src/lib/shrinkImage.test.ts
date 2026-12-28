import { describe, expect, it } from 'vitest'
import { fitWithin } from './shrinkImage'

describe('fitWithin', () => {
  it.each([
    [4032, 3024, 512, 384],
    [1000, 4000, 128, 512],
    [300, 200, 300, 200],
    [9000, 1, 512, 1],
  ])('draws %d x %d at %d x %d', (width, height, w, h) => {
    expect(fitWithin(width, height)).toEqual({ width: w, height: h })
  })
})
