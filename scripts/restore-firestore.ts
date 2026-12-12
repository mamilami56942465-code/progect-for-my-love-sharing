/**
 * AMUECSF Love Sharing Department — Encrypted Backup Verification & Restore CLI
 *
 * Decrypts a .lsbackup.enc file using BACKUP_PASSPHRASE, validates its SHA-256 checksum
 * and relational integrity across all collections, and supports safe --dry-run inspection
 * or writing verified JSON output for controlled administrative restore.
 *
 * Usage:
 *   BACKUP_PASSPHRASE="your-strong-passphrase" npx tsx scripts/restore-firestore.ts --input ./backups/love-sharing-2026.lsbackup.enc --dry-run
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  decryptBackupPayload,
  verifyBackupIntegrity,
  type EncryptedBackupEnvelope,
} from '../src/data/backupCrypto.ts'

function getArg(flag: string): string | undefined {
  const index = process.argv.indexOf(flag)
  return index >= 0 ? process.argv[index + 1] : undefined
}

async function main() {
  const passphrase = process.env.BACKUP_PASSPHRASE?.trim()
  if (!passphrase) {
    console.error('Error: Set BACKUP_PASSPHRASE environment variable.')
    process.exit(1)
  }

  const inputPath = getArg('--input')
  if (!inputPath) {
    console.error('Error: Specify --input <file.lsbackup.enc>.')
    process.exit(1)
  }

  const isDryRun = process.argv.includes('--dry-run') || !getArg('--write-verified-json')
  const writeVerifiedJson = getArg('--write-verified-json')

  const raw = readFileSync(resolve(inputPath), 'utf8')
  const envelope = JSON.parse(raw) as EncryptedBackupEnvelope
  const payload = await decryptBackupPayload(envelope, passphrase)
  const report = verifyBackupIntegrity(payload)

  console.log('\n=== AMUECSF Love Sharing — Backup Verification Report ===')
  console.log(`Exported At : ${report.exportedAt}`)
  console.log(`Exported By : ${report.exportedBy}`)
  console.log(`Project ID  : ${payload.projectId}`)
  console.log(`Database ID : ${payload.databaseId}`)
  console.log(`Status      : ${report.valid ? 'VALID (PASS)' : 'INVALID (FAILED)'}`)
  console.log('Counts      :', JSON.stringify(report.counts, null, 2))

  if (report.issues.length > 0) {
    console.log('\nIssues found:')
    for (const issue of report.issues) {
      console.log(`  [${issue.severity.toUpperCase()}] ${issue.collection}/${issue.documentId}: ${issue.message}`)
    }
  }

  if (!report.valid) {
    process.exit(1)
  }

  if (isDryRun) {
    console.log('\nDry-run complete. No database records or files were modified.')
    return
  }

  if (writeVerifiedJson) {
    const outPath = resolve(writeVerifiedJson)
    writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8')
    console.log(`\nVerified snapshot written to ${outPath} (keep strictly outside Git and delete securely after restore).`)
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
})
