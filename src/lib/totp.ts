/** TOTP responses are normalized at the API boundary so the UI can rely on a positive countdown. */
export interface TotpCodeResponse {
  code: string
  expiresIn: number
}

const DEFAULT_VALID_FOR_SECONDS = 30

/** Backend uses `validForSeconds`; older endpoints used `expiresIn`. */
export function normalizeTotpCodeResponse(payload: unknown): TotpCodeResponse {
  const value =
    payload && typeof payload === 'object'
      ? (payload as { code?: unknown; validForSeconds?: unknown; expiresIn?: unknown })
      : null

  const code = typeof value?.code === 'string' ? value.code : ''
  const rawSeconds = value?.validForSeconds ?? value?.expiresIn
  const parsed = typeof rawSeconds === 'number' || typeof rawSeconds === 'string' ? Number(rawSeconds) : NaN
  const expiresIn =
    Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : DEFAULT_VALID_FOR_SECONDS

  return { code, expiresIn }
}
