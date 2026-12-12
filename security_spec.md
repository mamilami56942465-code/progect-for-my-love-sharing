# Security Specification — Payload-First Security TDD

## 1. Core Data Invariants

1. **Zero-Trust Default Deny:** Unauthenticated users and pending/revoked accounts cannot read or write any department collection.
2. **No Self-Escalation:** No non-leader can set `isLeader: true`, change their own `status` to `active`, alter `memberId` / `memberFamilyId` / `parentFamilyIds`, or write to `admins/{uid}` (except via a leader-issued, unexpired, email-verified, atomic invitation claim).
3. **Strict PII Isolation:** `memberPrivate/{memberId}` (phone numbers) is readable and writable **only** by verified department leaders. Ordinary members and family parents are strictly denied.
4. **Scoped Family Reads:**
   - Ordinary members can read only their own `members/{memberId}`, active peers in their `memberFamilyId`, their own `families/{memberFamilyId}`, current `familyParentAssignments` for their family, and their own `participationRecords` / `pointTransactions`.
   - Family parents can read only the families in their `parentFamilyIds` (plus their own `memberFamilyId` if assigned), active members of those families, and co-parents of those families via `familyParentAssignments`. They cannot read unrelated families, the full directory, or co-parents' own `members` documents.
5. **Append-Only Historical Integrity:** `auditLogs`, `memberAssignmentHistory`, `parentAssignmentHistory`, and `pointTransactions` reject all `update` and `delete` operations—even by department leaders.
6. **Temporal Integrity & Concurrency:** Server timestamps (`request.time`) are enforced on creates/updates; `createdAt` and `id` are immutable; `members` and `families` require monotonic `version` increments (`incoming.version == existing.version + 1`).
7. **Schema & Size Hardening:** Every document creation and update passes a dedicated `isValid*` helper enforcing exact keys (`hasOnly`), types, regex IDs (`^[a-zA-Z0-9_-]+$`), and string/array bounds.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Unauthenticated Directory Read:** Unauthenticated `get`/`list` on `/members`, `/families`, `/memberPrivate`, `/activities`, `/pointTransactions`.
2. **Self-Promotion on Profile Create:** Signed-in unapproved user attempts `create` on `/users/{ownUid}` with `{ isLeader: true, status: 'active' }`.
3. **Self-Linking Member Record on Update:** Ordinary member attempts `update` on `/users/{ownUid}` changing `memberId` or `parentFamilyIds: ['family-2']`.
4. **Email Spoofing Admin Bypass:** Unverified email (`email_verified: false`) matching the bootstrapped owner email attempts to read `/members` or create `/admins/{uid}`.
5. **PII Leak Attack (Parent / Member):** Active family parent or ordinary member attempts `get` on `/memberPrivate/{memberId}` (even for a member in their own family).
6. **Cross-Family Horizontal Read (Parent):** Parent assigned ONLY to `family-a` attempts `get` on `/families/family-b` or `/members/member-in-family-b`.
7. **Unscoped Directory Scraping (Member / Parent):** Ordinary member or family parent attempts unscoped `list` on `/members` or `/families` without matching scope.
8. **Shadow Field Injection:** Leader attempts `create` or `update` on `/members/{id}` including an unexpected ghost field `spiritualScore: 99` (blocked by `hasOnly`).
9. **Value Poisoning / Oversized Payload:** Leader attempts `update` on `/members/{id}` with a 5,000-character `fullName` or malformed document ID containing spaces/slashes.
10. **Audit Log Tampering / Deletion:** Department leader attempts `update` or `delete` on `/auditLogs/{logId}` or `/pointTransactions/{txId}`.
11. **Member Self-Point Grant & Self-Reassignment:** Ordinary member attempts `create` on `/pointTransactions/{txId}` or `update` on `/members/{ownMemberId}` changing `familyId`.
12. **Forged Invitation Claim / Timestamp Backdating:** Unapproved user attempts to claim an invitation issued for a different email address, or claims without atomically updating `invitations/{codeHash}` to `'claimed'`, or submits a backdated client timestamp instead of `request.time`.

All 12 payloads + full positive/negative role acceptance scenarios are verified in `firestore.rules.test.ts` and audited with `@firebase/eslint-plugin-security-rules`.
