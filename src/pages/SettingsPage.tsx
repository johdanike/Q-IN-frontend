import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { InstallCard } from '../components/InstallApp'
import { PageHeader } from '../components/PageHeader'
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  Toggle,
} from '../components/ui'
import { IconCamera, IconLogout, IconMoon, IconSun } from '../components/icons'
import { cn, roleLabel } from '../lib/utils'
import { useAuthStore } from '../stores/auth'
import { useNotificationStore } from '../stores/notifications'
import { usersApi } from '../api'
import { useUiStore } from '../stores/ui'
import { terminateSession } from '../session/sessionTermination'
import { uploadProfilePicture, setCachedProfilePictureUrl } from '../lib/api'
import { shrinkImage } from '../lib/shrinkImage'

export function SettingsPage() {
  const user = useAuthStore((state) => state.user)
  const updateProfile = useAuthStore((state) => state.updateProfile)
  const setProfilePicture = useAuthStore((state) => state.setProfilePicture)
  const theme = useUiStore((state) => state.theme)
  const setTheme = useUiStore((state) => state.setTheme)
  const notify = useUiStore((state) => state.notify)
  const navigate = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)

  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const prefs = useNotificationStore((state) => state.prefs)
  const setPref = useNotificationStore((state) => state.setPref)
  const name = user?.name ?? ''

  // The stored profile only has the full name, so ask for the two parts.
  useEffect(() => {
    usersApi
      .me()
      .then((me) => {
        setFirstName(me.firstName ?? '')
        setLastName(me.lastName ?? '')
      })
      .catch(() => {})
  }, [])

  const saveNames = async () => {
    setSaving(true)
    try {
      await updateProfile({ firstName: firstName.trim(), lastName: lastName.trim() })
      notify('Profile saved')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not save your profile.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const onPickPhoto = async (file: File | undefined) => {
    if (!file || !user) return
    const picture = await shrinkImage(file).catch(() => null)
    if (!picture) {
      notify('That picture could not be opened. Try a JPEG, PNG or WebP image.', 'error')
      if (fileRef.current) fileRef.current.value = ''
      return
    }
    const previous = user.profilePictureUrl ?? user.avatar ?? null
    const preview = URL.createObjectURL(picture)
    setProfilePicture(preview)
    setUploading(true)
    try {
      const url = await uploadProfilePicture(user.id, picture)
      if (url) {
        setCachedProfilePictureUrl(user.id, url)
        setProfilePicture(url)
      } else {
        setProfilePicture(previous)
      }
      notify('Profile picture updated')
    } catch (error) {
      setProfilePicture(previous)
      notify(error instanceof Error ? error.message : 'Upload failed, try later', 'error')
    } finally {
      setUploading(false)
      URL.revokeObjectURL(preview)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Manage your profile, appearance and notifications."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Profile" description="This is how other people in a queue see you." />
            <CardBody className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="relative">
                  <Avatar name={name || 'Guest'} src={user?.profilePictureUrl ?? user?.avatar} size="lg" />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={uploading}
                    className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-white shadow-sm ring-2 ring-white transition-colors hover:bg-brand-700 disabled:opacity-60 dark:ring-slate-900"
                    aria-label="Update profile picture"
                    title="Update profile picture"
                  >
                    <IconCamera className="h-4 w-4" />
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void onPickPhoto(e.target.files?.[0])}
                  />
                </div>
                <div className="flex-1">
                  <p className="text-[13.5px] font-semibold text-slate-900 dark:text-white">{name || 'Guest'}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <Badge tone={user?.role === 'SUPER_ADMIN' ? 'violet' : user?.role === 'ADMIN' ? 'brand' : 'neutral'}>
                      {roleLabel(user?.role ?? 'NATIVE')}
                    </Badge>
                    {user?.emailVerified ? <Badge tone="success" dot>Verified</Badge> : null}
                  </div>
                  <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">
                    {uploading ? 'Uploading photo…' : 'Click the camera icon to update your photo.'}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="First name"
                  name="settings-first-name"
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                />
                <Input
                  label="Last name"
                  name="settings-last-name"
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                />
                <Input
                  label="Email address"
                  name="settings-email"
                  value={user?.email ?? ''}
                  disabled
                  hint="Contact an admin to change your email."
                />
              </div>

              <div className="flex justify-end">
                <Button
                  onClick={() => void saveNames()}
                  loading={saving}
                  disabled={firstName.trim().length < 2 || lastName.trim().length < 2}
                >
                  Save changes
                </Button>
              </div>
            </CardBody>
          </Card>

          <ChangePinCard />

          <Card>
            <CardHeader title="Notifications" description="Choose what shows up in your inbox." />
            <CardBody className="space-y-1 pt-2">
              <PreferenceRow
                title="Queue updates"
                description="Position changes and when you are close to the front."
                checked={prefs.queue}
                onChange={(next) => setPref('queue', next)}
              />
              <PreferenceRow
                title="Admin alerts"
                description="Account, cohort and admin changes."
                checked={prefs.admin}
                onChange={(next) => setPref('admin', next)}
              />
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Appearance" description="Pick a theme for this device." />
            <CardBody className="grid grid-cols-2 gap-3">
              {(['light', 'dark'] as const).map((option) => {
                const active = theme === option
                const Icon = option === 'dark' ? IconMoon : IconSun
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setTheme(option)}
                    className={cn(
                      'flex flex-col items-start gap-2 rounded-xl border p-3.5 text-left transition-colors',
                      active
                        ? 'border-brand-400 bg-brand-50 text-brand-700 ring-1 ring-brand-300 dark:border-brand-500/50 dark:bg-brand-500/10 dark:text-brand-300 dark:ring-brand-500/30'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800/60',
                    )}
                  >
                    <Icon className="h-5 w-5" />
                    <span className="text-[13px] font-medium capitalize">{option}</span>
                    <span className="text-[11px] opacity-70">
                      {option === 'light' ? 'Bright and crisp' : 'Easy on the eyes'}
                    </span>
                  </button>
                )
              })}
            </CardBody>
          </Card>

          <InstallCard />

          <Card>
            <CardHeader title="Account" />
            <CardBody className="space-y-2 pt-4">
              <Button
                variant="outline"
                className="w-full justify-start"
                leftIcon={<IconLogout className="h-4 w-4" />}
                onClick={async () => {
                  await terminateSession('MANUAL', { navigate })
                }}
              >
                Sign out
              </Button>
            </CardBody>
          </Card>

        </div>
      </div>
    </div>
  )
}

function ChangePinCard() {
  const updatePassword = useAuthStore((state) => state.updatePassword)
  const clearError = useAuthStore((state) => state.clearError)
  const notify = useUiStore((state) => state.notify)
  const [pins, setPins] = useState({ current: '', next: '', confirm: '' })
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving) return
    if (!/^\d{4}$/.test(pins.next)) return setError('Your new PIN must be exactly 4 digits.')
    if (pins.next !== pins.confirm) return setError('The new PINs do not match.')
    setError(null)
    setSaving(true)
    try {
      await updatePassword(pins.current, pins.next)
      setPins({ current: '', next: '', confirm: '' })
      notify('PIN changed')
    } catch (err) {
      clearError()
      setError(err instanceof Error ? err.message : 'Could not change your PIN.')
    } finally {
      setSaving(false)
    }
  }

  const field = (key: keyof typeof pins, label: string, autoComplete: string) => (
    <Input
      label={label}
      name={`pin-${key}`}
      type="password"
      inputMode="numeric"
      maxLength={4}
      autoComplete={autoComplete}
      value={pins[key]}
      onChange={(event) => setPins({ ...pins, [key]: event.target.value })}
      required
    />
  )

  return (
    <Card>
      <CardHeader title="Change PIN" description="You use this 4-digit PIN to sign in." />
      <CardBody className="pt-4">
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            {field('current', 'Current PIN', 'current-password')}
            {field('next', 'New PIN', 'new-password')}
            {field('confirm', 'Repeat new PIN', 'new-password')}
          </div>
          {error ? <p className="text-[13px] font-medium text-rose-600 dark:text-rose-400">{error}</p> : null}
          <div className="flex justify-end">
            <Button type="submit" loading={saving}>
              Change PIN
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  )
}

function PreferenceRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string
  description: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-slate-100 py-3.5 last:border-0 dark:border-slate-800">
      <div>
        <p className="text-[13px] font-medium text-slate-900 dark:text-white">{title}</p>
        <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">{description}</p>
      </div>
      <Toggle checked={checked} onChange={onChange} label={title} />
    </div>
  )
}
