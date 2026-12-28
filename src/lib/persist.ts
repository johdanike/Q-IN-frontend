let flushTimer: ReturnType<typeof setTimeout> | null = null
const pendingWrites = new Map<string, () => void>()

export function debouncedSaveJSON(key: string, value: unknown, delayMs = 150): void {
  pendingWrites.set(key, () => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      /* storage unavailable — ignore */
    }
  })

  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = setTimeout(() => {
    pendingWrites.forEach((write) => write())
    pendingWrites.clear()
    flushTimer = null
  }, delayMs)
}

export function flushPendingWrites(): void {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  pendingWrites.forEach((write) => write())
  pendingWrites.clear()
}

export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

/** Keeps the saved records that are usable: old or damaged ones would crash the pages that show them. */
export function loadRecords<T>(value: unknown, textFields: Array<keyof T & string>): T[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (item) => item !== null && typeof item === 'object' && textFields.every((field) => typeof item[field] === 'string'),
  ) as T[]
}

/** Forgets what pages saved in this browser. It is loaded again from the server; the sign-in is kept. */
export function clearSavedPageData(): void {
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = null
  pendingWrites.clear()
  try {
    localStorage.removeItem('qin:data:v3')
    localStorage.removeItem('qin:notifications')
  } catch {
    /* storage unavailable — ignore */
  }
}

export function saveJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage unavailable — ignore */
  }
}
