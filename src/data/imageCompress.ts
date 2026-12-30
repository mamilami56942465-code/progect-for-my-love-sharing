/**
 * Compresses and center-crops a user-selected image file into a crisp square Data URL
 * suitable for member profiles and ID cards without external object storage.
 * Uses EXIF-aware decoding and multi-step high-quality downscaling so high-resolution
 * phone photos (e.g. Samsung S22) stay sharp instead of blurred or rotated.
 */
async function decodeProfileImage(file: File): Promise<{
  source: CanvasImageSource
  width: number
  height: number
  cleanup: () => void
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      }
    } catch {
      try {
        const bitmap = await createImageBitmap(file)
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close(),
        }
      } catch {
        // Fall through to HTMLImageElement decoder.
      }
    }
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

  return {
    source: img,
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    cleanup: () => {},
  }
}

export async function compressProfileImageFile(
  file: File,
  maxDimension = 512,
  quality = 0.88,
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Select an image file.')
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Image must be under 20 MB.')
  }

  const decoded = await decodeProfileImage(file)
  try {
    const srcW = Math.max(1, decoded.width)
    const srcH = Math.max(1, decoded.height)
    const side = Math.min(srcW, srcH)
    const sx = Math.floor((srcW - side) / 2)
    const sy = Math.floor((srcH - side) / 2)

    // Crop to a square at native resolution first, then halve in stages for crispness.
    let curW = Math.min(side, maxDimension * 4)
    let curH = curW
    const cropCanvas = document.createElement('canvas')
    cropCanvas.width = curW
    cropCanvas.height = curH
    const cropCtx = cropCanvas.getContext('2d')
    if (!cropCtx) {
      throw new Error('Canvas unavailable.')
    }
    cropCtx.imageSmoothingEnabled = true
    cropCtx.imageSmoothingQuality = 'high'
    cropCtx.fillStyle = '#ffffff'
    cropCtx.fillRect(0, 0, curW, curH)
    cropCtx.drawImage(decoded.source, sx, sy, side, side, 0, 0, curW, curH)

    let curSource: CanvasImageSource = cropCanvas
    while (curW * 0.5 > maxDimension * 1.15) {
      const step = Math.max(maxDimension, Math.round(curW * 0.5))
      const stepCanvas = document.createElement('canvas')
      stepCanvas.width = step
      stepCanvas.height = step
      const stepCtx = stepCanvas.getContext('2d')
      if (!stepCtx) break
      stepCtx.imageSmoothingEnabled = true
      stepCtx.imageSmoothingQuality = 'high'
      stepCtx.fillStyle = '#ffffff'
      stepCtx.fillRect(0, 0, step, step)
      stepCtx.drawImage(curSource, 0, 0, step, step)
      curSource = stepCanvas
      curW = step
      curH = step
    }

    const canvas = document.createElement('canvas')
    canvas.width = maxDimension
    canvas.height = maxDimension
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Canvas unavailable.')
    }
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, maxDimension, maxDimension)
    ctx.drawImage(curSource, 0, 0, curW, curH, 0, 0, maxDimension, maxDimension)

    const attempts: ReadonlyArray<{ mime: 'image/webp' | 'image/jpeg'; q: number }> = [
      { mime: 'image/webp', q: quality },
      { mime: 'image/webp', q: 0.80 },
      { mime: 'image/jpeg', q: quality },
      { mime: 'image/jpeg', q: 0.78 },
      { mime: 'image/webp', q: 0.70 },
      { mime: 'image/jpeg', q: 0.68 },
    ]

    for (const attempt of attempts) {
      const output = canvas.toDataURL(attempt.mime, attempt.q)
      if (output.startsWith(`data:${attempt.mime};base64,`) && output.length <= 155_000) {
        return output
      }
    }

    // Fallback to a clean 384px square if the photo is unusually intricate.
    if (maxDimension > 384) {
      return await compressProfileImageFile(file, 384, 0.82)
    }

    throw new Error('Image is still too large after compression.')
  } finally {
    decoded.cleanup()
  }
}
