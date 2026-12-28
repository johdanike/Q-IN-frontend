import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query'
import { useChannel } from '../../hooks/useRealtime'
import { apiClient, type PaginatedResponse } from '../../lib/api-client'
import type { ChatUserSearchResult, Mention, Message, Topic, TopicContextType } from './types'

const BASE = '/api/chat'

export const chatKeys = {
  topics: ['chat', 'topics'] as const,
  topic: (topicId: string) => ['chat', 'topics', 'one', topicId] as const,
  messages: (topicId: string) => ['chat', 'messages', topicId] as const,
  mentions: ['chat', 'mentions'] as const,
}

/** One page at a time; the next one loads on request. */
function usePages<T>(queryKey: readonly unknown[], path: string, size: number) {
  return useInfiniteQuery({
    queryKey,
    queryFn: async ({ pageParam }) => {
      const page = await apiClient.get<PaginatedResponse<T>>(
        `${path}${path.includes('?') ? '&' : '?'}page=${pageParam}&size=${size}`,
        true,
      )
      return page.content
    },
    initialPageParam: 0,
    getNextPageParam: (last: T[], all: T[][]) => (last.length < size ? undefined : all.length),
  })
}

export function useTopics(contextType: TopicContextType | null) {
  return usePages<Topic>(
    [...chatKeys.topics, 'list', contextType],
    `${BASE}/topics${contextType ? `?contextType=${contextType}` : ''}`,
    20,
  )
}

export function useTopic(topicId: string) {
  return useQuery<Topic>({
    queryKey: chatKeys.topic(topicId),
    queryFn: () => apiClient.get<Topic>(`${BASE}/topics/${topicId}`),
    enabled: !!topicId,
    refetchInterval: 30000,
  })
}

export function useCreateTopic() {
  const qc = useQueryClient()
  return useMutation<
    Topic,
    Error,
    { title: string; description?: string; contextType: TopicContextType; contextId?: string }
  >({
    mutationFn: (data) => apiClient.post<Topic>(`${BASE}/topics`, data, true),
    onSuccess: () => qc.invalidateQueries({ queryKey: chatKeys.topics }),
  })
}

/** Admins only. */
export function useModerateTopic() {
  const qc = useQueryClient()
  return useMutation<unknown, Error, { topicId: string; action: 'lock' | 'pin'; on: boolean }>({
    mutationFn: ({ topicId, action, on }) =>
      apiClient.patch(`${BASE}/topics/${topicId}/${action}`, { [action]: on }, true),
    onSuccess: () => qc.invalidateQueries({ queryKey: chatKeys.topics }),
  })
}

export function useDeleteTopic() {
  const qc = useQueryClient()
  return useMutation<unknown, Error, string>({
    mutationFn: (topicId) => apiClient.delete(`${BASE}/topics/${topicId}`, true),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: chatKeys.topics })
      void qc.invalidateQueries({ queryKey: chatKeys.mentions })
    },
  })
}

export function useMessages(topicId: string) {
  return usePages<Message>(chatKeys.messages(topicId), `${BASE}/topics/${topicId}/messages`, 50)
}

/** Put a new or changed message into a loaded topic, once, however it arrived. */
export function applyMessage(client: QueryClient, message: Message): void {
  client.setQueryData<InfiniteData<Message[], number>>(chatKeys.messages(message.topicId), (old) => {
    if (!old) return old
    if (old.pages.some((page) => page.some((item) => item.id === message.id))) {
      return { ...old, pages: old.pages.map((page) => page.map((item) => (item.id === message.id ? message : item))) }
    }
    // An edit to a message that is not loaded yet will be fetched with its page.
    if (message.editedAt || message.deleted) return old
    const [first = [], ...rest] = old.pages
    return { ...old, pages: [[message, ...first], ...rest] }
  })
  void client.invalidateQueries({ queryKey: chatKeys.topics })
  // Editing or deleting can add or remove a mention.
  if (message.editedAt || message.deleted) void client.invalidateQueries({ queryKey: chatKeys.mentions })
}

export function useSendMessage() {
  const qc = useQueryClient()
  return useMutation<Message, Error, { topicId: string; content: string; replyToMessageId?: string }>({
    mutationFn: ({ topicId, ...body }) => apiClient.post<Message>(`${BASE}/topics/${topicId}/messages`, body, true),
    onSuccess: (message) => applyMessage(qc, message),
  })
}

export function useEditMessage() {
  const qc = useQueryClient()
  return useMutation<Message, Error, { id: string; content: string }>({
    mutationFn: ({ id, content }) => apiClient.patch<Message>(`${BASE}/messages/${id}`, { content }, true),
    onSuccess: (message) => applyMessage(qc, message),
  })
}

export function useDeleteMessage() {
  const qc = useQueryClient()
  return useMutation<Message, Error, string>({
    mutationFn: (id) => apiClient.delete<Message>(`${BASE}/messages/${id}`, true),
    onSuccess: (message) => applyMessage(qc, message),
  })
}

export function useMentions() {
  return usePages<Mention>([...chatKeys.mentions, 'list'], `${BASE}/mentions/me`, 20)
}

/** Lives in the topic list, which is on every chat page, and keeps all mention data fresh. */
export function useUnreadMentions(): number {
  const qc = useQueryClient()
  // A mention also arrives as a notification.
  useChannel('/user/queue/notifications', () => {
    void qc.invalidateQueries({ queryKey: chatKeys.mentions })
  })
  const { data = 0 } = useQuery<number>({
    queryKey: [...chatKeys.mentions, 'unread'],
    queryFn: () => apiClient.get<number>(`${BASE}/mentions/me/unread-count`, true),
    refetchInterval: 30000,
  })
  return data
}

export function useMarkMentionsRead() {
  const qc = useQueryClient()
  return useMutation<void, Error, void>({
    mutationFn: () => apiClient.patch<void>(`${BASE}/mentions/read-all`),
    onSuccess: () => qc.invalidateQueries({ queryKey: chatKeys.mentions }),
  })
}

export function searchChatUsers(q: string): Promise<ChatUserSearchResult[]> {
  return apiClient.get<ChatUserSearchResult[]>(`${BASE}/users/search?q=${encodeURIComponent(q)}&limit=10`)
}
