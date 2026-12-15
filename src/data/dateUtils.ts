export const DISPLAY_TIMEZONE = 'Africa/Addis_Ababa'

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

export function isValidCalendarDate(isoDate: string): boolean {
  const match = ISO_DATE_PATTERN.exec(isoDate.trim())
  if (!match) return false

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])

  if (year < 2000 || year > 2100) return false
  if (month < 1 || month > 12) return false
  if (day < 1 || day > 31) return false

  const candidate = new Date(Date.UTC(year, month - 1, day))
  return (
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() === month - 1 &&
    candidate.getUTCDate() === day
  )
}

export function todayAddisIsoDate(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: DISPLAY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  return formatter.format(now)
}

export function formatAddisDate(isoDate: string): string {
  if (!isValidCalendarDate(isoDate)) return isoDate
  const [year, month, day] = isoDate.split('-').map(Number)
  const utcDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0))
  return new Intl.DateTimeFormat('en-ET', {
    timeZone: DISPLAY_TIMEZONE,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(utcDate)
}

export function formatAddisDateTime(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return 'Not recorded'
  const date = new Date(isoTimestamp)
  if (Number.isNaN(date.getTime())) return isoTimestamp
  return new Intl.DateTimeFormat('en-ET', {
    timeZone: DISPLAY_TIMEZONE,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function isValidTimeOfDay(value: string): boolean {
  if (!value.trim()) return true
  const match = /^(\d{2}):(\d{2})$/.exec(value.trim())
  if (!match) return false
  const hour = Number(match[1])
  const minute = Number(match[2])
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59
}

function getAddisDateParts(now: Date): {
  year: string
  month: string
  day: string
  hour: string
  minute: string
  second: string
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: DISPLAY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)

  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00'

  return {
    year: pick('year'),
    month: pick('month'),
    day: pick('day'),
    hour: pick('hour'),
    minute: pick('minute'),
    second: pick('second'),
  }
}

export function formatAddisIssuedDateTime(now: Date = new Date()): string {
  const p = getAddisDateParts(now)
  return `${p.year}-${p.month}-${p.day} · ${p.hour}:${p.minute}`
}

export function formatAddisTimestampForFilename(now: Date = new Date()): string {
  const p = getAddisDateParts(now)
  return `${p.year}-${p.month}-${p.day}-${p.hour}${p.minute}${p.second}`
}

