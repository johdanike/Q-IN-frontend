/** Opening hours arrive as "HH:mm" or "HH:mm:ss" in Lagos time; the site shows and sends "HH:mm". */
export function toTimeInput(value?: string | null): string {
  return /^\d{2}:\d{2}/.test(value ?? '') ? value!.slice(0, 5) : ''
}

/** "08:30" becomes "8:30 AM". */
export function formatClock(value: string): string {
  const [hours, minutes] = value.split(':')
  const hour = Number(hours)
  return `${hour % 12 || 12}:${minutes} ${hour < 12 ? 'AM' : 'PM'}`
}

/** A short description of the daily hours, or null when none are set. */
export function hoursLabel(queue: { opensAt?: string; closesAt?: string }): string | null {
  const { opensAt, closesAt } = queue
  if (opensAt && closesAt) return `${formatClock(opensAt)} to ${formatClock(closesAt)}`
  if (opensAt) return `Opens at ${formatClock(opensAt)}`
  if (closesAt) return `Closes at ${formatClock(closesAt)}`
  return null
}

/** What is wrong with the chosen hours, or null when they are fine. */
export function hoursError(opensAt: string, closesAt: string): string | null {
  return opensAt && closesAt && closesAt <= opensAt ? 'The closing time must be later than the opening time.' : null
}
