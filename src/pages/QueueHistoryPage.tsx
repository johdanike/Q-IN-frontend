import { useEffect, useState } from 'react'
import { PageHeader } from '../components/PageHeader'
import { Avatar, Badge, Button, Card, Input, Select } from '../components/ui'
import { IconEye, IconSearch } from '../components/icons'
import {
  EXPORT_COLUMNS,
  exportRow,
  fetchAllVisits,
  periodLabel,
  statusLabel,
  useQueueHistory,
  type HistoryFilter,
  type Outcome,
  type Visit,
} from '../features/queue-history/api'
import { VisitDetailsModal } from '../features/queue-history/VisitDetailsModal'
import { cellText, exportTable, type ExportFormat } from '../lib/exportTable'
import { OUTCOMES } from '../lib/outcomes'
import { formatDate, formatTime } from '../lib/utils'
import { useUiStore } from '../stores/ui'

const FORMATS: Array<{ id: ExportFormat; label: string }> = [
  { id: 'pdf', label: 'PDF' },
  { id: 'xlsx', label: 'Excel' },
  { id: 'docx', label: 'Word' },
  { id: 'png', label: 'Image' },
]

/** Today in Lagos, which is how the backend counts days. */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date())

export function QueueHistoryPage() {
  const notify = useUiStore((state) => state.notify)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<HistoryFilter>({ q: '', outcome: '', from: '', to: '' })
  const [page, setPage] = useState(0)
  const [viewing, setViewing] = useState<Visit | null>(null)
  const [exporting, setExporting] = useState<ExportFormat | null>(null)
  const { data, isError, error } = useQueueHistory(filter, page)

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilter((current) => (current.q === search.trim() ? current : { ...current, q: search.trim() }))
      setPage(0)
    }, 300)
    return () => clearTimeout(timer)
  }, [search])

  const setDays = (days: Partial<Pick<HistoryFilter, 'from' | 'to'>>) => {
    setFilter((current) => ({ ...current, ...days }))
    setPage(0)
  }

  const visits = data ? [...data.inQueue, ...data.finished] : []

  const download = async (format: ExportFormat) => {
    setExporting(format)
    try {
      const applied = { ...filter, q: search.trim() }
      const all = await fetchAllVisits(applied)
      if (!all.length) {
        notify('There is nothing to export.', 'error')
        return
      }
      const now = new Date()
      const about = [
        `${all.length} ${all.length === 1 ? 'visit' : 'visits'}`,
        applied.outcome ? OUTCOMES[applied.outcome].label : null,
        periodLabel(applied),
        applied.q ? `matching “${applied.q}”` : null,
        `exported ${cellText(now)}`,
      ]
      await exportTable(format, {
        title: 'Queue history',
        subtitle: about.filter(Boolean).join(' · '),
        fileName: `queue-history-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
        columns: EXPORT_COLUMNS,
        rows: all.map(exportRow),
      })
      notify('Export ready')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'The export failed. Try again.', 'error')
    } finally {
      setExporting(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Queue history"
        description="Everyone who has used any queue, including people waiting now."
        actions={
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Export">
            <span className="mr-1 text-[13px] text-slate-500 dark:text-slate-400">Export</span>
            {FORMATS.map(({ id, label }) => (
              <Button
                key={id}
                size="sm"
                variant="outline"
                disabled={exporting !== null}
                onClick={() => void download(id)}
              >
                {exporting === id ? 'Preparing…' : label}
              </Button>
            ))}
          </div>
        }
      />

      <Card>
        <div className="grid gap-3 p-5 sm:grid-cols-[1fr_13rem]">
          <Input
            name="history-search"
            type="search"
            aria-label="Search by person, queue or cohort"
            placeholder="Search by person, queue or cohort"
            icon={<IconSearch className="h-4 w-4" />}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            name="history-status"
            aria-label="Status"
            value={filter.outcome}
            onChange={(event) => {
              setFilter((current) => ({ ...current, outcome: event.target.value as Outcome | '' }))
              setPage(0)
            }}
          >
            <option value="">Everyone</option>
            {(Object.keys(OUTCOMES) as Outcome[]).map((outcome) => (
              <option key={outcome} value={outcome}>
                {OUTCOMES[outcome].label}
              </option>
            ))}
          </Select>
          <div className="flex flex-wrap items-end gap-3 sm:col-span-2">
            {(['from', 'to'] as const).map((edge) => (
              <div key={edge} className="min-w-36 flex-1 sm:max-w-48">
                <Input
                  type="date"
                  name={`history-${edge}`}
                  label={edge === 'from' ? 'From' : 'To'}
                  min={edge === 'to' ? filter.from : undefined}
                  max={edge === 'from' ? filter.to : undefined}
                  value={filter[edge]}
                  onChange={(event) => setDays({ [edge]: event.target.value })}
                />
              </div>
            ))}
            <Button variant="outline" className="h-11" onClick={() => setDays({ from: today(), to: today() })}>
              Today
            </Button>
            {filter.from || filter.to ? (
              <Button variant="ghost" className="h-11" onClick={() => setDays({ from: '', to: '' })}>
                Clear dates
              </Button>
            ) : null}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[660px] text-left">
            <thead>
              <tr className="border-y border-slate-100 bg-slate-50/80 text-[10.5px] uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <th className="px-5 py-2.5 font-semibold">Person</th>
                <th className="px-3 py-2.5 font-semibold">Queue</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3 py-2.5 font-semibold">Joined</th>
                <th className="px-3 py-2.5 font-semibold">Finished</th>
                <th className="sticky -right-px bg-slate-50 px-4 py-2.5 text-right font-semibold dark:bg-slate-800">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visits.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-[13px] text-slate-500 dark:text-slate-400">
                    {isError
                      ? error.message
                      : !data
                        ? 'Loading…'
                        : filter.q || filter.outcome || filter.from || filter.to
                          ? 'Nobody matches this search.'
                          : 'Nobody has used a queue yet.'}
                  </td>
                </tr>
              ) : (
                visits.map((visit) => (
                  <tr
                    key={`${visit.userId}-${visit.queueId}-${visit.endedAt ?? 'now'}`}
                    className="text-[13px] hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={visit.userName} size="sm" />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-white">{visit.userName}</p>
                          <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                            {visit.cohortName ?? 'No cohort'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-slate-700 dark:text-slate-300">{visit.queueName}</td>
                    <td className="px-3 py-3">
                      <Badge tone={visit.outcome ? OUTCOMES[visit.outcome].tone : 'neutral'} dot={!visit.outcome}>
                        {statusLabel(visit)}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-slate-500 dark:text-slate-400"><When iso={visit.joinedAt} /></td>
                    <td className="px-3 py-3 text-slate-500 dark:text-slate-400"><When iso={visit.endedAt} /></td>
                    <td className="sticky -right-px bg-white px-4 py-3 text-right dark:bg-slate-900">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        title="View details"
                        aria-label={`View details of ${visit.userName} in ${visit.queueName}`}
                        onClick={() => setViewing(visit)}
                      >
                        <IconEye className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {data ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-[12.5px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <p>
              {data.totalFinished} finished {data.totalFinished === 1 ? 'visit' : 'visits'}
              {data.inQueue.length ? `, ${data.inQueue.length} in a queue now` : ''}
            </p>
            {data.totalPages > 1 || page > 0 ? (
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
                  Previous
                </Button>
                <span>
                  Page {page + 1} of {Math.max(data.totalPages, 1)}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page + 1 >= data.totalPages}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </Card>

      {viewing ? <VisitDetailsModal visit={viewing} onClose={() => setViewing(null)} /> : null}
    </div>
  )
}

function When({ iso }: { iso: string | null }) {
  if (!iso) return '—'
  return (
    <span className="whitespace-nowrap">
      {formatDate(iso)}
      <span className="block text-[11.5px]">{formatTime(iso)}</span>
    </span>
  )
}
