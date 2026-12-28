import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useChannel } from '../../hooks/useRealtime'
import { apiClient } from '../../lib/api-client'
import { useQueueStore } from '../../stores/queue'
import type { SwapRequest } from './types'

const BASE = '/api/queue/swap'

/** Every swap list, so one invalidation refreshes them all. */
const ALL = ['swap'] as const

/** Keeps every swap list current. Mounted once, in the app shell. */
export function useSwapUpdates() {
  const qc = useQueryClient()
  const refresh = () => void qc.invalidateQueries({ queryKey: ALL })
  useChannel('/user/queue/swaps', refresh)
  useChannel('/user/queue/ticket', refresh)
}

export function useIncomingSwaps(enabled = true) {
  return useQuery<SwapRequest[]>({
    queryKey: [...ALL, 'incoming'],
    enabled,
    queryFn: () => apiClient.get<SwapRequest[]>(`${BASE}/incoming`, true),
    refetchInterval: 15000,
  })
}

export function useOutgoingSwaps(enabled = true) {
  return useQuery<SwapRequest[]>({
    queryKey: [...ALL, 'outgoing'],
    enabled,
    queryFn: () => apiClient.get<SwapRequest[]>(`${BASE}/outgoing`, true),
    refetchInterval: 15000,
  })
}

export function useSwapHistory(enabled = true) {
  return useQuery<SwapRequest[]>({
    queryKey: [...ALL, 'history'],
    enabled,
    queryFn: () => apiClient.get<SwapRequest[]>(`${BASE}/history`, true),
  })
}

/** Admins only: the open requests in one queue. */
export function useActiveSwaps(queueId: string, enabled: boolean) {
  return useQuery<SwapRequest[]>({
    queryKey: [...ALL, 'active', queueId],
    enabled,
    queryFn: () => apiClient.get<SwapRequest[]>(`${BASE}/active?queueId=${encodeURIComponent(queueId)}`, true),
    refetchInterval: 10000,
  })
}

export function useCreateSwap() {
  const qc = useQueryClient()
  return useMutation<SwapRequest, Error, string>({
    mutationFn: (targetUserId) => apiClient.post<SwapRequest>(`${BASE}/request`, { targetUserId }, true),
    onSettled: () => qc.invalidateQueries({ queryKey: ALL }),
  })
}

/** Confirm and reject are for the person asked, cancel for the requester, override for admins. */
export function useSwapAction() {
  const qc = useQueryClient()
  return useMutation<SwapRequest, Error, { id: string; action: 'confirm' | 'reject' | 'cancel' | 'override' }>({
    mutationFn: ({ id, action }) => apiClient.post<SwapRequest>(`${BASE}/${id}/${action}`, {}, true),
    // Also after a failure: the request may have just expired or been cancelled.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ALL })
      void useQueueStore.getState().refresh()
    },
  })
}
