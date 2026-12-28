import { useEffect, useRef, useState } from 'react'
import { searchChatUsers } from '../api'

const MENTION_REGEX = /(?:^|\s)@([a-zA-Z0-9_.-]{1,32})$/

/** Suggests usernames while an "@name" is being typed. */
export function useMentionAutocomplete({
  onSelect,
  debounceMs = 200,
}: {
  onSelect: (username: string) => void
  debounceMs?: number
}) {
  const [results, setResults] = useState<string[]>([])
  const [highlightedIndex, setHighlightedIndex] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef(0)

  const close = () => {
    if (timer.current) clearTimeout(timer.current)
    // Anything still on its way belongs to an older search.
    latest.current += 1
    setResults([])
  }

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const handleTextChange = (text: string, cursor: number) => {
    const query = text.slice(0, cursor).match(MENTION_REGEX)?.[1]
    if (!query) {
      close()
      return
    }
    if (timer.current) clearTimeout(timer.current)
    const search = ++latest.current
    timer.current = setTimeout(() => {
      searchChatUsers(query)
        .then((users) => {
          if (search !== latest.current) return
          setResults(users.map((user) => user.username))
          setHighlightedIndex(0)
        })
        .catch(() => {})
    }, debounceMs)
  }

  const handleSelect = (username: string) => {
    onSelect(username)
    close()
  }

  /** Returns true when the key was used by the suggestion list. */
  const handleKeyDown = (event: React.KeyboardEvent): boolean => {
    if (results.length === 0) return false
    if (event.key === 'ArrowDown') setHighlightedIndex((index) => (index + 1) % results.length)
    else if (event.key === 'ArrowUp') setHighlightedIndex((index) => (index - 1 + results.length) % results.length)
    else if (event.key === 'Enter' || event.key === 'Tab') handleSelect(results[highlightedIndex] ?? results[0])
    else if (event.key === 'Escape') close()
    else return false
    event.preventDefault()
    return true
  }

  return { results, highlightedIndex, handleTextChange, handleSelect, handleKeyDown }
}
