import { describe, expect, it } from 'vitest'
import {
  decryptBackupPayload,
  encryptBackupPayload,
  verifyBackupIntegrity,
  type DepartmentBackupPayload,
} from './backupCrypto'
import { buildSyntheticDepartmentDataset } from './syntheticSeed'

function makeSamplePayload(): DepartmentBackupPayload {
  const dataset = buildSyntheticDepartmentDataset()
  return {
    schemaVersion: 1,
    exportedAt: '2026-10-05T08:00:00.000Z',
    exportedBy: 'leader@synthetic.local',
    projectId: 'emerald-sphere-cg33w',
    databaseId: 'ai-studio-test',
    collections: {
      members: dataset.members,
      memberPrivate: dataset.memberPrivate,
      families: dataset.families,
      familyParentAssignments: dataset.familyParentAssignments,
      memberAssignmentHistory: dataset.memberAssignmentHistory,
      parentAssignmentHistory: dataset.parentAssignmentHistory,
      competitionPolicies: dataset.competitionPolicies,
      semesters: dataset.semesters,
      activities: dataset.activities,
      participationRecords: dataset.participationRecords,
      pointTransactions: dataset.pointTransactions,
      users: [],
      auditLogs: dataset.auditLogs,
    },
  }
}

describe('Encrypted backup round-trip and dry-run integrity verification', () => {
  it('encrypts with AES-256-GCM, decrypts cleanly, and passes dry-run verification', async () => {
    const payload = makeSamplePayload()
    const passphrase = 'ArbaMinch-LoveSharing-2026!'
    const envelope = await encryptBackupPayload(payload, passphrase)

    expect(envelope.cipher).toBe('AES-256-GCM')
    expect(envelope.ciphertextBase64).not.toContain('Abel Tesfaye')

    const restored = await decryptBackupPayload(envelope, passphrase)
    expect(restored.collections.members.length).toBe(100)
    expect(restored.collections.families.length).toBe(9)

    const report = verifyBackupIntegrity(restored)
    expect(report.valid).toBe(true)
    expect(report.issues.filter((i) => i.severity === 'error')).toHaveLength(0)
  })

  it('rejects wrong passphrases, short passphrases, and tampered ciphertext', async () => {
    const payload = makeSamplePayload()
    await expect(encryptBackupPayload(payload, 'short')).rejects.toThrow('at least 12 characters')

    const envelope = await encryptBackupPayload(payload, 'StrongPassphrase#2026')
    await expect(decryptBackupPayload(envelope, 'WrongPassphrase#2026')).rejects.toThrow('Unable to decrypt')

    const tampered = {
      ...envelope,
      plaintextSha256Hex: '0'.repeat(64),
    }
    await expect(decryptBackupPayload(tampered, 'StrongPassphrase#2026')).rejects.toThrow('checksum mismatch')
  })

  it('catches broken family references and inactive members with active families during dry-run', () => {
    const payload = makeSamplePayload()
    payload.collections.members.push({
      id: 'broken-member',
      fullName: 'Broken Reference',
      status: 'inactive',
      familyId: 'fam-does-not-exist',
    })

    const report = verifyBackupIntegrity(payload)
    expect(report.valid).toBe(false)
    expect(report.issues.some((i) => i.documentId === 'broken-member' && i.message.includes('unknown familyId'))).toBe(true)
    expect(report.issues.some((i) => i.documentId === 'broken-member' && i.message.includes('Inactive member'))).toBe(true)
  })
})
