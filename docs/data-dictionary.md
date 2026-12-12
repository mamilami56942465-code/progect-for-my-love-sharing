# Data Dictionary — AMUECSF Love Sharing Department

All timestamps are stored as Firestore server timestamps (`Timestamp`, UTC) and displayed in the **`Africa/Addis_Ababa`** (`UTC+3`) timezone. All IDs are stable, opaque identifiers matching `^[a-zA-Z0-9_-]{1,128}$`—names and emails are never used as foreign keys.

## 1. `admins/{uid}`
Authoritative department-leader access markers.
- `uid` (`string`, 1–128): Firebase Auth UID matching the document ID.
- `email` (`string`, 3–320): Verified leader email address (lowercase).
- `grantedAt` (`timestamp`, immutable): Server timestamp when leader authority was granted.
- `grantedBy` (`string`, 1–128): UID of granting leader or `'bootstrap'`.

## 2. `users/{uid}`
Trusted authentication-to-department mapping.
- `uid` (`string`, 1–128): Firebase Auth UID matching the document ID.
- `email` (`string`, 3–320): Lowercase email address.
- `displayName` (`string`, 1–160): Account display name.
- `status` (`enum`): `'pending' | 'active' | 'suspended' | 'revoked'`.
- `isLeader` (`boolean`): Explicit department-leader flag (verified alongside `admins/{uid}`).
- `memberId` (`string | null`): Linked stable `members/{memberId}` ID (null for leader-only or parent-only accounts).
- `memberFamilyId` (`string | null`): Authoritatively synced current family ID of linked member (null if unassigned or inactive).
- `parentFamilyIds` (`string[]`, max 10 items): Authoritatively synced list of active family IDs this user currently guides as a parent.
- `createdAt` (`timestamp`, immutable): Server creation timestamp.
- `updatedAt` (`timestamp`): Server last-updated timestamp.

## 3. `members/{memberId}`
Non-private core member record. **Contains no phone number, birth date, address, medical info, or spiritual evaluation.**
- `id` (`string`, 1–128): Stable member identifier (matches document ID).
- `fullName` (`string`, 1–160): Trimmed member display name.
- `status` (`enum`): `'active' | 'inactive'`.
- `familyId` (`string | null`): Single canonical source of truth for current family membership (`null` = unassigned; always `null` when `status == 'inactive'`).
- `version` (`integer`, >= 1): Monotonically incremented optimistic-concurrency version counter.
- `createdAt` (`timestamp`, immutable): Server creation timestamp.
- `updatedAt` (`timestamp`): Server update timestamp.
- `updatedBy` (`string`, 1–128): UID of leader who performed the last change.

## 4. `memberPrivate/{memberId}`
Strictly isolated leader-only private contact data.
- `memberId` (`string`, 1–128): Matches `members/{memberId}` document ID.
- `phoneNumber` (`string | null`, max 40): Optional phone number stored as entered (never coerced to a guessed country code).
- `updatedAt` (`timestamp`): Server update timestamp.
- `updatedBy` (`string`, 1–128): Leader UID.

## 5. `families/{familyId}`
Fellowship family record. Current member roster is **derived** from `members` where `familyId == family.id && status == 'active'`.
- `id` (`string`, 1–128): Stable family identifier.
- `name` (`string`, 1–160): Non-blank family name.
- `status` (`enum`): `'active' | 'archived'`. Archiving is permitted only when zero active members and zero current parent assignments reference this family.
- `version` (`integer`, >= 1): Optimistic-concurrency version counter.
- `createdAt` (`timestamp`, immutable): Server creation timestamp.
- `updatedAt` (`timestamp`): Server update timestamp.
- `updatedBy` (`string`, 1–128): Leader UID.

## 6. `familyParentAssignments/{assignmentId}`
Separate family-parent relationship, independent of `Member.familyId`.
- `id` (`string`, 1–128): Stable assignment ID.
- `familyId` (`string`, 1–128): Target family ID.
- `memberId` (`string | null`): Linked member ID (optional to allow future parent-only accounts).
- `parentUserId` (`string | null`): Linked `users/{uid}` if the parent has an active account.
- `parentName` (`string`, 1–160): Non-private display name so family members and co-parents can see the parent's name without reading the parent's own `members` document.
- `role` (`enum`): `'mother' | 'father'` (explicitly selected by department leaders).
- `status` (`enum`): `'current' | 'ended'`.
- `assignedAt` (`timestamp`, immutable): Server assignment timestamp.
- `assignedBy` (`string`, 1–128): Leader UID.
- `endedAt` (`timestamp | null`): Server end timestamp (`null` while current).
- `endedBy` (`string | null`): Leader UID who ended the assignment (`null` while current).

## 7. `memberAssignmentHistory/{entryId}` (Immutable, Append-Only)
- `id` (`string`, 1–128)
- `memberId` (`string`, 1–128)
- `previousFamilyId` (`string | null`)
- `newFamilyId` (`string | null`)
- `previousFamilyName` (`string | null`, max 160)
- `newFamilyName` (`string | null`, max 160)
- `changedAt` (`timestamp`): Server timestamp.
- `changedBy` (`string`, 1–128): Leader UID.
- `changedByName` (`string`, 1–160): Leader display name/email.

## 8. `parentAssignmentHistory/{entryId}` (Immutable, Append-Only)
- `id` (`string`, 1–128)
- `assignmentId` (`string`, 1–128)
- `familyId` (`string`, 1–128)
- `familyName` (`string`, 1–160)
- `memberId` (`string | null`)
- `parentName` (`string`, 1–160)
- `action` (`enum`): `'assigned' | 'ended'`
- `role` (`enum`): `'mother' | 'father'`
- `changedAt` (`timestamp`): Server timestamp.
- `changedBy` (`string`, 1–128): Leader UID.
- `changedByName` (`string`, 1–160): Leader display name/email.

## 9. `competitionPolicies/{policyId}`
Versioned, leader-approved scoring configuration. No scoring or ranking runs unless an `'approved'` policy exists.
- `id` (`string`, 1–128)
- `version` (`integer`, >= 1)
- `name` (`string`, 1–160)
- `status` (`enum`): `'draft' | 'approved' | 'retired'`
- `startingPoints` (`integer`, 0–1000): Leader-configured opening grant (default `0` until approved).
- `comparisonMethod` (`enum`): `'per-eligible-member-average' | 'participation-rate-weighted' | 'unconfigured'`
- `pointsByStatus` (`object`): Integer weights per participation status (`participated`, `participated-on-time`, `participated-late`, `excused`, `did-not-participate`).
- `allowManualAdjustments` (`boolean`): Whether leader-recorded service/teamwork adjustments are enabled.
- `notes` (`string`, max 1000): Documented rationale and recognition guidelines.
- `approvedBy` (`string | null`)
- `approvedAt` (`timestamp | null`)
- `createdAt` (`timestamp`, immutable)
- `updatedAt` (`timestamp`)

## 10. `semesters/{semesterId}`
- `id` (`string`, 1–128)
- `name` (`string`, 1–160)
- `startDate` (`string`, strict `YYYY-MM-DD`)
- `endDate` (`string | null`, strict `YYYY-MM-DD`)
- `status` (`enum`): `'active' | 'closed'`
- `policyId` (`string | null`): Locked competition policy ID (null if competition was not configured).
- `policyVersion` (`integer | null`): Locked policy version.
- `policySnapshot` (`object | null`): Immutable copy of the approved policy active when the semester started.
- `startedAt` (`timestamp`, immutable)
- `closedAt` (`timestamp | null`)
- `finalFamilySnapshots` (`object | null`): Frozen final semester results by family ID when closed under an approved policy.
- `recognitionRecords` (`array`, max 25 items): Approved semester recognition/award notes.
- `createdBy` (`string`, 1–128)

## 11. `activities/{activityId}`
- `id` (`string`, 1–128)
- `name` (`string`, 1–160)
- `category` (`enum`): `'department-program' | 'family-meeting' | 'service-teamwork' | 'good-deeds'`
- `date` (`string`, strict valid calendar `YYYY-MM-DD`; impossible dates such as `2026-02-31` rejected)
- `time` (`string | null`, max 20, e.g. `'16:00'`)
- `semesterId` (`string`, 1–128)
- `familyId` (`string | null`): Null for department-wide activities; active family ID for family-specific meetings.
- `participationRequirement` (`enum`): `'optional' | 'expected'`
- `createdAt` (`timestamp`, immutable)
- `createdBy` (`string`, 1–128)

## 12. `participationRecords/{recordId}`
- `id` (`string`, 1–128): Deterministic `{activityId}__{memberId}` or stable UUID.
- `activityId` (`string`, 1–128)
- `semesterId` (`string`, 1–128)
- `memberId` (`string`, 1–128)
- `memberName` (`string`, 1–160)
- `familyIdAtTime` (`string | null`): **Explicit historical family attribution** captured at participation time.
- `status` (`enum`): `'not-recorded' | 'participated' | 'participated-on-time' | 'participated-late' | 'excused' | 'did-not-participate'`
- `recordedAt` (`timestamp`)
- `recordedBy` (`string`, 1–128)
- `recordedByName` (`string`, 1–160)
- `revisions` (`array`, max 50 items): Append-only correction log `{ fromStatus, toStatus, correctedAt, correctedBy, correctedByName, note }`.

## 13. `pointTransactions/{txId}` (Immutable, Append-Only)
- `id` (`string`, 1–128)
- `semesterId` (`string`, 1–128)
- `policyVersion` (`integer | null`)
- `activityId` (`string | null`)
- `participationId` (`string | null`)
- `category` (`string`, 1–80)
- `memberId` (`string | null`)
- `familyIdAtTime` (`string | null`): **Explicit historical family attribution** so later transfers never alter past family totals.
- `amount` (`integer`, -1000..1000, non-zero)
- `source` (`enum`): `'policy-opening' | 'participation' | 'service-contribution' | 'team-contribution' | 'leader-adjustment' | 'reversal'`
- `reversesTransactionId` (`string | null`): References prior transaction when recording a correction/reversal.
- `reason` (`string`, 1–400): Required human-readable explanation.
- `recordedAt` (`timestamp`): Server timestamp.
- `recordedBy` (`string`, 1–128)
- `recordedByName` (`string`, 1–160)

## 14. `invitations/{codeHash}`
- `id` (`string`, 64-char SHA-256 hex of one-time code)
- `targetEmail` (`string`, 3–320, lowercase)
- `role` (`enum`): `'leader' | 'member'`
- `memberId` (`string | null`)
- `status` (`enum`): `'pending' | 'claimed' | 'revoked'`
- `expiresAt` (`timestamp`): 24 hours after creation.
- `createdAt` (`timestamp`, immutable)
- `createdBy` (`string`, 1–128)
- `claimedByUid` (`string | null`)
- `claimedAt` (`timestamp | null`)

## 15. `auditLogs/{logId}` (Immutable, Append-Only)
- `id` (`string`, 1–128)
- `actorUid` (`string`, 1–128)
- `actorEmail` (`string`, 3–320)
- `action` (`string`, 1–100)
- `targetCollection` (`string`, 1–80)
- `targetId` (`string`, 1–128)
- `summary` (`string`, 1–400): Human-readable description (never includes private phone numbers).
- `createdAt` (`timestamp`): Server timestamp.
