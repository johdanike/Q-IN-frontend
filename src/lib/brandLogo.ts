export const BRAND = { name: 'Q-In', tagline: 'Queue management', color: '#3245e9' }

export interface LogoImage {
  canvas: HTMLCanvasElement
  /** Size to show it at; the picture itself is sharper so it prints well. */
  width: number
  height: number
}

/** The logo from components/Logo.tsx, icon and name together, as a picture for exported files. */
export async function drawLogo(): Promise<LogoImage> {
  const nameFont = '700 21px Sora, Inter, system-ui, sans-serif'
  const taglineFont = '500 9.5px Inter, system-ui, sans-serif'
  // Without the web fonts, for example offline, the browser's own font is used.
  await Promise.all([document.fonts?.load(nameFont), document.fonts?.load(taglineFont)]).catch(() => {})

  const [icon, gap, scale] = [40, 11, 4]
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser could not create the file.')

  const tagline = BRAND.tagline.toUpperCase()
  const spacing = 1.7
  context.font = taglineFont
  const letters = [...tagline].map((letter) => ({ letter, width: context.measureText(letter).width + spacing }))
  const width = Math.ceil(icon + gap + letters.reduce((sum, { width }) => sum + width, 0))
  canvas.width = width * scale
  canvas.height = icon * scale
  context.scale(scale, scale)

  const gradient = context.createLinearGradient(0, 0, icon, icon)
  gradient.addColorStop(0, '#4b66f5')
  gradient.addColorStop(1, '#2734ce')
  context.fillStyle = gradient
  context.beginPath()
  context.roundRect(0, 0, icon, icon, 12)
  context.fill()

  // The same lines as the 24 by 24 drawing on the website.
  context.save()
  context.translate(icon * 0.22, icon * 0.22)
  context.scale((icon * 0.56) / 24, (icon * 0.56) / 24)
  context.strokeStyle = '#ffffff'
  context.lineWidth = 2.2
  context.lineCap = 'round'
  for (const [path, opacity] of [
    ['M5 7h14', 1],
    ['M5 12h9', 0.8],
    ['M5 17h5', 0.6],
    ['M20.5 15.5a3 3 0 1 1-6 0a3 3 0 1 1 6 0', 1],
    ['m19.7 17.7 2 2', 1],
  ] as const) {
    context.globalAlpha = opacity
    context.stroke(new Path2D(path))
  }
  context.restore()

  context.textBaseline = 'alphabetic'
  context.fillStyle = '#0f172a'
  context.font = nameFont
  context.fillText(BRAND.name, icon + gap, 21)
  context.fillStyle = '#64748b'
  context.font = taglineFont
  let x = icon + gap
  for (const { letter, width } of letters) {
    context.fillText(letter, x, 35)
    x += width
  }
  return { canvas, width, height: icon }
}

export function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create the image.'))), 'image/png'),
  )
}
