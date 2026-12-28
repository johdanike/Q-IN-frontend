import { cn } from '../lib/utils'

/** The entry code in two groups, easier to read and type. The gap is spacing only, so copying gives the plain code. */
export function EntryCode({ code, className }: { code: string; className?: string }) {
  const half = Math.ceil(code.length / 2)
  return (
    <p data-entry-code className={cn('whitespace-nowrap font-display font-bold leading-none tabular-nums tracking-wider', className)}>
      <span>{code.slice(0, half)}</span>
      <span className="ml-[0.35em]">{code.slice(half)}</span>
    </p>
  )
}
