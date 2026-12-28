import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import {
  IconArrowLeft,
  IconArrowRight,
  IconAlert,
  IconCalendar,
  IconEdit,
  IconList,
  IconMegaphone,
  IconPin,
  IconPlus,
  IconTrash,
  type IconProps,
} from '../../components/icons'
import { Button, Input, Modal, Select, Textarea } from '../../components/ui'
import { cn, formatDate, timeAgo } from '../../lib/utils'
import { useAuthStore } from '../../stores/auth'
import { useUiStore } from '../../stores/ui'
import {
  useAnnouncements,
  useDeleteAnnouncement,
  usePinAnnouncement,
  useSaveAnnouncement,
  type Announcement,
  type AnnouncementCategory,
} from './api'
import { continueAfterNewLine, messageBlocks, tidyMessage, toggleBullets, type Edit } from './bullets'

const CATEGORIES: Record<AnnouncementCategory, { label: string; icon: (props: IconProps) => ReactNode; card: string }> = {
  GENERAL: { label: 'Announcement', icon: IconMegaphone, card: 'announcement-general' },
  IMPORTANT: { label: 'Important', icon: IconAlert, card: 'announcement-important' },
  EVENT: { label: 'Event', icon: IconCalendar, card: 'announcement-event' },
}

const MAX_MESSAGE = 2000

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.')

/** What admins have posted, as cards to swipe or step through. Hidden for members while there is nothing to show. */
export function Announcements() {
  const role = useAuthStore((state) => state.user?.role)
  const canManage = role === 'ADMIN' || role === 'SUPER_ADMIN'
  const { data: items = [], isSuccess } = useAnnouncements()
  const pin = usePinAnnouncement()
  const notify = useUiStore((state) => state.notify)
  const [form, setForm] = useState<{ item: Announcement | null } | null>(null)
  const [reading, setReading] = useState<Announcement | null>(null)
  const [deleting, setDeleting] = useState<Announcement | null>(null)

  const togglePin = async ({ id, pinned }: Announcement) => {
    if (pin.isPending) return
    try {
      await pin.mutateAsync({ id, pinned: !pinned })
      notify(pinned ? 'Announcement unpinned' : 'Announcement pinned to the front')
    } catch (error) {
      notify(messageOf(error), 'error')
    }
  }

  if (!isSuccess || (!items.length && !canManage)) return null

  return (
    <section aria-label="Announcements">
      {items.length ? (
        <Carousel
          items={items}
          onRead={setReading}
          actions={
            canManage ? (
              <Button size="sm" variant="outline" leftIcon={<IconPlus className="h-4 w-4" />} onClick={() => setForm({ item: null })}>
                New
              </Button>
            ) : null
          }
          onPin={canManage ? (item) => void togglePin(item) : undefined}
          onEdit={canManage ? (item) => setForm({ item }) : undefined}
          onDelete={canManage ? setDeleting : undefined}
        />
      ) : (
        <button
          type="button"
          onClick={() => setForm({ item: null })}
          className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-slate-300 p-4 text-left transition-colors hover:border-brand-400 hover:bg-brand-50/50 dark:border-slate-700 dark:hover:border-brand-500/50 dark:hover:bg-brand-500/10"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
            <IconMegaphone className="h-5 w-5" />
          </span>
          <span>
            <span className="block text-[13.5px] font-semibold text-slate-900 dark:text-white">Post an announcement</span>
            <span className="mt-0.5 block text-[12.5px] text-slate-500 dark:text-slate-400">
              Everyone sees it on their overview page.
            </span>
          </span>
        </button>
      )}

      {form ? <AnnouncementForm item={form.item} onClose={() => setForm(null)} /> : null}
      {deleting ? <DeleteDialog item={deleting} onClose={() => setDeleting(null)} /> : null}
      <Modal
        open={reading !== null}
        onClose={() => setReading(null)}
        title={reading?.title ?? ''}
        description={reading ? `${reading.authorName} · ${formatDate(reading.createdAt)}` : undefined}
      >
        <div className="break-words text-[14px] leading-relaxed text-slate-700 dark:text-slate-300">
          <MessageText text={reading?.message ?? ''} />
        </div>
      </Modal>
    </section>
  )
}

/** An announcement's text, with its bullet points shown as lists. */
function MessageText({ text }: { text: string }) {
  return messageBlocks(text).map((block, index) =>
    block.type === 'list' ? (
      <ul key={index} className="my-1 list-disc pl-5 first:mt-0 last:mb-0">
        {block.items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    ) : (
      <p key={index} className="whitespace-pre-line">
        {block.text}
      </p>
    ),
  )
}

function Carousel({
  items,
  actions,
  onRead,
  onPin,
  onEdit,
  onDelete,
}: {
  items: Announcement[]
  actions: ReactNode
  onRead: (item: Announcement) => void
  onPin?: (item: Announcement) => void
  onEdit?: (item: Announcement) => void
  onDelete?: (item: Announcement) => void
}) {
  const track = useRef<HTMLUListElement>(null)
  const [view, setView] = useState({ index: 0, atStart: true, atEnd: true })

  /** Which card is at the left edge, and whether there is more on either side. */
  const measure = useCallback(() => {
    const list = track.current
    if (!list) return
    const atStart = list.scrollLeft <= 2
    const atEnd = list.scrollLeft + list.clientWidth >= list.scrollWidth - 2
    const cards = [...list.children] as HTMLElement[]
    let index = 0
    cards.forEach((card, i) => {
      if (card.offsetLeft - cards[0].offsetLeft <= list.scrollLeft + card.offsetWidth / 2) index = i
    })
    if (atEnd && !atStart) index = cards.length - 1
    setView((old) => (old.index === index && old.atStart === atStart && old.atEnd === atEnd ? old : { index, atStart, atEnd }))
  }, [])

  useEffect(() => {
    measure()
    const observer = new ResizeObserver(measure)
    if (track.current) observer.observe(track.current)
    return () => observer.disconnect()
  }, [measure, items])

  // When another announcement moves to the front, bring it into view.
  const newest = items[0].id
  useEffect(() => {
    track.current?.scrollTo({ left: 0 })
  }, [newest])

  const goTo = (index: number) => {
    const list = track.current
    const card = list?.children[index] as HTMLElement | undefined
    if (!list || !card) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    list.scrollTo({ left: card.offsetLeft - (list.children[0] as HTMLElement).offsetLeft, behavior: calm ? 'auto' : 'smooth' })
  }

  const scrollable = !(view.atStart && view.atEnd)

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-display text-[15px] font-semibold text-slate-900 dark:text-white">
          Announcements
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {items.length}
          </span>
        </h2>
        <div className="flex items-center gap-2">
          {actions}
          {scrollable ? (
            <>
              <ArrowButton label="Previous announcement" disabled={view.atStart} onClick={() => goTo(view.index - 1)}>
                <IconArrowLeft className="h-4 w-4" />
              </ArrowButton>
              <ArrowButton label="Next announcement" disabled={view.atEnd} onClick={() => goTo(view.index + 1)}>
                <IconArrowRight className="h-4 w-4" />
              </ArrowButton>
            </>
          ) : null}
        </div>
      </div>

      <ul
        ref={track}
        onScroll={measure}
        tabIndex={scrollable ? 0 : undefined}
        aria-label="Announcements, pinned first, then newest"
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain rounded-2xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item) => (
          <li
            key={item.id}
            className={cn('flex shrink-0 snap-start', items.length === 1 ? 'w-full' : 'w-[88%] sm:w-[70%] lg:w-[calc(50%-0.5rem)]')}
          >
            <AnnouncementCard item={item} onRead={onRead} onPin={onPin} onEdit={onEdit} onDelete={onDelete} />
          </li>
        ))}
      </ul>

      {scrollable ? (
        <div className="mt-3 flex justify-center gap-1.5">
          {items.map((item, index) => (
            <button
              key={item.id}
              type="button"
              onClick={() => goTo(index)}
              aria-label={`Show announcement ${index + 1} of ${items.length}`}
              aria-current={index === view.index}
              className="group py-1.5"
            >
              <span
                className={cn(
                  'block h-1.5 rounded-full transition-all',
                  index === view.index
                    ? 'w-6 bg-brand-600 dark:bg-brand-400'
                    : 'w-1.5 bg-slate-300 group-hover:bg-slate-400 dark:bg-slate-700 dark:group-hover:bg-slate-500',
                )}
              />
            </button>
          ))}
        </div>
      ) : null}
    </>
  )
}

function ArrowButton({ label, children, ...props }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="flex h-8 w-8 items-center justify-center rounded-full border max-[359px]:hidden border-slate-200 bg-white text-slate-600 transition-colors enabled:hover:border-slate-300 enabled:hover:text-slate-900 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:enabled:hover:text-white"
      {...props}
    >
      {children}
    </button>
  )
}

function AnnouncementCard({
  item,
  onRead,
  onPin,
  onEdit,
  onDelete,
}: {
  item: Announcement
  onRead: (item: Announcement) => void
  onPin?: (item: Announcement) => void
  onEdit?: (item: Announcement) => void
  onDelete?: (item: Announcement) => void
}) {
  const { label, icon: Icon, card } = CATEGORIES[item.category] ?? CATEGORIES.GENERAL
  const message = useRef<HTMLDivElement>(null)
  const [cut, setCut] = useState(false)

  // Only offer the full text when some of it is hidden.
  useEffect(() => {
    const element = message.current
    if (!element) return
    const check = () => setCut(element.scrollHeight > element.clientHeight + 1)
    check()
    const observer = new ResizeObserver(check)
    observer.observe(element)
    return () => observer.disconnect()
  }, [item.message])

  return (
    <article className={cn('announcement-card relative flex w-full flex-col rounded-2xl p-5', card)}>
      <div className="absolute -right-12 -top-16 h-44 w-44 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
      <Icon className="absolute -bottom-6 -right-4 h-32 w-32 text-white/[0.07]" aria-hidden="true" />

      <div className="relative flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ring-white/20">
          <Icon className="h-3.5 w-3.5" />
          {label}
          {item.pinned ? (
            <>
              <span aria-hidden="true">·</span>
              <IconPin className="h-3.5 w-3.5 fill-current" />
              <span className="sr-only sm:not-sr-only">Pinned</span>
            </>
          ) : null}
        </span>
        {onPin && onEdit && onDelete ? (
          <div className="-mx-1.5 flex">
            <CardAction label={`${item.pinned ? 'Unpin' : 'Pin'} ${item.title}`} onClick={() => onPin(item)}>
              <IconPin className={cn('h-4 w-4', item.pinned && 'fill-current')} />
            </CardAction>
            <CardAction label={`Edit ${item.title}`} onClick={() => onEdit(item)}>
              <IconEdit className="h-4 w-4" />
            </CardAction>
            <CardAction label={`Delete ${item.title}`} onClick={() => onDelete(item)}>
              <IconTrash className="h-4 w-4" />
            </CardAction>
          </div>
        ) : null}
      </div>

      <h3 className="relative mt-3.5 break-words font-display text-lg font-semibold leading-snug">{item.title}</h3>
      <div ref={message} className="relative mt-1.5 line-clamp-3 break-words text-[13.5px] leading-relaxed text-white/90">
        <MessageText text={item.message} />
      </div>

      <div className="relative mt-auto flex items-center justify-between gap-3 pt-4 text-[12px] text-white/90">
        <span className="min-w-0 truncate">
          {item.authorName} · {timeAgo(item.createdAt)}
        </span>
        {cut ? (
          <button
            type="button"
            onClick={() => onRead(item)}
            className="shrink-0 rounded-md font-semibold text-white underline-offset-4 hover:underline focus-visible:outline-white"
          >
            Read more
          </button>
        ) : null}
      </div>
    </article>
  )
}

function CardAction({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 text-white/90 sm:px-2 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-white"
    >
      {children}
    </button>
  )
}

function AnnouncementForm({ item, onClose }: { item: Announcement | null; onClose: () => void }) {
  const save = useSaveAnnouncement()
  const notify = useUiStore((state) => state.notify)
  const [title, setTitle] = useState(item?.title ?? '')
  const [message, setMessage] = useState(item?.message ?? '')
  const [category, setCategory] = useState<AnnouncementCategory>(item?.category ?? 'GENERAL')
  const [error, setError] = useState<string | null>(null)
  const messageBox = useRef<HTMLTextAreaElement>(null)
  const selection = useRef<Pick<Edit, 'start' | 'end'> | null>(null)
  // Until someone clicks into the message, the cursor says nothing about where they want bullet points.
  const visited = useRef(false)
  const lastToggle = useRef<{ before: Edit; after: Edit } | null>(null)

  // Changing the text moves the cursor to the end, so put it back where it belongs.
  useLayoutEffect(() => {
    if (!selection.current) return
    messageBox.current?.setSelectionRange(selection.current.start, selection.current.end)
    selection.current = null
  }, [message])

  const currentEdit = (box: HTMLTextAreaElement): Edit => ({ text: box.value, start: box.selectionStart, end: box.selectionEnd })

  const apply = (edit: Edit) => {
    if (edit.text !== message) selection.current = { start: edit.start, end: edit.end }
    setMessage(edit.text)
  }

  const addBullets = () => {
    const box = messageBox.current
    if (!box) return
    const before = currentEdit(box)
    const last = lastToggle.current
    // Pressing the button again straight away takes back what it did.
    const undo = last && last.after.text === before.text && last.after.start === before.start && last.after.end === before.end
    const after = undo ? last.before : toggleBullets(before, !visited.current)
    box.focus()
    if (after.text.length > MAX_MESSAGE) return setError('The message is too long to add bullet points.')
    setError(null)
    lastToggle.current = undo ? null : { before, after }
    apply(after)
  }

  const onMessageChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const edit = currentEdit(event.target)
    const typed = /^insert(?!From)/.test((event.nativeEvent as InputEvent).inputType ?? '')
    const next = typed ? continueAfterNewLine(message, edit) : null
    if (next && next.text.length <= MAX_MESSAGE) apply(next)
    else setMessage(edit.text)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (save.isPending) return
    const text = tidyMessage(message)
    if (!title.trim() || !text) return setError('Add a title and a message.')
    setError(null)
    try {
      await save.mutateAsync({ id: item?.id, title: title.trim(), message: text, category })
      notify(item ? 'Announcement updated' : 'Announcement posted')
      onClose()
    } catch (err) {
      setError(messageOf(err))
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={item ? 'Edit announcement' : 'New announcement'}
      description="Everyone sees it on their overview page."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="announcement-form" loading={save.isPending}>
            {item ? 'Save changes' : 'Post'}
          </Button>
        </>
      }
    >
      <form id="announcement-form" onSubmit={submit} className="space-y-4">
        <Select
          label="Type"
          name="announcement-category"
          value={category}
          onChange={(event) => setCategory(event.target.value as AnnouncementCategory)}
        >
          <option value="GENERAL">General</option>
          <option value="IMPORTANT">Important</option>
          <option value="EVENT">Event</option>
        </Select>
        <Input
          label="Title"
          name="announcement-title"
          maxLength={100}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <div className="relative">
          <Textarea
            ref={messageBox}
            label="Message"
            name="announcement-message"
            maxLength={MAX_MESSAGE}
            rows={7}
            value={message}
            onChange={onMessageChange}
            onFocus={() => (visited.current = true)}
          />
          <button
            type="button"
            onClick={addBullets}
            className="absolute -top-1.5 right-0 inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-[12.5px] font-semibold text-brand-600 transition-colors hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/15"
          >
            <IconList className="h-4 w-4" />
            Bullet points
          </button>
        </div>
        {error ? <p className="text-[13px] font-medium text-rose-600 dark:text-rose-400">{error}</p> : null}
      </form>
    </Modal>
  )
}

function DeleteDialog({ item, onClose }: { item: Announcement; onClose: () => void }) {
  const remove = useDeleteAnnouncement()
  const notify = useUiStore((state) => state.notify)
  const confirm = async () => {
    try {
      await remove.mutateAsync(item.id)
      notify('Announcement deleted')
    } catch (error) {
      notify(messageOf(error), 'error')
    }
    onClose()
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Delete announcement"
      description="It disappears from everyone's overview page. This cannot be undone."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={remove.isPending} onClick={() => void confirm()}>
            Delete
          </Button>
        </>
      }
    >
      <p className="break-words text-[14px] font-medium text-slate-800 dark:text-slate-200">{item.title}</p>
    </Modal>
  )
}
