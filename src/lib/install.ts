import { create } from 'zustand'

/** Sent by Chrome, Edge, Samsung Internet and similar browsers when the app can be installed. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<unknown>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface InstallState {
  /** Open as an app, or just installed from this tab. */
  installed: boolean
  prompt: InstallPromptEvent | null
  /** Shows the browser's own install dialog. False when there is none to show. */
  install: () => Promise<boolean>
}

const browser = typeof window !== 'undefined'
const openAsApp = () =>
  browser &&
  (window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true)

export const useInstallStore = create<InstallState>((set, get) => ({
  installed: openAsApp(),
  prompt: null,
  install: async () => {
    const { prompt } = get()
    if (!prompt) return false
    set({ prompt: null }) // It can only be used once.
    await prompt.prompt()
    if ((await prompt.userChoice).outcome === 'accepted') set({ installed: true })
    return true
  },
}))

/** How to install by hand, for browsers that have no install dialog. */
export function installSteps(userAgent: string, touchPoints: number): string {
  // An iPad says it is a Mac, but Macs have no touch screen.
  if (/iPad|iPhone|iPod/.test(userAgent) || (userAgent.includes('Macintosh') && touchPoints > 1)) {
    return 'Tap the Share button in your browser, then “Add to Home Screen”.'
  }
  if (/Android/.test(userAgent)) return 'Open your browser’s menu, then tap “Install app” or “Add to Home screen”.'
  if (userAgent.includes('Macintosh') && /Version\/.*Safari/.test(userAgent)) return 'In the menu bar, choose File, then “Add to Dock”.'
  return 'Open your browser’s menu and choose “Install Q-In”. If it is not there, use Chrome or Edge.'
}

if (browser) {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault() // Shown from our own button instead.
    useInstallStore.setState({ prompt: event as InstallPromptEvent, installed: false })
  })
  window.addEventListener('appinstalled', () => useInstallStore.setState({ installed: true, prompt: null }))
}
