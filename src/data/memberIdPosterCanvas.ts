import { formatShortFamilyTabLabel, type MemberIdDocGroup } from './memberIdDocument'

const PAPER_BG = '#FBF9F5'
const CARD_BG = '#FFFFFF'
const EMERALD = '#143A2F'
const GOLD = '#9A723A'
const GOLD_LIGHT = '#DFC492'
const INK = '#1C1917'
const MUTED = '#5E574E'
const HAIRLINE = '#E2DACB'
const SOFT_TINT = '#F2EFE8'

function drawCornerFiligree(ctx: CanvasRenderingContext2D, x: number, y: number, sx: number, sy: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(sx, sy)
  ctx.strokeStyle = GOLD
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(0, 26)
  ctx.lineTo(0, 0)
  ctx.lineTo(26, 0)
  ctx.stroke()

  ctx.strokeStyle = EMERALD
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(6, 20)
  ctx.lineTo(6, 6)
  ctx.lineTo(20, 6)
  ctx.stroke()

  ctx.fillStyle = GOLD
  ctx.beginPath()
  ctx.moveTo(13, 10)
  ctx.lineTo(16, 13)
  ctx.lineTo(13, 16)
  ctx.lineTo(10, 13)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let trimmed = text
  while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1)
  }
  return `${trimmed}…`
}

/**
 * Renders a crisp, Telegram-ready editorial poster onto a 2x HTML5 Canvas (2400px wide).
 */
export function renderDirectoryPosterCanvas(params: {
  groups: MemberIdDocGroup[]
  headline: string
  subline: string
  footerNote: string
  slideLabel?: string
}): HTMLCanvasElement {
  const width = 1200
  const padX = 64
  const headerH = 220
  const footerH = 86
  const groupHeaderH = 66
  const rowH = 54
  const groupGap = 28

  const groupHeights = params.groups.map((g) => {
    const rows = Math.ceil(g.members.length / 2)
    return groupHeaderH + rows * rowH + 18
  })
  const contentHeight =
    groupHeights.reduce((sum, h) => sum + h, 0) +
    Math.max(0, params.groups.length - 1) * groupGap
  const height = headerH + contentHeight + footerH + 40

  const canvas = document.createElement('canvas')
  const scale = 1.6
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context is unavailable in this browser.')

  ctx.scale(scale, scale)

  // Warm archival paper canvas
  ctx.fillStyle = PAPER_BG
  ctx.fillRect(0, 0, width, height)

  // Outer editorial double frame
  ctx.strokeStyle = EMERALD
  ctx.lineWidth = 2
  ctx.strokeRect(24, 24, width - 48, height - 48)
  ctx.strokeStyle = GOLD
  ctx.lineWidth = 1
  ctx.strokeRect(32, 32, width - 64, height - 64)

  // Fine Ethiopian manuscript corner accents
  drawCornerFiligree(ctx, 40, 40, 1, 1)
  drawCornerFiligree(ctx, width - 40, 40, -1, 1)
  drawCornerFiligree(ctx, 40, height - 40, 1, -1)
  drawCornerFiligree(ctx, width - 40, height - 40, -1, -1)

  // Masthead typography
  ctx.textAlign = 'center'
  ctx.fillStyle = GOLD
  ctx.font = '700 14px "Plus Jakarta Sans", -apple-system, sans-serif'
  ctx.fillText('AMUECSF  ·  LOVE SHARING DEPARTMENT', width / 2, 82)

  ctx.fillStyle = EMERALD
  ctx.font = '700 42px "Playfair Display", Georgia, serif'
  ctx.fillText(fitText(ctx, params.headline, width - 180), width / 2, 134)

  ctx.fillStyle = MUTED
  ctx.font = '500 17px "Plus Jakarta Sans", -apple-system, sans-serif'
  ctx.fillText(fitText(ctx, params.subline, width - 180), width / 2, 168)

  if (params.slideLabel) {
    ctx.fillStyle = GOLD
    ctx.font = '600 13px "IBM Plex Mono", monospace'
    ctx.fillText(params.slideLabel, width / 2, 194)
  }

  // Masthead hairline rule
  ctx.strokeStyle = EMERALD
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(padX, headerH - 6)
  ctx.lineTo(width - padX, headerH - 6)
  ctx.stroke()

  // Draw family sections
  let cursorY = headerH + 22
  const boxW = width - padX * 2
  const colW = boxW / 2

  for (let gi = 0; gi < params.groups.length; gi += 1) {
    const group = params.groups[gi]
    const boxH = groupHeights[gi]

    // Card surface
    ctx.fillStyle = CARD_BG
    ctx.fillRect(padX, cursorY, boxW, boxH)
    ctx.strokeStyle = HAIRLINE
    ctx.lineWidth = 1
    ctx.strokeRect(padX, cursorY, boxW, boxH)

    // Deep emerald family header bar
    ctx.fillStyle = EMERALD
    ctx.fillRect(padX, cursorY, boxW, groupHeaderH)
    ctx.fillStyle = GOLD
    ctx.fillRect(padX, cursorY + groupHeaderH - 3, boxW, 3)

    const idxLabel = group.groupNumber
      ? String(group.groupNumber).padStart(2, '0')
      : 'NEW'

    ctx.textAlign = 'left'
    ctx.fillStyle = GOLD_LIGHT
    ctx.font = '600 16px "IBM Plex Mono", monospace'
    ctx.fillText(idxLabel, padX + 22, cursorY + 40)

    ctx.fillStyle = '#FFFFFF'
    ctx.font = '600 24px "Playfair Display", Georgia, serif'
    ctx.fillText(fitText(ctx, group.familyName, boxW - 360), padX + 66, cursorY + 41)

    ctx.textAlign = 'right'
    ctx.fillStyle = '#D7E5DE'
    ctx.font = '500 14px "Plus Jakarta Sans", -apple-system, sans-serif'
    const rightMeta = group.parentsLabel
      ? `Parents: ${group.parentsLabel}  ·  ${group.members.length} Members`
      : `${group.members.length} Members`
    ctx.fillText(fitText(ctx, rightMeta, 340), padX + boxW - 22, cursorY + 40)

    // 2-column member entries
    const half = Math.ceil(group.members.length / 2)
    const leftMembers = group.members.slice(0, half)
    const rightMembers = group.members.slice(half)

    for (let r = 0; r < half; r += 1) {
      const y = cursorY + groupHeaderH + 8 + r * rowH
      if (r % 2 === 1) {
        ctx.fillStyle = SOFT_TINT
        ctx.fillRect(padX + 1, y, boxW - 2, rowH)
      }

      // Row divider
      ctx.strokeStyle = '#EFEAE0'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(padX + 1, y + rowH)
      ctx.lineTo(padX + boxW - 1, y + rowH)
      ctx.stroke()

      // Center vertical hairline
      ctx.beginPath()
      ctx.moveTo(padX + colW, y)
      ctx.lineTo(padX + colW, y + rowH)
      ctx.stroke()

      const drawEntry = (entry: (typeof leftMembers)[number] | undefined, colStart: number) => {
        if (!entry) return
        // Crisp emerald code box
        ctx.fillStyle = '#EBF2EE'
        ctx.fillRect(colStart + 16, y + 10, 74, rowH - 20)
        ctx.strokeStyle = '#CBE0D6'
        ctx.lineWidth = 1
        ctx.strokeRect(colStart + 16, y + 10, 74, rowH - 20)

        ctx.textAlign = 'center'
        ctx.fillStyle = EMERALD
        ctx.font = '700 19px "IBM Plex Mono", monospace'
        ctx.fillText(entry.code, colStart + 53, y + 34)

        ctx.textAlign = 'left'
        ctx.fillStyle = INK
        ctx.font = '600 17px "Plus Jakarta Sans", -apple-system, sans-serif'
        const roleTag = entry.isParent
          ? entry.parentRole === 'father'
            ? '  · Father'
            : '  · Mother'
          : ''
        const maxNameW = colW - 116
        const displayLabel = fitText(ctx, `${entry.fullName}${roleTag}`, maxNameW)
        ctx.fillText(displayLabel, colStart + 106, y + 34)
      }

      drawEntry(leftMembers[r], padX)
      drawEntry(rightMembers[r], padX + colW)
    }

    cursorY += boxH + groupGap
  }

  // Footer instructions
  const footerY = height - 62
  ctx.textAlign = 'center'
  ctx.fillStyle = MUTED
  ctx.font = '500 14px "Plus Jakarta Sans", -apple-system, sans-serif'
  ctx.fillText(fitText(ctx, params.footerNote, width - 160), width / 2, footerY)

  return canvas
}

export type PdfJpegPageInput = {
  jpegBytes: Uint8Array
  pixelWidth: number
  pixelHeight: number
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

function asciiBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length)
  for (let i = 0; i < str.length; i += 1) {
    out[i] = str.charCodeAt(i) & 0xff
  }
  return out
}

function decodeBase64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

/**
 * Packs one or more baseline JPEG page images into a standards-compliant PDF 1.4 binary
 * sized cleanly to A4 width (595.28pt) with proportional page heights so Telegram, Adobe,
 * Chrome, and mobile PDF viewers open it crisply with zero font issues.
 */
export function buildPdfBytesFromJpegPages(pages: PdfJpegPageInput[]): Uint8Array {
  if (pages.length === 0) {
    throw new Error('At least one page is required to build a PDF.')
  }

  const objects: Uint8Array[] = []
  const pageObjIds: number[] = []
  // Reserve 1 = Catalog, 2 = Pages
  let nextObjId = 3

  for (const page of pages) {
    const imgObjId = nextObjId++
    const contentObjId = nextObjId++
    const pageObjId = nextObjId++
    pageObjIds.push(pageObjId)

    const pageWidthPt = 595.28
    const pageHeightPt = Number(((page.pixelHeight / page.pixelWidth) * pageWidthPt).toFixed(2))

    const imgHeader = asciiBytes(
      `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${page.pixelWidth} /Height ${page.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.length} >>\nstream\n`,
    )
    const imgFooter = asciiBytes('\nendstream\nendobj\n')
    objects.push(concatUint8Arrays([imgHeader, page.jpegBytes, imgFooter]))

    const drawCmd = `q ${pageWidthPt} 0 0 ${pageHeightPt} 0 0 cm /Im0 Do Q\n`
    const contentObj = asciiBytes(
      `${contentObjId} 0 obj\n<< /Length ${drawCmd.length} >>\nstream\n${drawCmd}endstream\nendobj\n`,
    )
    objects.push(contentObj)

    const pageObj = asciiBytes(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidthPt} ${pageHeightPt}] /Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`,
    )
    objects.push(pageObj)
  }

  const catalogObj = asciiBytes(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`)
  const pagesObj = asciiBytes(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>\nendobj\n`,
  )

  const allObjects = [catalogObj, pagesObj, ...objects]
  const header = asciiBytes('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n')

  const offsets: number[] = [0]
  const parts: Uint8Array[] = [header]
  let bytePos = header.length

  for (const obj of allObjects) {
    offsets.push(bytePos)
    parts.push(obj)
    bytePos += obj.length
  }

  const xrefStart = bytePos
  const xrefLines = [`xref\n0 ${allObjects.length + 1}\n`, '0000000000 65535 f \n']
  for (let i = 1; i < offsets.length; i += 1) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`)
  }
  const trailer = `trailer\n<< /Size ${allObjects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  parts.push(asciiBytes(xrefLines.join('') + trailer))

  return concatUint8Arrays(parts)
}

/**
 * Renders the Member ID Directory into a compact, high-resolution multi-page PDF Blob
 * ready for immediate download and Telegram upload.
 */
export async function renderDirectoryPdfBlob(params: {
  groups: MemberIdDocGroup[]
  semesterLabel: string
  totalMembers: number
  codeRangeLabel: string
  generatedAtLabel?: string
}): Promise<Blob> {
  if (params.groups.length === 0) {
    throw new Error('No members to export.')
  }

  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready
    } catch {
      // Proceed with fallback system fonts if font readiness fails
    }
  }

  const perPage = 3
  const totalPages = Math.ceil(params.groups.length / perPage)
  const jpegPages: PdfJpegPageInput[] = []
  const issuedSuffix = params.generatedAtLabel ? `  ·  Issued ${params.generatedAtLabel}` : ''

  for (let i = 0; i < totalPages; i += 1) {
    const slice = params.groups.slice(i * perPage, (i + 1) * perPage)
    const slideGroupsLabel = slice
      .map((g) => formatShortFamilyTabLabel(g.familyName, 22))
      .join(' · ')
    const canvas = renderDirectoryPosterCanvas({
      groups: slice,
      headline:
        slice.length === 1 && totalPages === 1
          ? slice[0].familyName
          : 'Official Member ID Directory',
      subline:
        slice.length === 1 && totalPages === 1 && slice[0].parentsLabel
          ? `Family Parents: ${slice[0].parentsLabel}  ·  ${slice[0].members.length} Members  ·  ${params.semesterLabel}${issuedSuffix}`
          : `${params.semesterLabel}  ·  ${params.totalMembers} Members  ·  Codes ${params.codeRangeLabel}${issuedSuffix}`,
      slideLabel:
        totalPages > 1
          ? `PAGE ${i + 1} OF ${totalPages}  ·  ${slideGroupsLabel.toUpperCase()}`
          : undefined,
      footerNote:
        'Find your 3-Digit ID above → Open Love Sharing → Enter your 3 digits to view your profile & join Mystery Quest',
    })
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.86)
    const base64 = jpegUrl.slice(jpegUrl.indexOf(',') + 1)
    jpegPages.push({
      jpegBytes: decodeBase64ToUint8Array(base64),
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
    })
  }

  const pdfBytes = buildPdfBytesFromJpegPages(jpegPages)
  const pdfBuffer = new ArrayBuffer(pdfBytes.byteLength)
  new Uint8Array(pdfBuffer).set(pdfBytes)
  return new Blob([pdfBuffer], { type: 'application/pdf' })
}

export function triggerFileDownload(blobOrDataUrl: Blob | string, filename: string): void {
  const a = document.createElement('a')
  a.style.display = 'none'
  a.rel = 'noopener'
  if (typeof blobOrDataUrl === 'string') {
    a.href = blobOrDataUrl
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    return
  }
  const url = URL.createObjectURL(blobOrDataUrl)
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
