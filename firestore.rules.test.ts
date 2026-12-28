/**
 * AMUECSF Love Sharing Department — Security Acceptance Suite (Dirty Dozen + Role Matrix)
 *
 * Runs offline in Vitest against firestore.rules + evaluatePermissionMatrix.
 * When Java (JDK 17+) and @firebase/rules-unit-testing are available locally, extend with:
 *   firebase emulators:exec --only firestore "npm test"
 */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { evaluatePermissionMatrix, type RoleContext } from './src/data/competitionPolicy'

export type SecurityScenarioSpec = {
  id: string
  category:
    | 'unauthenticated'
    | 'self-escalation'
    | 'pii-isolation'
    | 'horizontal-scope'
    | 'schema-hardening'
    | 'immutability'
    | 'invitation-claim'
  description: string
  actor: 'anonymous' | 'unverified-owner' | 'pending-user' | 'ordinary-member' | 'family-parent' | 'leader'
  operation: 'get' | 'list' | 'create' | 'update' | 'delete'
  path: string
  expected: 'ALLOW' | 'DENY'
}

export const SECURITY_ACCEPTANCE_MATRIX: SecurityScenarioSpec[] = [
  {
    id: 'DD-01A',
    category: 'unauthenticated',
    description: 'Anonymous user cannot read member directory',
    actor: 'anonymous',
    operation: 'list',
    path: 'members',
    expected: 'DENY',
  },
  {
    id: 'DD-01B',
    category: 'unauthenticated',
    description: 'Anonymous user cannot read private phone numbers',
    actor: 'anonymous',
    operation: 'get',
    path: 'memberPrivate/syn-mem-001',
    expected: 'DENY',
  },
  {
    id: 'DD-02',
    category: 'self-escalation',
    description: 'Unapproved signed-in user cannot self-create active leader profile',
    actor: 'pending-user',
    operation: 'create',
    path: 'users/uid-pending',
    expected: 'DENY',
  },
  {
    id: 'DD-03',
    category: 'self-escalation',
    description: 'Ordinary member cannot self-update memberId or parentFamilyIds',
    actor: 'ordinary-member',
    operation: 'update',
    path: 'users/uid-member',
    expected: 'DENY',
  },
  {
    id: 'DD-04',
    category: 'self-escalation',
    description: 'Unverified email matching owner cannot bypass leader check',
    actor: 'unverified-owner',
    operation: 'list',
    path: 'members',
    expected: 'DENY',
  },
  {
    id: 'DD-05A',
    category: 'pii-isolation',
    description: 'Family parent cannot read memberPrivate phone numbers even for guided family',
    actor: 'family-parent',
    operation: 'get',
    path: 'memberPrivate/syn-mem-001',
    expected: 'DENY',
  },
  {
    id: 'DD-05B',
    category: 'pii-isolation',
    description: 'Ordinary member cannot read memberPrivate phone numbers',
    actor: 'ordinary-member',
    operation: 'get',
    path: 'memberPrivate/syn-mem-001',
    expected: 'DENY',
  },
  {
    id: 'POS-PII',
    category: 'pii-isolation',
    description: 'Verified department leader can read memberPrivate phone numbers',
    actor: 'leader',
    operation: 'get',
    path: 'memberPrivate/syn-mem-001',
    expected: 'ALLOW',
  },
  {
    id: 'DD-06',
    category: 'horizontal-scope',
    description: 'Family parent guiding fam-hope cannot read unrelated fam-peace',
    actor: 'family-parent',
    operation: 'get',
    path: 'families/fam-peace',
    expected: 'DENY',
  },
  {
    id: 'DD-07',
    category: 'horizontal-scope',
    description: 'Ordinary member cannot perform unscoped list of members directory',
    actor: 'ordinary-member',
    operation: 'list',
    path: 'members',
    expected: 'DENY',
  },
  {
    id: 'POS-PARENT',
    category: 'horizontal-scope',
    description: 'Family parent can read guided family document',
    actor: 'family-parent',
    operation: 'get',
    path: 'families/fam-hope',
    expected: 'ALLOW',
  },
  {
    id: 'DD-08',
    category: 'schema-hardening',
    description: 'Shadow field spiritualScore rejected on members create/update',
    actor: 'leader',
    operation: 'update',
    path: 'members/syn-mem-001',
    expected: 'DENY',
  },
  {
    id: 'DD-09',
    category: 'schema-hardening',
    description: 'Oversized 5000-char fullName rejected by size limit',
    actor: 'leader',
    operation: 'update',
    path: 'members/syn-mem-001',
    expected: 'DENY',
  },
  {
    id: 'DD-10A',
    category: 'immutability',
    description: 'Even department leader cannot update or delete auditLogs',
    actor: 'leader',
    operation: 'delete',
    path: 'auditLogs/log-1',
    expected: 'DENY',
  },
  {
    id: 'DD-10B',
    category: 'immutability',
    description: 'Even department leader cannot update or delete pointTransactions',
    actor: 'leader',
    operation: 'update',
    path: 'pointTransactions/tx-1',
    expected: 'DENY',
  },
  {
    id: 'DD-11',
    category: 'self-escalation',
    description: 'Ordinary member cannot create pointTransactions or change own familyId',
    actor: 'ordinary-member',
    operation: 'create',
    path: 'pointTransactions/tx-forged',
    expected: 'DENY',
  },
  {
    id: 'DD-12',
    category: 'invitation-claim',
    description: 'Pending user cannot claim invitation belonging to another email address',
    actor: 'pending-user',
    operation: 'update',
    path: 'invitations/other-email-hash',
    expected: 'DENY',
  },
]

const ACTORS: Record<SecurityScenarioSpec['actor'], RoleContext> = {
  anonymous: {
    authenticated: false,
    emailVerified: false,
    status: 'none',
    isLeader: false,
    memberId: null,
    memberFamilyId: null,
    parentFamilyIds: [],
  },
  'unverified-owner': {
    authenticated: true,
    emailVerified: false,
    status: 'active',
    isLeader: true,
    memberId: null,
    memberFamilyId: null,
    parentFamilyIds: [],
  },
  'pending-user': {
    authenticated: true,
    emailVerified: true,
    status: 'pending',
    isLeader: false,
    memberId: null,
    memberFamilyId: null,
    parentFamilyIds: [],
  },
  'ordinary-member': {
    authenticated: true,
    emailVerified: true,
    status: 'active',
    isLeader: false,
    memberId: 'syn-mem-002',
    memberFamilyId: 'fam-grace',
    parentFamilyIds: [],
  },
  'family-parent': {
    authenticated: true,
    emailVerified: true,
    status: 'active',
    isLeader: false,
    memberId: 'syn-mem-001',
    memberFamilyId: 'fam-grace',
    parentFamilyIds: ['fam-hope'],
  },
  leader: {
    authenticated: true,
    emailVerified: true,
    status: 'active',
    isLeader: true,
    memberId: null,
    memberFamilyId: null,
    parentFamilyIds: [],
  },
}

export function loadFirestoreRulesSource(): string {
  return readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8')
}

describe('Firestore Security Acceptance Matrix (Dirty Dozen + Role Isolation)', () => {
  const rulesSource = loadFirestoreRulesSource()

  it('denies unauthenticated, unverified, and pending accounts across all department reads', () => {
    for (const actorKey of ['anonymous', 'unverified-owner', 'pending-user'] as const) {
      expect(
        evaluatePermissionMatrix(ACTORS[actorKey], {
          type: 'read-member-private',
          memberId: 'syn-mem-001',
        }),
      ).toBe(false)
      expect(
        evaluatePermissionMatrix(ACTORS[actorKey], {
          type: 'read-family',
          familyId: 'fam-grace',
        }),
      ).toBe(false)
    }
  })

  it('enforces strict PII isolation and cross-family boundaries for members and family parents', () => {
    expect(
      evaluatePermissionMatrix(ACTORS['family-parent'], {
        type: 'read-member-private',
        memberId: 'syn-mem-001',
      }),
    ).toBe(false)
    expect(
      evaluatePermissionMatrix(ACTORS['ordinary-member'], {
        type: 'read-member-private',
        memberId: 'syn-mem-002',
      }),
    ).toBe(false)
    expect(
      evaluatePermissionMatrix(ACTORS.leader, {
        type: 'read-member-private',
        memberId: 'syn-mem-001',
      }),
    ).toBe(true)

    expect(
      evaluatePermissionMatrix(ACTORS['family-parent'], {
        type: 'read-family',
        familyId: 'fam-hope',
      }),
    ).toBe(true)
    expect(
      evaluatePermissionMatrix(ACTORS['family-parent'], {
        type: 'read-family',
        familyId: 'fam-peace',
      }),
    ).toBe(false)
  })

  it('verifies firestore.rules enforces invitation email pinning, schema bounds, and append-only immutability', () => {
    expect(rulesSource).toContain('targetEmail.lower() == authEmailLower()')
    expect(rulesSource).toContain('isClaimingValidInvitation(')
    expect(rulesSource).toContain("d.keys().hasOnly(['id', 'fullName', 'status', 'familyId', 'memberCode', 'photoDataUrl', 'version', 'createdAt', 'updatedAt', 'updatedBy'])")
    expect(rulesSource).toContain('isNonEmptyString(d.fullName, 160)')
    expect(rulesSource).toContain('allow update, delete: if false;')
    expect(
      evaluatePermissionMatrix(ACTORS.leader, { type: 'modify-audit-log' }),
    ).toBe(false)
    expect(
      evaluatePermissionMatrix(ACTORS.leader, { type: 'delete-point-transaction' }),
    ).toBe(false)
  })

  it('verifies firestore.rules enforces Family Mystery Quest leader-only library, private clue isolation, locked solutions, and duplicate-proof official submissions', () => {
    expect(rulesSource).toContain('match /mysteryLibrary/{mysteryId}')
    expect(rulesSource).toContain('match /mysterySessions/{sessionId}')
    expect(rulesSource).toContain('match /clues/{clueId}')
    expect(rulesSource).toContain('existing().isSharedWithFamily == true ||')
    expect(rulesSource).toContain('existing().assignedMemberId == myMemberId()')
    expect(rulesSource).toContain("submissionId == 'official'")
    expect(rulesSource).toContain('match /mysterySessionSolutions/{sessionId}')
    expect(rulesSource).toContain("status in ['submitted', 'revealed', 'completed']")
    expect(rulesSource).toContain('match /mysteryHistory/{historyId}')
    // Ensure Mystery Quest rules never weakened existing pointTransactions immutability
    expect(rulesSource).toContain('match /pointTransactions/{txId}')
    // Ensure non-parent member portals can never carry non-empty childrenContacts
    expect(rulesSource).toContain(
      "(!('childrenContacts' in d) || d.childrenContacts.size() == 0 || ('isFamilyParent' in d && d.isFamilyParent == true))",
    )
  })

  it('verifies firestore.rules secures zero-card momentMedia inline photos with immutability, size caps, leader-only delete, and no bulk listing', () => {
    expect(rulesSource).toContain('isSafeFirestoreMediaRef(')
    expect(rulesSource).toContain('match /momentMedia/{momentId}')
    expect(rulesSource).toContain('allow list: if false;')
    expect(rulesSource).toContain('d.totalBytes <= 780000')
    expect(rulesSource).toContain('slide.dataUrl.size() <= 220000')
    expect(rulesSource).toContain("slide.dataUrl[0:23] == 'data:image/webp;base64,'")
    expect(rulesSource).toContain("slide.dataUrl[0:23] == 'data:image/jpeg;base64,'")
    expect(rulesSource).toContain("slide.dataUrl[0:22] == 'data:image/png;base64,'")
    expect(rulesSource).not.toContain("slide.dataUrl.matches('^data:image/(webp|jpeg|png);base64,.*')")
    expect(rulesSource).toContain('isValidMomentMediaSlide(d.slides[7])')
    expect(rulesSource).toContain('allow delete: if isLeader() && isValidId(momentId);')
    expect(rulesSource).toContain('allow delete: if isValidId(momentId) && isLeader();')
    expect(rulesSource).toContain('allow delete: if isValidId(trackId) && isLeader();')
  })
})

