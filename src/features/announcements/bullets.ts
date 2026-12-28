/**
 * Announcements are plain text. A line that starts with a bullet sign, or with - or *, is a bullet point.
 * The other signs are what WhatsApp and Word paste (U+F0B7 is Word's own).
 */
const MARKER = /^[ \t]*(?:[•●○■▪◦‣⁃∙·\uF0B7][ \t]*|[*–-][ \t]+|-(?=\p{L}))/u
const BULLET = '• '

/** Text with the part that is selected, or the cursor when start and end are equal. */
export interface Edit {
  text: string
  start: number
  end: number
}

export type MessageBlock = { type: 'text'; text: string } | { type: 'list'; items: string[] }

/**
 * Turns lines into bullet points, or back into normal lines when they all are already.
 * With a selection that is the selected lines. With only a cursor it is the paragraph around it, or just the
 * cursor's line when that is empty or already a bullet. `everything` takes the whole message instead.
 * Unless they were selected, lines that introduce a list ("Please bring:") stay as they are.
 */
export function toggleBullets({ text, start, end }: Edit, everything = false): Edit {
  const lines = text.split('\n')
  const lineAt = (position: number) => text.slice(0, position).split('\n').length - 1
  let first = lineAt(start)
  // A triple-click also selects the line break, not the next line.
  let last = lineAt(end > start && text[end - 1] === '\n' ? end - 1 : end)
  let chosen = (line: string) => line.trim() !== ''

  if (everything && text.trim()) {
    first = 0
    last = lines.length - 1
  } else if (start === end && lines[first].trim() && !MARKER.test(lines[first])) {
    while (first > 0 && lines[first - 1].trim()) first--
    while (last < lines.length - 1 && lines[last + 1].trim()) last++
  } else if (first === last) {
    chosen = () => true
  }
  if (start === end) {
    const inRange = chosen
    const isItem = (line: string) => inRange(line) && !/:\s*$/.test(line)
    if (lines.slice(first, last + 1).some(isItem)) chosen = isItem
  }

  const range = lines.slice(first, last + 1).filter(chosen)
  const remove = range.some((line) => line.trim()) && range.every((line) => MARKER.test(line))

  let cursor = start
  let offset = 0
  const changed = lines.map((line, index) => {
    const from = offset
    offset += line.length + 1
    if (index < first || index > last || !chosen(line)) return line
    const plain = line.replace(MARKER, '')
    const result = remove ? plain : BULLET + plain
    // Keep the cursor at the same letter.
    if (start > from + line.length) cursor += result.length - line.length
    else if (start >= from) cursor += Math.max(result.length - line.length, from - start)
    return result
  })

  const result = changed.join('\n')
  if (start === end) return { text: result, start: cursor, end: cursor }
  const from = changed.slice(0, first).reduce((sum, line) => sum + line.length + 1, 0)
  return { text: result, start: from, end: from + changed.slice(first, last + 1).join('\n').length }
}

/**
 * What a new line does inside a bullet point: starts the next one, or ends the list on an empty one. Null elsewhere.
 * It compares the text before and after, because phone keyboards add lines without a usable Enter key press.
 */
export function continueAfterNewLine(before: string, { text, start, end }: Edit): Edit | null {
  const at = start - 1
  const after = text.slice(end)
  const added = start === end && text[at] === '\n' && before.startsWith(text.slice(0, at)) && before.endsWith(after)
  const replacedTo = before.length - after.length
  return added && replacedTo >= at ? continueBullets({ text: before, start: at, end: replacedTo }) : null
}

/** The same, for the text as it was before the new line. */
function continueBullets({ text, start, end }: Edit): Edit | null {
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
