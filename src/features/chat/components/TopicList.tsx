import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import { Button } from '../../../components/ui'
import { IconLock, IconPlus } from '../../../components/icons'
import { cn } from '../../../lib/utils'
import { useTopics, useUnreadMentions } from '../api'
import type { TopicContextType } from '../types'
import { LoadMore } from './LoadMore'

const FILTERS: { value: TopicContextType | null; label: string }[] = [
  { value: null, label: 'All' },
  { value: 'GENERAL', label: 'General' },
  { value: 'QUEUE', label: 'Queues' },
  { value: 'SPACE', label: 'Space' },
]

const rowStyle = ({ isActive }: { isActive: boolean }) =>
  cn(
    'block min-w-0 flex-1 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60',
    isActive && 'bg-brand-50 dark:bg-brand-500/15',
  )

export function TopicList({ onCreate }: { onCreate: () => void }) {
  const [filter, setFilter] = useState<TopicContextType | null>(null)
  const query = useTopics(filter)
  const { data, isLoading, error } = query
  const topics = [...new Map((data?.pages.flat() ?? []).map((topic) => [topic.id, topic])).values()]
  const unread = useUnreadMentions()

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <h2 className="font-display text-[15px] font-semibold text-slate-900 dark:text-white">Topics</h2>
        <Button size="sm" leftIcon={<IconPlus className="h-3.5 w-3.5" />} onClick={onCreate}>
          New topic
        </Button>
      </div>
      <nav className="flex-1 overflow-y-auto" aria-label="Chat topics">
        <NavLink to="/app/chat/mentions" className={rowStyle}>
          <span className="flex items-center justify-between text-[13px] font-medium text-slate-700 dark:text-slate-300">
            Mentions
            {unread ? (
              <span className="rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">{unread}</span>
            ) : null}
          </span>
        </NavLink>
        <div className="flex gap-1 border-t border-slate-100 px-3 py-2 dark:border-slate-800" role="group" aria-label="Filter topics">
          {FILTERS.map(({ value, label }) => (
            <button
              key={label}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={cn(
                'rounded-lg px-2 py-1 text-[12px] font-medium text-slate-500 dark:text-slate-400',
                filter === value && 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {topics.length === 0 ? (
          <p className="px-4 py-8 text-center text-[13px] text-slate-500 dark:text-slate-400">
            {isLoading ? 'Loading topics…' : (error?.message ?? (filter ? 'No topics of this kind yet.' : 'No topics yet. Start the first one.'))}
          </p>
        ) : (
          <ul className="border-t border-slate-100 dark:border-slate-800">
            {topics.map((topic) => (
              <li key={topic.id} className="flex items-center border-b border-slate-100 dark:border-slate-800">
                <NavLink to={`/app/chat/${topic.id}`} className={rowStyle}>
                  <span className="flex items-center gap-1.5 text-[13px] font-medium text-slate-900 dark:text-white">
                    <span className="truncate">{topic.title}</span>
                    {topic.isPinned ? (
                      <span className="shrink-0 rounded bg-brand-100 px-1 text-[10px] font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                        Pinned
                      </span>
                    ) : null}
                    {topic.isLocked ? <IconLock className="h-3 w-3 shrink-0 text-slate-400" /> : null}
                  </span>
                  <span className="block truncate text-[12px] text-slate-500 dark:text-slate-400">
                    {topic.messageCount} {topic.messageCount === 1 ? 'message' : 'messages'}
                    {topic.description ? ` · ${topic.description}` : ''}
                  </span>
                </NavLink>
              </li>
            ))}
          </ul>
        )}
        <LoadMore query={query} label="Load more topics" />
      </nav>
    </div>
  )
}
