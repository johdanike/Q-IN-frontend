import { Link, useParams } from 'react-router-dom'
import { Button, Card, CardBody, CardHeader } from '../components/ui'
import { EntryCode } from '../components/EntryCode'
import { IconArrowLeft, IconExpand, IconQueue, IconRefreshCw, IconSparkles } from '../components/icons'
import { useEntryCode } from '../hooks/useEntryCode'
import { useQueueStore } from '../stores/queue'
import { useUiStore } from '../stores/ui'

export function QueueQrPage() {
  const { queueId = '' } = useParams<{ queueId: string }>()
  const notify = useUiStore((state) => state.notify)

  const queueName = useQueueStore((state) => state.queues.find((queue) => queue.id === queueId)?.name)

  const { code, qr, secondsLeft, loading, error, refresh } = useEntryCode(queueId)

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200/80 bg-white/85 px-5 py-4 backdrop-blur-md sm:px-8 dark:border-slate-800 dark:bg-slate-950/85">
        <Link
          to={`/app/queues/${queueId}`}
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <IconArrowLeft className="h-4 w-4" />
          Back to queue
        </Link>
        <div className="flex items-center gap-2 text-[12px] text-slate-500 dark:text-slate-400">
          <span>{queueName}</span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 pb-16">
        <Card className="rounded-3xl border border-slate-200 bg-white p-1 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <CardHeader
            title="Queue entry code"
            description="Show this QR code to users so they can join the line."
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => void refresh()}
                loading={loading}
                leftIcon={<IconRefreshCw className="h-4 w-4" />}
              >
                Refresh
              </Button>
            }
          />
          <CardBody className="space-y-6 pt-4">
            {error ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12px] font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {error}
              </div>
            ) : null}

            <div className="flex flex-col items-center gap-4">
              <div className="relative aspect-square w-full max-w-[280px]">
                {qr ? (
                  <img src={qr} alt="Queue entry QR code" className="rounded-xl" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50">
                    <IconQueue className="h-8 w-8 text-slate-400" />
                  </div>
                )}
              </div>

              {code ? (
                <div className="w-full text-center">
                  <div className="rounded-2xl border border-brand-200 bg-brand-50 px-3 py-4 dark:border-brand-700 dark:bg-brand-950">
                    <p className="mb-2.5 text-[13px] font-medium text-slate-600 dark:text-slate-300">Entry code</p>
                    <EntryCode code={code} className="text-[clamp(1.75rem,10.5vw,2.5rem)] text-brand-700 sm:text-5xl dark:text-white" />
                    <p className="mt-3 text-[13px] tabular-nums text-slate-600 dark:text-slate-300">New code in {secondsLeft}s</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() =>
                      navigator.clipboard
                        .writeText(code)
                        .then(() => notify('Entry code copied', 'success'))
                        .catch(() => notify('Could not copy code', 'error'))
                    }
                  >
                    Copy code
                  </Button>
                </div>
              ) : null}
            </div>

            <a
              href={`/display/${queueId}`}
              target="_blank"
              rel="noopener"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-medium text-white transition-colors hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
            >
              <IconExpand className="h-4 w-4" />
              Open on a full page
            </a>

            <div className="border-t border-slate-100 pt-4 text-center dark:border-slate-800">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Users scan this QR or enter the code at <span className="font-medium">{window.location.host}/join</span>
              </p>
            </div>
          </CardBody>
        </Card>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[12px] text-slate-500 dark:text-slate-400">
          <IconSparkles className="h-3.5 w-3.5 text-brand-600" />
          Admins and super admins only
        </p>
      </main>
    </div>
  )
}
