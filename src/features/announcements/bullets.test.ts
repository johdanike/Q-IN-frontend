import { describe, expect, it } from 'vitest'
import { continueBullets, messageBlocks, tidyMessage, toggleBullets } from './bullets'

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
    ['the line with the cursor', 'Hello\nBring| ID\nBye', 'Hello\n• Bring| ID\nBye'],
    ['back to a normal line', 'Hello\n• Bring| ID', 'Hello\nBring| ID'],
    ['a cursor before the bullet', '|• Bring ID', '|Bring ID'],
    ['every selected line', 'On[e\nTwo\n\nThr]ee\nFour', '[• One\n• Two\n\n• Three]\nFour'],
    ['a half-bulleted selection', '[• One\n- Two\nThree]', '[• One\n• Two\n• Three]'],
    ['a fully bulleted selection', '[• One\n- Two]', '[One\nTwo]'],
  ])('handles %s', (_, before, after) => {
    expect(show(toggleBullets(parse(before)))).toBe(after)
  })
})

describe('continueBullets', () => {
  it.each([
    ['starts the next bullet', '• One|', '• One\n• |'],
    ['splits a bullet', '• One| two\nEnd', '• One\n• | two\nEnd'],
    ['replaces a selection', '• One[ two]', '• One\n• |'],
    ['ends the list on an empty bullet', '• One\n• |\nEnd', '• One\n|\nEnd'],
  ])('%s', (_, before, after) => {
    const edit = continueBullets(parse(before))
    expect(edit && show(edit)).toBe(after)
  })

  it.each(['Hello|', '|• One', '-5 degrees|', '• One\nNormal|'])('leaves Enter alone in %j', (text) => {
    expect(continueBullets(parse(text))).toBeNull()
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

  it('leaves ordinary text as it was written', () => {
    const text = 'Open 9-5\n-5 degrees outside\n\n*Note* the date'
    expect(messageBlocks(text)).toEqual([{ type: 'text', text }])
  })
})
