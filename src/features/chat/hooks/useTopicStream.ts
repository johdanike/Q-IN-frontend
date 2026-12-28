import { useQueryClient } from '@tanstack/react-query'
import { useChannel } from '../../../hooks/useRealtime'
import { applyMessage } from '../api'
import type { ChatWsEvent } from '../types'

/** Shows other people's new, edited and deleted messages in the open topic as they happen. */
export function useTopicStream(topicId: string): void {
  const client = useQueryClient()
  useChannel<ChatWsEvent>(topicId ? `/topic/chat/${topicId}` : null, (event) => applyMessage(client, event.message))
}
