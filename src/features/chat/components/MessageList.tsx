import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../../components/ui'
import { cn } from '../../../lib/utils'
import { useAuthStore } from '../../../stores/auth'
import { useUiStore } from '../../../stores/ui'
import { useDeleteMessage, useEditMessage, useMessages } from '../api'
import { useTopicStream } from '../hooks/useTopicStream'
import type { Message } from '../types'
import { LoadMore } from './LoadMore'

const MENTION_SPLIT_REGEX = /((?<![\w@])@[a-zA-Z0-9_.-]{2,32})/g

function MessageContent({ message, mine }: { message: Message; mine: boolean }) {
  if (message.deleted) return <p className="text-[13.5px] italic opacity-70">{message.content}</p>
  return (
    <p className="whitespace-pre-wrap break-words text-[13.5px]">
      {message.content.split(MENTION_SPLIT_REGEX).map((part, index) =>
        // Odd parts are the matches.
        index % 2 ? (
          <span
            key={index}
            className={cn('rounded px-1 font-medium', mine ? 'bg-white/20' : 'bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300')}
          >
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </p>
  )
}

function EditForm({ message, onDone }: { message: Message; onDone: () => void }) {
  const [content, setContent] = useState(message.content)
  const editMessage = useEditMessage()
  const save = () => {
    const text = content.trim()
    if (!text || editMessage.isPending) return
    if (text === message.content) return onDone()
    editMessage.mutate({ id: message.id, content: text }, { onSuccess: onDone })
  }
  return (
    <form
      className="w-full max-w-[85%]"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <textarea
        autoFocus
        rows={2}
        maxLength={2000}
        aria-label="Edit message"
        value={content}
        onChange={(event) => setContent(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onDone()
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            save()
          }
        }}
        className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13.5px] text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
      />
      {editMessage.error ? (
        <p className="text-[12.5px] font-medium text-rose-600 dark:text-rose-400">{editMessage.error.message}</p>
      ) : null}
      <div className="mt-1 flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="sm" loading={editMessage.isPending} disabled={!content.trim()}>
          Save
        </Button>
      </div>
    </form>
  )
}

export function MessageList({
  topicId,
  isLocked,
  onReply,
}: {
  topicId: string
  isLocked: boolean
  onReply: (message: Message) => void
}) {
  const user = useAuthStore((state) => state.user)
  const canModerate = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN'
  const notify = useUiStore((state) => state.notify)
  const query = useMessages(topicId)
  const { data, isLoading, error } = query
  const deleteMessage = useDeleteMessage()
  const [editingId, setEditingId] = useState<string | null>(null)
  useTopicStream(topicId)

  // Pages arrive newest first; show the oldest at the top. Offset paging can
  // repeat a message when new ones arrive, so keep one of each.
  const messages = useMemo(() => {
    const unique = new Map((data?.pages.flat() ?? []).map((message) => [message.id, message]))
    return [...unique.values()].reverse()
  }, [data])
  const byId = useMemo(() => new Map(messages.map((message) => [message.id, message])), [messages])

  // Follow new messages, but stay put while older ones load.
  const endRef = useRef<HTMLDivElement>(null)
  const newestId = messages.at(-1)?.id
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' })
  }, [newestId])

  const remove = (message: Message) => {
    if (!window.confirm('Delete this message? This cannot be undone.')) return
    deleteMessage.mutate(message.id, { onError: (err) => notify(err.message, 'error') })
  }

  const action = 'font-medium hover:underline'
  return (
    <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
      <LoadMore query={query} label="Load older messages" />
      {messages.length === 0 ? (
        <p className="py-16 text-center text-[13px] text-slate-500 dark:text-slate-400">
          {isLoading ? 'Loading messages…' : (error?.message ?? 'No messages yet. Say hello.')}
        </p>
      ) : null}
      {messages.map((message) => {
        const mine = message.senderId === user?.id
        const parent = message.replyToMessageId ? byId.get(message.replyToMessageId) : undefined
        const editing = editingId === message.id && !message.deleted && !isLocked
        return (
          <div key={message.id} className={cn('flex flex-col', mine ? 'items-end' : 'items-start')}>
            {editing ? (
              <EditForm message={message} onDone={() => setEditingId(null)} />
            ) : (
              <div
                className={cn(
                  'max-w-[85%] rounded-2xl px-3.5 py-2',
                  mine ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white',
                )}
              >
                {message.replyToMessageId && !message.deleted ? (
                  <p className="mb-1 truncate border-l-2 border-current pl-2 text-[12px] opacity-70">
                    {parent ? `${parent.senderUsername}: ${parent.content}` : 'Reply to an earlier message'}
                  </p>
                ) : null}
                <MessageContent message={message} mine={mine} />
              </div>
            )}
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                {mine ? 'You' : message.senderUsername} ·{' '}
                {new Date(message.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                {message.editedAt && !message.deleted ? ' · edited' : ''}
              </span>
              {message.deleted || editing ? null : (
                <>
                  {isLocked ? null : (
                    <button type="button" onClick={() => onReply(message)} className={action}>
                      Reply
                    </button>
                  )}
                  {mine && !isLocked ? (
                    <button type="button" onClick={() => setEditingId(message.id)} className={action}>
                      Edit
                    </button>
                  ) : null}
                  {mine || canModerate ? (
                    <button type="button" onClick={() => remove(message)} className={action}>
                      Delete
                    </button>
                  ) : null}
                </>
              )}
            </p>
          </div>
        )
      })}
      <div ref={endRef} />
    </div>
  )
}
