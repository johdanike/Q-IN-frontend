import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { Button, Card, CardBody, CardHeader, Input } from '../components/ui'
import { IconArrowLeft, IconQueue, IconRefreshCw, IconSparkles } from '../components/icons'
import { cn, joinUrl } from '../lib/utils'
import { fetchTotpCode } from '../lib/api'
import { useAuthStore } from '../stores/auth'
import { useUiStore } from '../stores/ui'

export function QueueQrPage() {
  const { queueId } = useParams<{ queueId: string }>()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const notify = useUiStore((state) => state.notify)

  const [code, setCode] = useState('')
  const [expiresIn, setExpiresIn] = useState(0)
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const refreshInFlightRef = useRef(false)
  const expiresInRef = useRef(0)

  const fetchCode = useCallback(async (): Promise<string | null> => {
    if (!queueId || refreshInFlightRef.current) return null
    refreshInFlightRef.current = true
    setLoading(true)
    try {
      const data = await fetchTotpCode(queueId)
      setCode(data.code)
      setExpiresIn(data.expiresIn)
      expiresInRef.current = data.expiresIn
      setError(null)
      setLoading(false)
      return data.code
    } catch (err) {
      setError('Could not load the entry code. Please try again.')
      setLoading(false)
      return null
    } finally {
      refreshInFlightRef.current = false
    }
  }, [queueId])

  const generateQr = useCallback(async (codeValue: string) => {
    try {
      const url = await QRCode.toDataURL(joinUrl(codeValue), {
        width: 400,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
      })
      setQrDataUrl(url)
    } catch {
      setError('Failed to generate QR code.')
    }
  }, [])

  const refreshCode = useCallback(async () => {
    const c = await fetchCode()
    if (c) await generateQr(c)
  }, [fetchCode, generateQr])

  useEffect(() => {
    void refreshCode()
  }, [queueId, refreshCode])

  // Countdown and auto-refresh
  useEffect(() => {
    if (!showQr()) return
    const interval = setInterval(() => {
      const next = Math.max(0, expiresInRef.current - 1)
      expiresInRef.current = next
      setExpiresIn(next)
      if (next === 0) void refreshCode()
    }, 1000)
    countdownRef.current = interval
    return () => {
      clearInterval(interval)
      countdownRef.current = null
    }
  }, [refreshCode])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current)
    }
  }, [])

  const showQr = () => qrDataUrl !== null

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950">
      <header className="flex items-center justify-between px-5 py-4 sm:px-8 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/85 sticky top-0 z-20">
        <Link
          to="/app/dashboard"
          onClick={() => navigate('/app/dashboard')}
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <IconArrowLeft className="h-4 w-4" />
          Back to dashboard
        </Link>
        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-[12px]">
          <span>{queueId}</span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 pb-16">
        <Card className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10 dark:border-slate-800 dark:bg-slate-900">
          <CardHeader
            title="Queue entry code"
            description="Show this QR code to users so they can join the line."
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => void refreshCode()}
                loading={loading}
                leftIcon={<IconRefreshCw className="h-4 w-4" />}
              >
                Refresh
              </Button>
            }
          />
          <CardBody className="space-y-6 pt-4">
            {error ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12px] font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {error}
              </div>
            ) : null}

            <div className="flex flex-col items-center gap-4">
              <div className="relative aspect-square w-full max-w-[280px]">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="Queue entry QR code" className="rounded-xl" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50">
                    <IconQueue className="h-8 w-8 text-slate-400" />
                  </div>
                )}
              </div>

              {code ? (
                <div className="text-center">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Entry code
                  </p>
                  <Input
                    value={code}
                    readOnly
                    className="text-lg font-mono font-bold text-slate-900 dark:text-white bg-transparent border-none focus:ring-0"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Expires in {expiresIn}s · Share the code or QR poster
                  </p>
                </div>
              ) : null}
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-center">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Users scan this QR or enter the code at <span className="font-medium">q-in.app/join</span>
              </p>
            </div>
          </CardBody>
        </Card>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[12px] text-slate-500 dark:text-slate-400">
          <IconSparkles className="h-3.5 w-3.5 text-brand-600" />
          Admins and super admins only
        </p>
      </main>
    </div>
  )
}
