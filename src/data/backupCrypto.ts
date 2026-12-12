export type BackupCollectionData = {
  members: Array<Record<string, unknown>>
  memberPrivate: Array<Record<string, unknown>>
  families: Array<Record<string, unknown>>
  familyParentAssignments: Array<Record<string, unknown>>
  memberAssignmentHistory: Array<Record<string, unknown>>
  parentAssignmentHistory: Array<Record<string, unknown>>
  competitionPolicies: Array<Record<string, unknown>>
  semesters: Array<Record<string, unknown>>
  activities: Array<Record<string, unknown>>
  participationRecords: Array<Record<string, unknown>>
  pointTransactions: Array<Record<string, unknown>>
  users: Array<Record<string, unknown>>
  auditLogs: Array<Record<string, unknown>>
}

export type DepartmentBackupPayload = {
  schemaVersion: 1
  exportedAt: string
  exportedBy: string
  projectId: string
  databaseId: string
  collections: BackupCollectionData
}

export type EncryptedBackupEnvelope = {
  format: 'amuecsf-love-sharing-backup'
  version: 1
  cipher: 'AES-256-GCM'
  kdf: 'PBKDF2-SHA256'
  iterations: number
  saltBase64: string
  ivBase64: string
  ciphertextBase64: string
  plaintextSha256Hex: string
  createdAt: string
}

export type BackupVerificationIssue = {
  severity: 'error' | 'warning'
  collection: string
  documentId: string
  message: string
}

export type BackupVerificationReport = {
  valid: boolean
  exportedAt: string
  exportedBy: string
  counts: Record<keyof BackupCollectionData, number>
  issues: BackupVerificationIssue[]
}

const PBKDF2_ITERATIONS = 210_000

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

async function sha256Hex(data: Uint8Array): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', toArrayBuffer(data))
  return toHex(new Uint8Array(digest))
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const encoder = new TextEncoder()
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(encoder.encode(passphrase)),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  )

  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function sha256StringHex(input: string): Promise<string> {
  return sha256Hex(new TextEncoder().encode(input))
}

export async function encryptBackupPayload(
  payload: DepartmentBackupPayload,
  passphrase: string,
): Promise<EncryptedBackupEnvelope> {
  if (passphrase.trim().length < 12) {
    throw new Error('Backup passphrase must be at least 12 characters long.')
  }

  const plaintextBytes = new TextEncoder().encode(JSON.stringify(payload))
  const salt = new Uint8Array(16)
  const iv = new Uint8Array(12)
  globalThis.crypto.getRandomValues(salt)
  globalThis.crypto.getRandomValues(iv)

  const key = await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS)
  const encryptedBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plaintextBytes),
  )

  return {
    format: 'amuecsf-love-sharing-backup',
    version: 1,
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    saltBase64: toBase64(salt),
    ivBase64: toBase64(iv),
    ciphertextBase64: toBase64(new Uint8Array(encryptedBuffer)),
    plaintextSha256Hex: await sha256Hex(plaintextBytes),
    createdAt: new Date().toISOString(),
  }
}

export async function decryptBackupPayload(
  envelope: EncryptedBackupEnvelope,
  passphrase: string,
): Promise<DepartmentBackupPayload> {
  if (envelope.format !== 'amuecsf-love-sharing-backup' || envelope.version !== 1) {
    throw new Error('Unsupported backup file format.')
  }
  if (envelope.cipher !== 'AES-256-GCM' || envelope.kdf !== 'PBKDF2-SHA256') {
    throw new Error('Unsupported backup encryption algorithm.')
  }

  const salt = fromBase64(envelope.saltBase64)
  const iv = fromBase64(envelope.ivBase64)
  const ciphertext = fromBase64(envelope.ciphertextBase64)
  const key = await deriveAesKey(passphrase, salt, envelope.iterations)

  let decryptedBuffer: ArrayBuffer
  try {
    decryptedBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext),
    )
  } catch {
    throw new Error('Unable to decrypt backup. Check the passphrase or verify the file was not modified.')
  }

  const plaintextBytes = new Uint8Array(decryptedBuffer)
  const computedHash = await sha256Hex(plaintextBytes)
  if (computedHash !== envelope.plaintextSha256Hex) {
    throw new Error('Backup integrity checksum mismatch. Do not restore this file.')
  }

  const parsed = JSON.parse(new TextDecoder().decode(plaintextBytes)) as DepartmentBackupPayload
  if (parsed.schemaVersion !== 1 || !parsed.collections) {
    throw new Error('Decrypted backup payload is missing required collection structure.')
  }
  return parsed
}

export function verifyBackupIntegrity(payload: DepartmentBackupPayload): BackupVerificationReport {
  const issues: BackupVerificationIssue[] = []
  const c = payload.collections

  const counts: Record<keyof BackupCollectionData, number> = {
    members: c.members.length,
    memberPrivate: c.memberPrivate.length,
    families: c.families.length,
    familyParentAssignments: c.familyParentAssignments.length,
    memberAssignmentHistory: c.memberAssignmentHistory.length,
    parentAssignmentHistory: c.parentAssignmentHistory.length,
    competitionPolicies: c.competitionPolicies.length,
    semesters: c.semesters.length,
    activities: c.activities.length,
    participationRecords: c.participationRecords.length,
    pointTransactions: c.pointTransactions.length,
    users: c.users.length,
    auditLogs: c.auditLogs.length,
  }

  const familyIds = new Set<string>()
  const memberIds = new Set<string>()
  const semesterIds = new Set<string>()
  const activityIds = new Set<string>()

  for (const family of c.families) {
    const id = typeof family.id === 'string' ? family.id : ''
    if (!id) {
      issues.push({ severity: 'error', collection: 'families', documentId: '(missing)', message: 'Family missing stable id.' })
      continue
    }
    if (familyIds.has(id)) {
      issues.push({ severity: 'error', collection: 'families', documentId: id, message: 'Duplicate family id.' })
    }
    familyIds.add(id)
  }

  for (const member of c.members) {
    const id = typeof member.id === 'string' ? member.id : ''
    if (!id) {
      issues.push({ severity: 'error', collection: 'members', documentId: '(missing)', message: 'Member missing stable id.' })
      continue
    }
    if (memberIds.has(id)) {
      issues.push({ severity: 'error', collection: 'members', documentId: id, message: 'Duplicate member id.' })
    }
    memberIds.add(id)

    const familyId = typeof member.familyId === 'string' ? member.familyId : null
    if (familyId && !familyIds.has(familyId)) {
      issues.push({
        severity: 'error',
        collection: 'members',
        documentId: id,
        message: `Member references unknown familyId "${familyId}".`,
      })
    }
    if (member.status === 'inactive' && familyId) {
      issues.push({
        severity: 'error',
        collection: 'members',
        documentId: id,
        message: 'Inactive member still has an active familyId.',
      })
    }
  }

  for (const priv of c.memberPrivate) {
    const memberId = typeof priv.memberId === 'string' ? priv.memberId : ''
    if (!memberId || !memberIds.has(memberId)) {
      issues.push({
        severity: 'warning',
        collection: 'memberPrivate',
        documentId: memberId || '(missing)',
        message: 'Private contact record does not match an existing member.',
      })
    }
  }

  for (const assignment of c.familyParentAssignments) {
    const id = typeof assignment.id === 'string' ? assignment.id : '(missing)'
    const familyId = typeof assignment.familyId === 'string' ? assignment.familyId : ''
    if (!familyIds.has(familyId)) {
      issues.push({
        severity: 'error',
        collection: 'familyParentAssignments',
        documentId: id,
        message: `Parent assignment references unknown familyId "${familyId}".`,
      })
    }
    const memberId = typeof assignment.memberId === 'string' ? assignment.memberId : null
    if (memberId && !memberIds.has(memberId)) {
      issues.push({
        severity: 'error',
        collection: 'familyParentAssignments',
        documentId: id,
        message: `Parent assignment references unknown memberId "${memberId}".`,
      })
    }
  }

  for (const semester of c.semesters) {
    const id = typeof semester.id === 'string' ? semester.id : ''
    if (id) semesterIds.add(id)
  }

  for (const activity of c.activities) {
    const id = typeof activity.id === 'string' ? activity.id : '(missing)'
    const semesterId = typeof activity.semesterId === 'string' ? activity.semesterId : ''
    if (id !== '(missing)') activityIds.add(id)
    if (!semesterIds.has(semesterId)) {
      issues.push({
        severity: 'error',
        collection: 'activities',
        documentId: id,
        message: `Activity references unknown semesterId "${semesterId}".`,
      })
    }
  }

  for (const record of c.participationRecords) {
    const id = typeof record.id === 'string' ? record.id : '(missing)'
    const activityId = typeof record.activityId === 'string' ? record.activityId : ''
    const memberId = typeof record.memberId === 'string' ? record.memberId : ''
    if (!activityIds.has(activityId)) {
      issues.push({
        severity: 'error',
        collection: 'participationRecords',
        documentId: id,
        message: `Participation record references unknown activityId "${activityId}".`,
      })
    }
    if (!memberIds.has(memberId)) {
      issues.push({
        severity: 'error',
        collection: 'participationRecords',
        documentId: id,
        message: `Participation record references unknown memberId "${memberId}".`,
      })
    }
  }

  for (const tx of c.pointTransactions) {
    const id = typeof tx.id === 'string' ? tx.id : '(missing)'
    const semesterId = typeof tx.semesterId === 'string' ? tx.semesterId : ''
    if (!semesterIds.has(semesterId)) {
      issues.push({
        severity: 'error',
        collection: 'pointTransactions',
        documentId: id,
        message: `Point transaction references unknown semesterId "${semesterId}".`,
      })
    }
    const familyIdAtTime = typeof tx.familyIdAtTime === 'string' ? tx.familyIdAtTime : null
    if (familyIdAtTime && !familyIds.has(familyIdAtTime)) {
      issues.push({
        severity: 'error',
        collection: 'pointTransactions',
        documentId: id,
        message: `Point transaction references unknown familyIdAtTime "${familyIdAtTime}".`,
      })
    }
  }

  const hasErrors = issues.some((issue) => issue.severity === 'error')
  return {
    valid: !hasErrors,
    exportedAt: payload.exportedAt,
    exportedBy: payload.exportedBy,
    counts,
    issues,
  }
}
