/** Big enough for every place a profile picture is shown, on sharp screens too. */
const MAX_SIDE = 512

/** The size to draw at: no side longer than the limit, and never larger than it was. */
export function fitWithin(width: number, height: number, max = MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** A small JPEG of the picture, since phone photos are often larger than the server accepts. Rejects what is not a picture. */
export async function shrinkImage(file: File): Promise<File> {
  const address = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = address
    await image.decode()
    const { width, height } = fitWithin(image.naturalWidth, image.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No drawing support')
    // JPEG has no see-through parts; without this they would turn black.
    context.fillStyle = '#fff'
    context.fillRect(0, 0, width, height)
    context.drawImage(image, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88))
    if (!blob) throw new Error('Could not save the picture')
    return new File([blob], 'profile.jpg', { type: 'image/jpeg' })
  } finally {
    URL.revokeObjectURL(address)
  }
}
