import type { QueueRecord } from './api'

/** How each way of finishing a queue visit is shown. */
export const OUTCOMES: Record<
  QueueRecord['outcome'],
  { label: string; tone: 'success' | 'warning' | 'neutral' | 'danger' }
> = {
  SERVED: { label: 'Served', tone: 'success' },
  SKIPPED: { label: 'Skipped', tone: 'warning' },
  LEFT: { label: 'Left', tone: 'neutral' },
  EXPIRED: { label: 'Time ran out', tone: 'danger' },
}
