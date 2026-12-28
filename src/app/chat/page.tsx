import { useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { TopicList } from '../../features/chat/components/TopicList'
import { CreateTopicModal } from '../../features/chat/components/CreateTopicModal'
import { Card } from '../../components/ui'
import { cn } from '../../lib/utils'

/** Topics on the left, the open topic or mentions on the right. Phones show one at a time. */
export default function ChatPage() {
  const navigate = useNavigate()
  const atRoot = useLocation().pathname.replace(/\/$/, '') === '/app/chat'
  const [createOpen, setCreateOpen] = useState(false)

  return (
    <Card className="flex h-[calc(100dvh-10rem)] min-h-[420px] overflow-hidden">
      <aside
        className={cn(
          'w-full shrink-0 border-slate-200 md:block md:w-72 md:border-r dark:border-slate-800',
          !atRoot && 'hidden',
        )}
      >
        <TopicList onCreate={() => setCreateOpen(true)} />
      </aside>
      <section className={cn('min-w-0 flex-1 flex-col md:flex', atRoot ? 'hidden' : 'flex')}>
        {atRoot ? (
          <p className="m-auto px-6 text-center text-[13px] text-slate-500 dark:text-slate-400">
            Pick a topic to read and reply, or start a new one.
          </p>
        ) : (
          <Outlet />
        )}
      </section>
      {createOpen ? (
        <CreateTopicModal
          onClose={() => setCreateOpen(false)}
          onTopicCreated={(topicId) => {
            setCreateOpen(false)
            navigate(`/app/chat/${topicId}`)
          }}
        />
      ) : null}
    </Card>
  )
}
