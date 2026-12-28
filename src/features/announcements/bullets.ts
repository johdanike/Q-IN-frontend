/** Announcements are plain text. A line that starts with •, - or * is a bullet point. */
const MARKER = /^[ \t]*(?:•[ \t]*|[*-][ \t]+)/
const BULLET = '• '

/** Text with the part that is selected, or the cursor when start and end are equal. */
export interface Edit {
  text: string
  start: number
  end: number
}

export type MessageBlock = { type: 'text'; text: string } | { type: 'list'; items: string[] }

/** Turns the selected lines into bullet points, or back into normal lines when they all are already. */
export function toggleBullets({ text, start, end }: Edit): Edit {
  const from = text.lastIndexOf('\n', start - 1) + 1
  const next = text.indexOf('\n', end)
  const to = next === -1 ? text.length : next
  const lines = text.slice(from, to).split('\n')
  const filled = lines.filter((line) => line.trim())
  const remove = filled.length > 0 && filled.every((line) => MARKER.test(line))

  const changed = lines
    .map((line) => {
      if (!line.trim() && lines.length > 1) return line
      const plain = line.replace(MARKER, '')
      return remove ? plain : BULLET + plain
    })
    .join('\n')

  const result = text.slice(0, from) + changed + text.slice(to)
  if (start !== end) return { text: result, start: from, end: from + changed.length }
  const cursor = Math.max(from, start + changed.length - (to - from))
  return { text: result, start: cursor, end: cursor }
}

/** What Enter does inside a bullet point: starts the next one, or ends the list on an empty one. Null elsewhere. */
export function continueBullets({ text, start, end }: Edit): Edit | null {
  const from = text.lastIndexOf('\n', start - 1) + 1
  const marker = MARKER.exec(text.slice(from, start))?.[0]
  if (marker === undefined) return null

  const next = text.indexOf('\n', end)
  const line = text.slice(from, next === -1 ? text.length : next)
  if (start === end && !line.slice(marker.length).trim()) {
    return { text: text.slice(0, from) + text.slice(from + line.length), start: from, end: from }
  }
  const cursor = start + 1 + BULLET.length
  return { text: `${text.slice(0, start)}\n${BULLET}${text.slice(end)}`, start: cursor, end: cursor }
}

/** The message as it is saved: without bullet points that were left empty. */
export function tidyMessage(text: string): string {
  return text
    .split('\n')
    .filter((line) => line.trim() !== '•')
    .join('\n')
    .trim()
}

/** Splits a message into paragraphs and lists for display. */
export function messageBlocks(text: string): MessageBlock[] {
  const blocks: MessageBlock[] = []
  for (const line of text.split(/\r?\n/)) {
    const last = blocks[blocks.length - 1]
    if (MARKER.test(line)) {
      const item = line.replace(MARKER, '').trim()
      if (!item) continue
      if (last?.type === 'list') last.items.push(item)
      else blocks.push({ type: 'list', items: [item] })
    } else if (last?.type === 'text') {
      last.text += `\n${line}`
    } else {
      blocks.push({ type: 'text', text: line })
    }
  }
  return blocks
    .map((block) => (block.type === 'text' ? { ...block, text: block.text.replace(/^\s*\n|\s+$/g, '') } : block))
    .filter((block) => block.type === 'list' || block.text.trim())
}
