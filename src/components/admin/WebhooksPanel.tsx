import { useCallback, useEffect, useState } from 'react'
import { Badge, Button, Card, CardHeader, EmptyState, Input, Modal, Toggle } from '../ui'
import { IconActivity, IconPlus, IconTrash, IconWebhook } from '../icons'
import { webhooksApi, type WebhookEndpoint } from '../../api'
import { cn, formatDate, timeAgo } from '../../lib/utils'
import { useUiStore } from '../../stores/ui'

const EVENTS = [
  'queue.created',
  'queue.closed',
  'queue.reopened',
  'queue.hours_updated',
  'queue.user_joined',
  'queue.user_called',
  'queue.user_served',
  'queue.user_skipped',
  'queue.user_left',
  'queue.service_expired',
  'user.registered',
]

const emptyForm = () => ({ name: '', url: '', secretKey: '', events: ['queue.user_joined'] })
const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.')

/** Create, test, pause and delete webhook endpoints (super admins only). */
export function WebhooksPanel() {
  const notify = useUiStore((state) => state.notify)
  const [webhooks, setWebhooks] = useState<WebhookEndpoint[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<WebhookEndpoint | null>(null)

  const load = useCallback(async () => {
    try {
      setWebhooks(await webhooksApi.getAll())
      setLoadError(null)
    } catch (error) {
      setLoadError(messageOf(error))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const run = async (id: string, action: () => Promise<void>) => {
    setBusyId(id)
    try {
      await action()
    } catch (error) {
      notify(messageOf(error), 'error')
    } finally {
      await load()
      setBusyId(null)
    }
  }

  const sendTest = (webhook: WebhookEndpoint) =>
    run(webhook.id, async () => {
      const delivery = await webhooksApi.test(webhook.id)
      if (delivery.success) notify('Test event delivered')
      else notify(`Test failed: ${delivery.errorMessage ?? `the endpoint answered ${delivery.responseStatus}`}`, 'error')
    })

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving) return
    if (!form.name.trim()) return setFormError('Give the webhook a name.')
    if (!/^https?:\/\/.+/.test(form.url.trim())) return setFormError('Enter a full URL, starting with https://')
    if (!form.secretKey) return setFormError('Enter a signing secret.')
    if (!form.events.length) return setFormError('Pick at least one event.')
    setFormError(null)
    setSaving(true)
    try {
      await webhooksApi.create({ ...form, name: form.name.trim(), url: form.url.trim() })
      notify('Webhook added')
      setOpen(false)
      setForm(emptyForm())
      await load()
    } catch (error) {
      setFormError(messageOf(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <Card className="pb-5">
        <CardHeader
          title="Webhooks"
          description="Send queue events to your own systems."
          action={
            <Button size="sm" leftIcon={<IconPlus className="h-3.5 w-3.5" />} onClick={() => setOpen(true)}>
              Add webhook
            </Button>
          }
        />
      </Card>

      {webhooks.length === 0 ? (
        <Card>
          <EmptyState
            icon={<IconWebhook className="h-5 w-5" />}
            title={loading ? 'Loading webhooks…' : loadError ? 'Could not load webhooks' : 'No webhooks yet'}
            description={loadError ?? (loading ? undefined : 'Add an endpoint to start receiving queue events.')}
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {webhooks.map((webhook) => (
            <Card key={webhook.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[13.5px] font-semibold text-slate-900 dark:text-white">{webhook.name}</p>
                  <p className="truncate font-mono text-[12px] text-slate-600 dark:text-slate-300">{webhook.url}</p>
                  <p className="mt-1 text-[11.5px] text-slate-500 dark:text-slate-400">
                    Added {formatDate(webhook.createdAt)}
                  </p>
                </div>
                <Toggle
                  checked={webhook.active}
                  disabled={busyId === webhook.id}
                  label={`${webhook.active ? 'Pause' : 'Resume'} ${webhook.name}`}
                  onChange={(active) =>
                    void run(webhook.id, async () => {
                      await webhooksApi.update(webhook.id, { active })
                    })
                  }
                />
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {webhook.events.map((name) => (
                  <span
                    key={name}
                    className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {name}
                  </span>
                ))}
              </div>

              <p className="mt-4 text-[12.5px] text-slate-600 dark:text-slate-300">
                {webhook.lastTriggeredAt
                  ? `Last sent ${timeAgo(webhook.lastTriggeredAt)}: ${webhook.lastStatus ? `answered ${webhook.lastStatus}` : 'no answer'}`
                  : 'Nothing sent yet'}
              </p>

              <div className="mt-4 flex items-center justify-between">
                <Badge tone={webhook.active ? 'success' : 'neutral'} dot>
                  {webhook.active ? 'Active' : 'Paused'}
                </Badge>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busyId === webhook.id}
                    leftIcon={<IconActivity className="h-3.5 w-3.5" />}
                    onClick={() => void sendTest(webhook)}
                  >
                    Send test
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                    aria-label={`Delete ${webhook.name}`}
                    onClick={() => setDeleting(webhook)}
                  >
                    <IconTrash className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add a webhook"
        description="We send a signed JSON POST to this endpoint for each event you pick."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submit} loading={saving}>
              Add webhook
            </Button>
          </>
        }
      >
        <form onSubmit={submit} className="space-y-4">
          <Input
            label="Name"
            name="webhook-name"
            placeholder="Front desk display"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
          <Input
            label="Endpoint URL"
            name="webhook-endpoint"
            placeholder="https://example.com/hooks/qin"
            value={form.url}
            onChange={(event) => setForm({ ...form, url: event.target.value })}
          />
          <Input
            label="Signing secret"
            name="webhook-secret"
            type="password"
            autoComplete="off"
            hint="Your system uses this to check that a request came from Q-In."
            value={form.secretKey}
            onChange={(event) => setForm({ ...form, secretKey: event.target.value })}
          />
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-medium text-slate-700 dark:text-slate-300">Events</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {EVENTS.map((name) => {
                const checked = form.events.includes(name)
                return (
                  <label
                    key={name}
                    className={cn(
                      'flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 font-mono text-[11px]',
                      checked
                        ? 'border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-300'
                        : 'border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setForm({
                          ...form,
                          events: checked ? form.events.filter((item) => item !== name) : [...form.events, name],
                        })
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600"
                    />
                    {name}
                  </label>
                )
              })}
            </div>
          </fieldset>
          {formError ? <p className="text-[13px] font-medium text-rose-600 dark:text-rose-400">{formError}</p> : null}
        </form>
      </Modal>

      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete webhook"
        description={`${deleting?.name ?? 'This webhook'} will stop receiving events. This cannot be undone.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const target = deleting
                setDeleting(null)
                if (target) void run(target.id, () => webhooksApi.delete(target.id))
              }}
            >
              Delete webhook
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-slate-600 dark:text-slate-400">{deleting?.url}</p>
      </Modal>
    </div>
  )
}
