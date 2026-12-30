import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SECURITY_ACCEPTANCE_MATRIX } from '../../firestore.rules.test'

const rulesPath = resolve(process.cwd(), 'firestore.rules')
const blueprintPath = resolve(process.cwd(), 'firebase-blueprint.json')

describe('Firestore Security Rules structural & schema alignment audit', () => {
  const rulesText = readFileSync(rulesPath, 'utf8')
  const blueprint = JSON.parse(readFileSync(blueprintPath, 'utf8')) as {
    firestore: Record<string, unknown>
  }

  it('starts with rules_version 2 and zero-trust default-deny catch-all', () => {
    expect(rulesText).toContain("rules_version = '2';")
    expect(rulesText).toContain('match /{document=**}')
    expect(rulesText).toContain('allow read, write: if false;')
  })

  it('defines explicit match blocks for all 39 paths in firebase-blueprint.json', () => {
    const blueprintPaths = Object.keys(blueprint.firestore)
    expect(blueprintPaths.length).toBe(39)
    for (const collectionPath of blueprintPaths) {
      const segments = collectionPath.split('/').filter(Boolean)
      const nestedLeafMatch =
        segments.length >= 4 ? `match /${segments.slice(-2).join('/')}` : null
      const matched =
        rulesText.includes(`match ${collectionPath}`) ||
        (nestedLeafMatch !== null && rulesText.includes(nestedLeafMatch))
      expect(matched, `Missing match block for ${collectionPath}`).toBe(true)
    }
    const momentsBlock = rulesText.slice(
      rulesText.indexOf('match /moments/{momentId}'),
      rulesText.indexOf('match /momentReports/{reportId}'),
    )
    expect(momentsBlock).toContain("existing().status == 'published'")
    expect(momentsBlock).toContain('isLeader()')
    expect(momentsBlock).not.toContain('phoneNumber')
    const portalBlock = rulesText.slice(rulesText.indexOf('match /memberPortals/{code}'))
    expect(portalBlock).toContain('allow list: if isLeader();')
    expect(portalBlock).not.toContain('phoneNumber')
    const bootstrapSnippet = rulesText.slice(
      rulesText.indexOf('match /system/bootstrap'),
      rulesText.indexOf('match /admins/{uid}'),
    )
    expect(bootstrapSnippet).toContain('allow update, delete: if false;')
  })

  it('strictly isolates memberPrivate to department leaders only', () => {
    const matchBlock = rulesText.slice(
      rulesText.indexOf('match /memberPrivate/{memberId}'),
      rulesText.indexOf('match /families/{familyId}'),
    )
    expect(matchBlock).toContain('allow get, list: if isLeader();')
    expect(matchBlock).toContain('allow create, update: if isLeader() && isValidMemberPrivate(memberId);')
    expect(matchBlock).not.toContain('isActiveAccount')
    expect(matchBlock).not.toContain('canAccessFamily')
  })

  it('enforces email_verified == true and no blanket authenticated reads', () => {
    expect(rulesText).toContain('request.auth.token.email_verified == true')
    expect(rulesText).not.toMatch(/allow\s+read\s*:\s*if\s+isSignedIn\(\)\s*;/)
    expect(rulesText).not.toMatch(/allow\s+read\s*:\s*if\s+request\.auth\s*!=\s*null\s*;/)
  })

  it('enforces append-only immutability on auditLogs, pointTransactions, and assignment history collections', () => {
    for (const collection of [
      'match /auditLogs/{logId}',
      'match /pointTransactions/{txId}',
      'match /memberAssignmentHistory/{entryId}',
      'match /parentAssignmentHistory/{entryId}',
    ]) {
      const start = rulesText.indexOf(collection)
      expect(start).toBeGreaterThan(-1)
      const snippet = rulesText.slice(start, start + 500)
      expect(snippet).toContain('allow update, delete: if false;')
    }
  })

  it('enforces server timestamps (request.time), hasOnly schema allowlists, and monotonic version checks', () => {
    expect(rulesText).toContain('d.keys().hasOnly(')
    expect(rulesText).toContain('request.time')
    expect(rulesText).toContain('d.version == existing().version + 1')
    expect(SECURITY_ACCEPTANCE_MATRIX.length).toBeGreaterThanOrEqual(15)
  })
})
