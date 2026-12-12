/**
 * Compresses and center-crops a user-selected image file into a square JPEG Data URL
 * suitable for storing on a member profile without external object storage.
 */
export async function compressProfileImageFile(
  file: File,
  maxDimension = 256,
  quality = 0.82,
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Select an image file.')
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Image must be under 10 MB.')
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Could not read image.'))
    }
    reader.onerror = () => reject(new Error('Could not read image.'))
    reader.readAsDataURL(file)
  })

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('Unsupported image format.'))
    el.src = dataUrl
  })

  const canvas = document.createElement('canvas')
  canvas.width = maxDimension
  canvas.height = maxDimension
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Canvas unavailable.')
  }

  const side = Math.min(img.width, img.height)
  const sx = Math.floor((img.width - side) / 2)
  const sy = Math.floor((img.height - side) / 2)

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, maxDimension, maxDimension)
  ctx.drawImage(img, sx, sy, side, side, 0, 0, maxDimension, maxDimension)

  let output = canvas.toDataURL('image/jpeg', quality)
  if (output.length > 145_000) {
    output = canvas.toDataURL('image/jpeg', 0.65)
  }
  if (output.length > 155_000) {
    throw new Error('Image is still too large after compression.')
  }
  return output
}
