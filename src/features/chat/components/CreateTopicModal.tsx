import { useState } from 'react'
import { z } from 'zod'
import { Button, Input, Modal, Select, Textarea } from '../../../components/ui'
import { useQueueStore } from '../../../stores/queue'
import { useCreateTopic } from '../api'
import type { TopicContextType } from '../types'

const topicSchema = z.object({
  title: z.string().trim().min(5, 'Title must be at least 5 characters').max(120, 'Title must be at most 120 characters'),
  description: z.string().trim().max(500, 'Description must be at most 500 characters'),
})

export function CreateTopicModal({
  onClose,
  onTopicCreated,
}: {
  onClose: () => void
  onTopicCreated: (topicId: string) => void
}) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [contextType, setContextType] = useState<TopicContextType>('GENERAL')
  const [queueId, setQueueId] = useState('')
  const queues = useQueueStore((state) => state.queues)
  const [error, setError] = useState<string | null>(null)
  const createTopic = useCreateTopic()

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (createTopic.isPending) return
    const result = topicSchema.safeParse({ title, description })
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? 'Check the title and description.')
      return
    }
    setError(null)
    createTopic.mutate(
      {
        title: result.data.title,
        description: result.data.description || undefined,
        contextType,
        contextId: contextType === 'QUEUE' && queueId ? queueId : undefined,
      },
      { onSuccess: (topic) => onTopicCreated(topic.id), onError: (err) => setError(err.message) },
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Start a topic"
      description="Everyone signed in to Q-In can read and reply."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={createTopic.isPending}>
            Create topic
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Input
          label="Title"
          name="topic-title"
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
        />
        <Textarea
          label="Description (optional)"
          name="topic-description"
          maxLength={500}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <Select
          label="About"
          name="topic-context"
          value={contextType}
          onChange={(event) => setContextType(event.target.value as TopicContextType)}
        >
          <option value="GENERAL">Anything</option>
          <option value="QUEUE">A queue</option>
          <option value="SPACE">The space</option>
        </Select>
        {contextType === 'QUEUE' && queues.length ? (
          <Select
            label="Which queue (optional)"
            name="topic-queue"
            value={queueId}
            onChange={(event) => setQueueId(event.target.value)}
          >
            <option value="">Queues in general</option>
            {queues.map((queue) => (
              <option key={queue.id} value={queue.id}>
                {queue.name}
              </option>
            ))}
          </Select>
        ) : null}
        {error ? <p className="text-[13px] font-medium text-rose-600 dark:text-rose-400">{error}</p> : null}
      </form>
    </Modal>
  )
}
