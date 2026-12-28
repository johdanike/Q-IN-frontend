import { describe, expect, it } from 'vitest'
import { continueAfterNewLine, messageBlocks, tidyMessage, toggleBullets } from './bullets'

/** Reads and shows an edit with [ ] around the selection, or | for the cursor. */
const parse = (marked: string) => {
  const start = marked.search(/[|[]/)
  const text = marked.replace(/[|[\]]/g, '')
  return { text, start, end: marked.includes('[') ? marked.indexOf(']') - 1 : start }
}
const show = ({ text, start, end }: { text: string; start: number; end: number }) =>
  start === end
    ? `${text.slice(0, start)}|${text.slice(start)}`
    : `${text.slice(0, start)}[${text.slice(start, end)}]${text.slice(end)}`

describe('toggleBullets', () => {
  it.each([
    ['an empty message', '|', '• |'],
    ['the paragraph with the cursor', 'Hello\n\nID\nFo|rm\n\nBye', 'Hello\n\n• ID\n• Fo|rm\n\nBye'],
    ['a list under its heading', 'Bring:\nID|\nForm', 'Bring:\n• ID|\n• Form'],
    ['a heading on its own', 'Bring:|', '• Bring:|'],
    ['an empty line below text', 'Bring:\n|', 'Bring:\n• |'],
    ['a triple-clicked line', '[One\n]Two', '[• One]\nTwo'],
    ['back to a normal line', 'Hello\n• Bring| ID', 'Hello\nBring| ID'],
    ['a cursor before the bullet', '|• Bring ID', '|Bring ID'],
    ['every selected line', 'On[e\nTwo\n\nThr]ee\nFour', '[• One\n• Two\n\n• Three]\nFour'],
    ['a half-bulleted selection', '[• One\n- Two\nThree]', '[• One\n• Two\n• Three]'],
    ['a fully bulleted selection', '[• One\n- Two]', '[One\nTwo]'],
  ])('handles %s', (_, before, after) => {
    expect(show(toggleBullets(parse(before)))).toBe(after)
  })

  it.each([
    ['adds bullets under the headings', '|Bring:\nID\nForm\n\nWear:\nBadge', '|Bring:\n• ID\n• Form\n\nWear:\n• Badge'],
    ['completes a list', '|• ID\nForm', '• |ID\n• Form'],
    ['takes bullets away', '|Bring:\n• ID\n• Form', '|Bring:\nID\nForm'],
    ['starts a list when empty', '|', '• |'],
  ])('for the whole message, %s', (_, before, after) => {
    expect(show(toggleBullets(parse(before), true)).replace('|', '')).toBe(after.replace('|', ''))
  })
})

describe('continueAfterNewLine', () => {
  /** Types a line break at the cursor, or over the selection. */
  const newLine = (marked: string) => {
    const { text, start, end } = parse(marked)
    return continueAfterNewLine(text, { text: `${text.slice(0, start)}\n${text.slice(end)}`, start: start + 1, end: start + 1 })
  }

  it.each([
    ['starts the next bullet', '• One|', '• One\n• |'],
    ['splits a bullet', '• One| two\nEnd', '• One\n• | two\nEnd'],
    ['replaces a selection', '• One[ two]', '• One\n• |'],
    ['ends the list on an empty bullet', '• One\n• |\nEnd', '• One\n|\nEnd'],
  ])('%s', (_, before, after) => {
    const edit = newLine(before)
    expect(edit && show(edit)).toBe(after)
  })

  it.each(['Hello|', '|• One', '-5 degrees|', '• One\nNormal|'])('leaves a new line alone in %j', (text) => {
    expect(newLine(text)).toBeNull()
  })

  it('ignores ordinary typing', () => {
    expect(continueAfterNewLine('• One', parse('• Ones|'))).toBeNull()
  })
})

describe('tidyMessage', () => {
  it('drops bullets that were left empty', () => {
    expect(tidyMessage('Bring:\n• ID\n•\n• ')).toBe('Bring:\n• ID')
    expect(tidyMessage('• ')).toBe('')
  })
})

describe('messageBlocks', () => {
  it('separates paragraphs and lists', () => {
    expect(messageBlocks('Please bring:\n• ID\n- Form\n\nThanks\nThe team')).toEqual([
      { type: 'text', text: 'Please bring:' },
      { type: 'list', items: ['ID', 'Form'] },
      { type: 'text', text: 'Thanks\nThe team' },
    ])
  })

  it('recognises bullets pasted from other apps', () => {
    expect(messageBlocks('● ID\n▪ Form\n– Pen\n-Water\n\uF0B7 Book')).toEqual([
      { type: 'list', items: ['ID', 'Form', 'Pen', 'Water', 'Book'] },
    ])
  })

  it('leaves ordinary text as it was written', () => {
    const text = 'Open 9-5\n-5 degrees outside\n\n*Note* the date\n— The team'
    expect(messageBlocks(text)).toEqual([{ type: 'text', text }])
  })
})
