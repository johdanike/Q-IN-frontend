import { useServiceTimer, formatTime, getTimerColor, getTimerBgColor } from '../../hooks/useServiceTimer'
import { cn } from '../../lib/utils'

/** The signed-in user's service countdown. Renders nothing until they check in. */
export function ServiceTimerDisplay({ userId, className }: { userId: string; className?: string }) {
  const { status, remainingSeconds, isTimerRunning, hasServiceTimer } = useServiceTimer(userId)

  if (!hasServiceTimer || !isTimerRunning) return null

  const totalSeconds = (status?.totalAllowedMinutes ?? 0) * 60
  const used = totalSeconds > 0 ? (1 - remainingSeconds / totalSeconds) * 100 : 0

  return (
    <div className={cn('rounded-xl border p-4', getTimerBgColor(remainingSeconds), className)}>
      <div className="mb-3 flex items-center justify-between">
        <span
          role="timer"
          aria-label="Service time left"
          className={cn('font-mono text-lg font-bold tabular-nums', getTimerColor(remainingSeconds))}
        >
          {formatTime(remainingSeconds)}
        </span>
        <div className="text-right text-sm text-slate-500 dark:text-slate-400">
          <div>Service: {status?.serviceTimeMinutes ?? 0} min</div>
          <div>Grace: {status?.gracePeriodMinutes ?? 0} min</div>
        </div>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
        <div
          className="h-full transition-all duration-1000 ease-linear"
          style={{
            width: `${Math.min(100, Math.max(0, used))}%`,
            backgroundColor: remainingSeconds <= 10 ? '#ef4444' : remainingSeconds <= 60 ? '#f59e0b' : '#22c55e',
          }}
        />
      </div>
      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Your service time left</p>
    </div>
  )
}
