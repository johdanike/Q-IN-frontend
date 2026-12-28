import { useMemo, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAuthStore } from '../stores/auth'

export function AppProviders({ children }: { children: ReactNode }) {
  const userId = useAuthStore((state) => state.user?.id)
  // A fresh cache per account, so nobody sees the previous user's chats or swaps.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const client = useMemo(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }), [userId])
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}
