export type TopicContextType = 'GENERAL' | 'QUEUE' | 'SPACE'

export interface Topic {
  id: string
  title: string
  description: string | null
  contextType: TopicContextType
  contextId: string | null
  isLocked: boolean
  isPinned: boolean
  createdById: string
  createdByUsername: string
  createdAt: string
  lastActivityAt: string
  messageCount: number
}

export interface Message {
  id: string
  topicId: string
  senderId: string
  senderUsername: string
  content: string
  replyToMessageId: string | null
  createdAt: string
  editedAt: string | null
  deleted: boolean
}

export interface Mention {
  id: string
  messageId: string
  topicId: string
  topicTitle: string
  senderUsername: string
  messageSnippet: string
  createdAt: string
  read: boolean
}

export interface ChatUserSearchResult {
  id: string
  username: string
  name?: string
}

export interface ChatWsEvent {
  type: 'CREATED' | 'EDITED' | 'DELETED'
  message: Message
  topicId: string
}
