/**
 * AMUECSF Love Sharing Department — Encrypted Backup CLI
 *
 * Encrypts a JSON department snapshot (or generates an encrypted synthetic test backup)
 * using AES-256-GCM + PBKDF2-SHA256 (210,000 iterations) and verifies its SHA-256 checksum.
 *
 * Usage:
 *   BACKUP_PASSPHRASE="your-strong-passphrase" npx tsx scripts/backup-firestore.ts --input ./snapshot.json --output ./backups/love-sharing-2026.lsbackup.enc
 *   BACKUP_PASSPHRASE="your-strong-passphrase" npx tsx scripts/backup-firestore.ts --synthetic --output ./backups/synthetic-test.lsbackup.enc
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import {
  encryptBackupPayload,
  verifyBackupIntegrity,
  type DepartmentBackupPayload,
} from '../src/data/backupCrypto.ts'
import { buildSyntheticDepartmentDataset } from '../src/data/syntheticSeed.ts'

function getArg(flag: string): string | undefined {
  const index = process.argv.indexOf(flag)
  return index >= 0 ? process.argv[index + 1] : undefined
}

async function main() {
  const passphrase = process.env.BACKUP_PASSPHRASE?.trim()
  if (!passphrase || passphrase.length < 12) {
    console.error('Error: Set BACKUP_PASSPHRASE env var with at least 12 characters.')
    process.exit(1)
  }

  const outputPath = getArg('--output')
  if (!outputPath) {
    console.error('Error: Specify --output <path.lsbackup.enc>.')
    process.exit(1)
  }

  const useSynthetic = process.argv.includes('--synthetic')
  const inputPath = getArg('--input')

  let payload: DepartmentBackupPayload
  if (useSynthetic) {
    const dataset = buildSyntheticDepartmentDataset()
    payload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      exportedBy: 'cli-synthetic-verification',
      projectId: 'emerald-sphere-cg33w',
      databaseId: 'ai-studio-amuecsfloveshari-f9b897be-3d74-4dc5-be6c-0b65baa37e28',
      collections: {
        ...dataset,
        users: [],
      },
    }
  } else if (inputPath) {
    payload = JSON.parse(readFileSync(resolve(inputPath), 'utf8')) as DepartmentBackupPayload
  } else {
    console.error('Error: Provide --input <snapshot.json> or --synthetic.')
    process.exit(1)
  }

  const report = verifyBackupIntegrity(payload)
  if (!report.valid) {
    console.error('Backup integrity check failed BEFORE encryption:')
    for (const issue of report.issues) {
      console.error(`  [${issue.severity.toUpperCase()}] ${issue.collection}/${issue.documentId}: ${issue.message}`)
    }
    process.exit(1)
  }

  const envelope = await encryptBackupPayload(payload, passphrase)
  const resolvedOut = resolve(outputPath)
  mkdirSync(dirname(resolvedOut), { recursive: true })
  writeFileSync(resolvedOut, JSON.stringify(envelope, null, 2), 'utf8')

  console.log(`Encrypted backup written to: ${resolvedOut}`)
  console.log(`Plaintext SHA-256: ${envelope.plaintextSha256Hex}`)
  console.log('Collection counts:', JSON.stringify(report.counts))
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
})
