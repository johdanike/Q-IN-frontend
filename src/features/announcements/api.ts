import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useChannel } from '../../hooks/useRealtime'
import { apiClient } from '../../lib/api-client'

export type AnnouncementCategory = 'GENERAL' | 'IMPORTANT' | 'EVENT'

export interface Announcement {
  id: string
  title: string
  message: string
  category: AnnouncementCategory
  authorName: string
  createdAt: string
  updatedAt: string | null
  /** Pinned announcements come first. */
  pinned: boolean
}

export type AnnouncementInput = Pick<Announcement, 'title' | 'message' | 'category'>

const BASE = '/api/announcements'
const KEY = ['announcements']

/** The newest announcements first. Changes arrive live; the slow refresh covers a dropped connection. */
export function useAnnouncements() {
  const client = useQueryClient()
  useChannel('/topic/announcements', () => void client.invalidateQueries({ queryKey: KEY }))
  return useQuery({
    queryKey: KEY,
    queryFn: () => apiClient.get<Announcement[]>(BASE, true),
    refetchInterval: 60_000,
  })
}

/** Posts a new announcement, or saves changes to the one with this id. */
export function saveAnnouncement({ id, ...input }: AnnouncementInput & { id?: string }): Promise<Announcement> {
  return id ? apiClient.put<Announcement>(`${BASE}/${id}`, input) : apiClient.post<Announcement>(BASE, input)
}

export function useSaveAnnouncement() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: saveAnnouncement,
    onSuccess: () => client.invalidateQueries({ queryKey: KEY }),
  })
}

export function pinAnnouncement({ id, pinned }: Pick<Announcement, 'id' | 'pinned'>): Promise<Announcement> {
  const path = `${BASE}/${id}/pin`
  return pinned ? apiClient.put<Announcement>(path) : apiClient.delete<Announcement>(path)
}

export function usePinAnnouncement() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: pinAnnouncement,
    onSuccess: () => client.invalidateQueries({ queryKey: KEY }),
  })
}

export function useDeleteAnnouncement() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiClient.delete<void>(`${BASE}/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: KEY }),
  })
}
