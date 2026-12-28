export type SwapStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED'

export interface SwapRequest {
  swapRequestId: string
  queueId: string
  requesterId: string
  requesterName: string
  targetUserId: string
  targetUserName: string
  /** Places held now for an open request, or just before the swap for an accepted one. */
  requesterSlot: number
  targetSlot: number
  /** Set once accepted. */
  requesterNewSlot: number | null
  targetNewSlot: number | null
  status: SwapStatus
  createdAt: string
  expiresAt: string
  respondedAt: string | null
}
