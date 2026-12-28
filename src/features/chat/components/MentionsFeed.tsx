import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Avatar, Badge } from '../../../components/ui'
import { IconArrowLeft } from '../../../components/icons'
import { cn, timeAgo } from '../../../lib/utils'
import { useMarkMentionsRead, useMentions, useUnreadMentions } from '../api'
import { LoadMore } from './LoadMore'

export function MentionsFeed() {
  const query = useMentions()
  const { data, isLoading, error } = query
  const mentions = [...new Map((data?.pages.flat() ?? []).map((mention) => [mention.id, mention])).values()]
  const unread = useUnreadMentions()
  const { mutate: markRead } = useMarkMentionsRead()

  // Wait a moment, so the "new" labels can be noticed first.
  useEffect(() => {
    if (!unread) return
    const timer = setTimeout(() => markRead(), 3000)
    return () => clearTimeout(timer)
  }, [unread, markRead])

  return (
    <>
      <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <Link to="/app/chat" className="text-slate-500 md:hidden" aria-label="Back to topics">
          <IconArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="flex-1 font-display text-[15px] font-semibold text-slate-900 dark:text-white">Mentions</h1>
        {unread ? <Badge tone="danger">{unread} new</Badge> : null}
      </header>
      <div className="flex-1 overflow-y-auto">
        {mentions.length === 0 ? (
          <p className="px-6 py-16 text-center text-[13px] text-slate-500 dark:text-slate-400">
            {isLoading ? 'Loading mentions…' : (error?.message ?? 'When someone writes @your-username, it shows up here.')}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {mentions.map((mention) => (
              <li key={mention.id}>
                <Link
                  to={`/app/chat/${mention.topicId}`}
                  className={cn(
                    'flex items-start gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60',
                    !mention.read && 'bg-brand-50/50 dark:bg-brand-500/10',
                  )}
                >
                  <Avatar name={mention.senderUsername} size="xs" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium text-slate-900 dark:text-white">
                      {mention.senderUsername} in {mention.topicTitle}
                    </span>
                    <span className="block truncate text-[12.5px] text-slate-500 dark:text-slate-400">
                      {mention.messageSnippet}
                    </span>
                    <span className="block text-[11px] text-slate-400">{timeAgo(mention.createdAt)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <LoadMore query={query} label="Load older mentions" />
      </div>
    </>
  )
}
