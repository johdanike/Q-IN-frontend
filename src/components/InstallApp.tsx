import { useState, type ComponentProps } from 'react'
import { installSteps, useInstallStore } from '../lib/install'
import { IconDownload } from './icons'
import { Button, Card, CardBody, CardHeader, Modal } from './ui'

/** Installs Q-In as an app, or explains how where the browser has no install dialog. Hidden once installed. */
export function InstallButton(props: Pick<ComponentProps<typeof Button>, 'size' | 'variant' | 'className'>) {
  const installed = useInstallStore((state) => state.installed)
  const install = useInstallStore((state) => state.install)
  const [showSteps, setShowSteps] = useState(false)

  if (installed) return null

  return (
    <>
      <Button
        {...props}
        leftIcon={<IconDownload className="h-4 w-4" />}
        onClick={async () => {
          if (!(await install())) setShowSteps(true)
        }}
      >
        Install app
      </Button>
      <Modal
        open={showSteps}
        onClose={() => setShowSteps(false)}
        title="Install Q-In"
        description="It opens from your home screen or desktop, like any other app."
      >
        <p className="text-left text-[14px] leading-relaxed text-slate-700 dark:text-slate-300">
          {installSteps(navigator.userAgent, navigator.maxTouchPoints)}
        </p>
      </Modal>
    </>
  )
}

export function InstallCard() {
  const installed = useInstallStore((state) => state.installed)
  if (installed) return null
  return (
    <Card>
      <CardHeader title="Get the app" description="Open Q-In from your home screen or desktop." />
      <CardBody>
        <InstallButton variant="outline" className="w-full" />
      </CardBody>
    </Card>
  )
}
