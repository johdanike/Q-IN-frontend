import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Badge } from '../../../components/ui'
import { IconArrowLeft } from '../../../components/icons'
import { MessageComposer } from '../../../features/chat/components/MessageComposer'
import { MessageList } from '../../../features/chat/components/MessageList'
import { TopicModeration } from '../../../features/chat/components/TopicModeration'
import { useTopic } from '../../../features/chat/api'
import type { Message } from '../../../features/chat/types'

export default function TopicPage() {
  const { topicId = '' } = useParams()
  // The key gives each topic its own draft and scroll position.
  return <Topic key={topicId} topicId={topicId} />
}

function Topic({ topicId }: { topicId: string }) {
  const { data: topic, error } = useTopic(topicId)
  const [replyTo, setReplyTo] = useState<Message | null>(null)

  return (
    <>
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <Link to="/app/chat" className="text-slate-500 md:hidden" aria-label="Back to topics">
          <IconArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-[15px] font-semibold text-slate-900 dark:text-white">
            {topic?.title ?? (error ? 'Topic not available' : 'Loading…')}
          </h1>
          {topic?.description ? (
            <p className="truncate text-[12px] text-slate-500 dark:text-slate-400">{topic.description}</p>
          ) : null}
        </div>
        {topic?.contextType === 'QUEUE' && topic.contextId ? (
          <Link
            to={`/app/queues/${topic.contextId}`}
            className="shrink-0 text-[12.5px] font-medium text-brand-600 hover:underline dark:text-brand-400"
          >
            View queue
          </Link>
        ) : null}
        {topic?.isPinned ? <Badge tone="brand">Pinned</Badge> : null}
        {topic?.isLocked ? <Badge tone="warning">Locked</Badge> : null}
        {topic ? <TopicModeration topic={topic} /> : null}
      </header>
      {error ? (
        <p className="m-auto px-6 text-[13px] text-slate-500 dark:text-slate-400">{error.message}</p>
      ) : (
        <>
          <MessageList topicId={topicId} isLocked={topic?.isLocked ?? false} onReply={setReplyTo} />
          <MessageComposer
            topicId={topicId}
            isLocked={topic?.isLocked ?? false}
            replyTo={replyTo}
            onClearReply={() => setReplyTo(null)}
          />
        </>
      )}
    </>
  )
}
