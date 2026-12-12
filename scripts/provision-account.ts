/**
 * AMUECSF Love Sharing Department — Trusted Account Provisioning CLI
 *
 * Generates a cryptographically strong one-time invitation code and its SHA-256 hash
 * so department leaders can provision incoming leaders or members outside the browser,
 * or verify an invitation hash before writing to Firestore.
 *
 * Usage:
 *   npx tsx scripts/provision-account.ts --email student@example.com --role member --member-id syn-mem-001
 *   npx tsx scripts/provision-account.ts --email leader@example.com --role leader
 */

import { randomBytes, createHash } from 'node:crypto'

function getArg(flag: string): string | undefined {
  const index = process.argv.indexOf(flag)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const email = getArg('--email')?.trim().toLowerCase()
const role = getArg('--role')?.trim() as 'leader' | 'member' | undefined
const memberId = getArg('--member-id')?.trim() || null
const hours = Number(getArg('--expires-hours') ?? '24')

if (!email || !email.includes('@')) {
  console.error('Error: Provide a valid --email address.')
  process.exit(1)
}
if (role !== 'leader' && role !== 'member') {
  console.error('Error: Provide --role leader or --role member.')
  process.exit(1)
}
if (!Number.isFinite(hours) || hours < 1 || hours > 168) {
  console.error('Error: --expires-hours must be between 1 and 168.')
  process.exit(1)
}

const rawCode = `LS-${randomBytes(12).toString('base64url').toUpperCase()}`
const codeHash = createHash('sha256').update(rawCode).digest('hex')
const expiresAt = new Date(Date.now() + hours * 3600 * 1000).toISOString()

console.log('\n=== AMUECSF Love Sharing — One-Time Account Invitation ===')
console.log(`Target Email : ${email}`)
console.log(`Role         : ${role}`)
console.log(`Member ID    : ${memberId ?? '(none)'}`)
console.log(`Expires At   : ${expiresAt}`)
console.log('\n[Share ONCE securely with the recipient — never commit to Git]:')
console.log(`Invitation Code : ${rawCode}`)
console.log('\n[Firestore Document ID for /invitations/{codeHash}]:')
console.log(`Document ID     : ${codeHash}`)
console.log(
  '\nNote: Department leaders can also generate and store this invitation directly in-app under Continuity -> Access & Provisioning.\n',
)
