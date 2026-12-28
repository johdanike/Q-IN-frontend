import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/ui'
import { IconTrash } from '../../../components/icons'
import { useAuthStore } from '../../../stores/auth'
import { useUiStore } from '../../../stores/ui'
import { useDeleteTopic, useModerateTopic } from '../api'
import type { Topic } from '../types'

/** Pin, lock and delete for the open topic. Admins only. */
export function TopicModeration({ topic }: { topic: Topic }) {
  const role = useAuthStore((state) => state.user?.role)
  const notify = useUiStore((state) => state.notify)
  const navigate = useNavigate()
  const moderate = useModerateTopic()
  const deleteTopic = useDeleteTopic()
  if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') return null

  const onError = (error: Error) => notify(error.message, 'error')
  const remove = () => {
    if (!window.confirm(`Delete "${topic.title}" and all its messages? This cannot be undone.`)) return
    deleteTopic.mutate(topic.id, { onSuccess: () => navigate('/app/chat'), onError })
  }

  return (
    <div className="flex w-full shrink-0 items-center justify-end sm:w-auto">
      <Button
        size="sm"
        variant="ghost"
        disabled={moderate.isPending}
        onClick={() => moderate.mutate({ topicId: topic.id, action: 'pin', on: !topic.isPinned }, { onError })}
      >
        {topic.isPinned ? 'Unpin' : 'Pin'}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={moderate.isPending}
        onClick={() => moderate.mutate({ topicId: topic.id, action: 'lock', on: !topic.isLocked }, { onError })}
      >
        {topic.isLocked ? 'Unlock' : 'Lock'}
      </Button>
      <Button
        size="icon"
        variant="ghost"
        className="h-8 w-8 text-rose-500"
        aria-label={`Delete ${topic.title}`}
        disabled={deleteTopic.isPending}
        onClick={remove}
      >
        <IconTrash className="h-4 w-4" />
      </Button>
    </div>
  )
}
