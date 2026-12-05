import type { ReactNode } from 'react'
import { StompProvider } from '../lib/stomp-provider'
import { useAuthStore } from '../stores/auth'

export function AppProviders({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((state) => state.accessToken)

  return <StompProvider token={token}>{children}</StompProvider>
}