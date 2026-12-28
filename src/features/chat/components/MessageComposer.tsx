import { useRef, useState } from 'react'
import { Button } from '../../../components/ui'
import { cn } from '../../../lib/utils'
import { useSendMessage } from '../api'
import { useMentionAutocomplete } from '../hooks/useMentionAutocomplete'
import type { Message } from '../types'

export function MessageComposer({
  topicId,
  isLocked,
  replyTo,
  onClearReply,
}: {
  topicId: string
  isLocked: boolean
  replyTo: Message | null
  onClearReply: () => void
}) {
  const [content, setContent] = useState('')
  const [error, setError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const sendMessage = useSendMessage()

  const mentions = useMentionAutocomplete({
    onSelect: (username) => {
      const cursor = textareaRef.current?.selectionStart ?? content.length
      // Replace the half-typed "@na" with the whole name.
      const before = content.slice(0, cursor).replace(/@[a-zA-Z0-9_.-]*$/, `@${username} `)
      setContent(before + content.slice(cursor))
      textareaRef.current?.focus()
    },
  })

  const send = () => {
    const text = content.trim()
    if (!text || sendMessage.isPending) return
    setError(null)
    sendMessage.mutate(
      { topicId, content: text, replyToMessageId: replyTo?.id },
      {
        onSuccess: () => {
          setContent('')
          onClearReply()
        },
        // The draft stays, so nothing typed is lost.
        onError: (err) => setError(err.message),
      },
    )
  }

  if (isLocked) {
    return (
      <p className="border-t border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] font-medium text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
        This topic is locked by an admin. No new messages can be sent.
      </p>
    )
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        send()
      }}
      className="relative border-t border-slate-200 p-3 dark:border-slate-800"
    >
      {replyTo ? (
        <div className="mb-2 flex items-center gap-2 rounded-lg border-l-2 border-brand-500 bg-slate-50 px-3 py-1.5 text-[12px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          <span className="min-w-0 flex-1 truncate">
            Replying to {replyTo.senderUsername}: {replyTo.content}
          </span>
          <button type="button" onClick={onClearReply} aria-label="Cancel reply" className="px-1 text-base">
            ×
          </button>
        </div>
      ) : null}
      {error ? <p className="mb-2 text-[12.5px] font-medium text-rose-600 dark:text-rose-400">{error}</p> : null}
      {mentions.results.length ? (
        <ul className="absolute bottom-full left-3 z-20 mb-1 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
          {mentions.results.map((username, index) => (
            <li key={username}>
              <button
                type="button"
                onClick={() => mentions.handleSelect(username)}
                className={cn(
                  'w-full px-3 py-2 text-left text-[13px] text-slate-700 dark:text-slate-200',
                  index === mentions.highlightedIndex && 'bg-brand-50 dark:bg-brand-500/15',
                )}
              >
                @{username}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex items-end gap-2">
        <textarea
          ref={textareaRef}
          rows={2}
          maxLength={2000}
          aria-label="Message"
          placeholder="Write a message. Use @ to mention someone."
          value={content}
          onChange={(event) => {
            setContent(event.target.value)
            mentions.handleTextChange(event.target.value, event.target.selectionStart)
          }}
          onKeyDown={(event) => {
            if (mentions.handleKeyDown(event)) return
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              send()
            }
          }}
          className="flex-1 resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13.5px] text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />
        <Button type="submit" loading={sendMessage.isPending} disabled={!content.trim()}>
          Send
        </Button>
      </div>
    </form>
  )
}
