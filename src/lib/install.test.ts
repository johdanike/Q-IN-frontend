import { beforeEach, describe, expect, it, vi } from 'vitest'
import { installSteps, useInstallStore } from './install'

describe('installSteps', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
  it.each([
    ['iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5, 'Add to Home Screen'],
    ['iPad', mac, 5, 'Add to Home Screen'],
    ['Mac', mac, 0, 'Add to Dock'],
    ['Android', 'Mozilla/5.0 (Android 15; Mobile; rv:140.0) Firefox/140.0', 5, 'Install app'],
    ['computer', 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Firefox/140.0', 0, 'Chrome or Edge'],
  ])('explains it for %s', (_, userAgent, touchPoints, expected) => {
    expect(installSteps(userAgent, touchPoints)).toContain(expected)
  })
})

describe('install', () => {
  beforeEach(() => useInstallStore.setState({ installed: false, prompt: null }))

  const offer = (outcome: 'accepted' | 'dismissed') => {
    const prompt = vi.fn(async () => undefined)
    useInstallStore.setState({ prompt: { prompt, userChoice: Promise.resolve({ outcome }) } as never })
    return prompt
  }

  it('has nothing to show without the browser’s dialog', async () => {
    expect(await useInstallStore.getState().install()).toBe(false)
  })

  it.each([['accepted', true], ['dismissed', false]] as const)('shows the dialog once when %s', async (outcome, installed) => {
    const prompt = offer(outcome)
    expect(await useInstallStore.getState().install()).toBe(true)
    expect(await useInstallStore.getState().install()).toBe(false)
    expect(prompt).toHaveBeenCalledTimes(1)
    expect(useInstallStore.getState().installed).toBe(installed)
  })
})
