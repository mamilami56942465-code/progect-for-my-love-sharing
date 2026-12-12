# Permission Matrix — AMUECSF Love Sharing Department

All permissions below are enforced in `firestore.rules` at the database boundary. Hiding UI controls is never treated as security. Default rule across the entire database is **DENY**.

## Role Definitions

- **Unauthenticated:** `request.auth == null`
- **Pending / Revoked User:** Signed in to Firebase Auth, but `users/{uid}` is missing or `status != 'active'`.
- **Ordinary Member:** Active `users/{uid}` with `memberId != null`, `isLeader == false`, and `parentFamilyIds.size() == 0`.
- **Family Parent:** Active `users/{uid}` with `parentFamilyIds.size() > 0` and `isLeader == false` (may also have `memberId != null`, belonging to the same family, another family, or no family).
- **Department Leader:** Active `admins/{uid}` document OR verified bootstrapped owner email (`mamilami56942465@gmail.com` with `email_verified == true`).

## Collection-by-Collection Access Matrix

| Collection | Operation | Unauthenticated | Pending / Revoked | Ordinary Member | Family Parent | Department Leader | Database Enforcement Condition |
|---|---|---|---|---|---|---|---|
| `admins/{uid}` | get | Deny | Deny | Deny (own check only) | Deny (own check only) | Allow | Own doc `get` allowed for signed-in verified user to verify status; `list` leader-only. |
| `admins/{uid}` | create | Deny | Deny | Deny | Deny | Allow | Leader OR atomic verified leader invitation claim (`getAfter` invitation check) OR bootstrapped owner email. |
| `admins/{uid}` | update / delete | Deny | Deny | Deny | Deny | Allow (delete other) | Leaders may revoke other leaders; cannot self-escalate; cannot leave zero leaders (UI + transaction guard). |
| `users/{uid}` | get | Deny | Own doc only | Own doc only | Own doc only | Allow | `request.auth.uid == uid \|\| isLeader()` |
| `users/{uid}` | list | Deny | Deny | Deny | Deny | Allow | Full account directory is strictly leader-only. |
| `users/{uid}` | create | Deny | Own `pending` profile or valid invite claim | Deny | Deny | Allow | Self-create strictly forces `status == 'pending'`, `isLeader == false`, `memberId == null`, `memberFamilyId == null`, `parentFamilyIds == []` (unless claiming a valid leader-issued invitation or bootstrapped owner). |
| `users/{uid}` | update | Deny | Valid invite claim only | Deny | Deny | Allow | Ordinary users cannot modify `status`, `isLeader`, `memberId`, `memberFamilyId`, or `parentFamilyIds`. |
| `users/{uid}` | delete | Deny | Deny | Deny | Deny | Deny | Revoke via `status: 'revoked'`; never hard-delete. |
| `members/{memberId}` | get | Deny | Deny | Own record + active peers in `myMemberFamilyId` | Own record + active members in `myMemberFamilyId` or `myParentFamilyIds` | Allow | Contains NO private phone numbers. Unrelated families and inactive peers are denied. |
| `members/{memberId}` | list | Deny | Deny | Scoped to `myMemberFamilyId` (active only) | Scoped to `myMemberFamilyId` / `myParentFamilyIds` (active only) | Allow | Enforced via `resource.data` checks; unscoped full-directory queries are rejected by Firestore. |
| `members/{memberId}` | create / update | Deny | Deny | Deny | Deny | Allow | Validated by `isValidMember()`; version must increment monotonically; `createdAt` immutable. |
| `members/{memberId}` | delete | Deny | Deny | Deny | Deny | Deny | Members are inactivated, never permanently deleted. |
| `memberPrivate/{memberId}` | get / list / create / update / delete | Deny | Deny | **DENY** | **DENY** | Allow (get/list/create/update) | Strictly isolated private phone numbers. Non-leaders can never read or write. |
| `families/{familyId}` | get / list | Deny | Deny | Own active `myMemberFamilyId` only | Own active `myMemberFamilyId` + active `myParentFamilyIds` | Allow | Unrelated and archived families denied to non-leaders. |
| `families/{familyId}` | create / update | Deny | Deny | Deny | Deny | Allow | Validated by `isValidFamily()`; archiving allowed only when active relationships are resolved. |
| `families/{familyId}` | delete | Deny | Deny | Deny | Deny | Deny | Families are archived, never deleted. |
| `familyParentAssignments/{id}` | get / list | Deny | Deny | Current parents of `myMemberFamilyId` | Current parents of `myMemberFamilyId` & `myParentFamilyIds` (incl. co-parents) | Allow | Exposes `parentName` and `role` (`Mother`/`Father`) without exposing co-parents' own `member.familyId`. |
| `familyParentAssignments/{id}` | create / update | Deny | Deny | Deny | Deny | Allow | Validated by `isValidParentAssignment()`; ending preserves `assignedAt` and records `endedAt`/`endedBy`. |
| `familyParentAssignments/{id}` | delete | Deny | Deny | Deny | Deny | Deny | End assignment instead of deleting to preserve history. |
| `memberAssignmentHistory/{id}` | get / list | Deny | Deny | Own `memberId` only | Own `memberId` only | Allow | Append-only record of family transitions. |
| `memberAssignmentHistory/{id}` | create | Deny | Deny | Deny | Deny | Allow | Server timestamp `request.time` required. |
| `memberAssignmentHistory/{id}` | update / delete | Deny | Deny | Deny | Deny | **DENY** | Strictly immutable history. |
| `parentAssignmentHistory/{id}` | get / list | Deny | Deny | Deny | Deny | Allow | Leader continuity history. |
| `parentAssignmentHistory/{id}` | create | Deny | Deny | Deny | Deny | Allow | Server timestamp `request.time` required. |
| `parentAssignmentHistory/{id}` | update / delete | Deny | Deny | Deny | Deny | **DENY** | Strictly immutable history. |
| `competitionPolicies/{id}` | get / list | Deny | Deny | Approved policies only | Approved policies only | Allow | Leaders draft/approve policies; non-leaders see only approved policy. |
| `competitionPolicies/{id}` | create / update | Deny | Deny | Deny | Deny | Allow | Validated by `isValidCompetitionPolicy()`. |
| `competitionPolicies/{id}` | delete | Deny | Deny | Deny | Deny | Deny | Retire old policies instead of deleting. |
| `semesters/{id}` | get / list | Deny | Deny | Allow (active user) | Allow (active user) | Allow | Semester schedule and frozen approved snapshots (no PII). |
| `semesters/{id}` | create / update | Deny | Deny | Deny | Deny | Allow | Closed semesters cannot be reopened or have snapshots overwritten. |
| `semesters/{id}` | delete | Deny | Deny | Deny | Deny | Deny | Preserve semester history. |
| `activities/{id}` | get / list | Deny | Deny | Department-wide (`familyId == null`) + `myMemberFamilyId` | Department-wide + `myMemberFamilyId` + `myParentFamilyIds` | Allow | Unrelated family meetings are denied. |
| `activities/{id}` | create / update | Deny | Deny | Deny | Deny | Allow | Strict calendar date validation + valid category. |
| `activities/{id}` | delete | Deny | Deny | Deny | Deny | Deny | Preserve activity history. |
| `participationRecords/{id}` | get / list | Deny | Deny | Own `memberId` only | Own `memberId` only | Allow | Members never see other members' attendance/participation records. |
| `participationRecords/{id}` | create / update | Deny | Deny | Deny | Deny | Allow | Preserves `familyIdAtTime` and append-only `revisions` array. |
| `participationRecords/{id}` | delete | Deny | Deny | Deny | Deny | Deny | Correct via revision, never delete. |
| `pointTransactions/{id}` | get / list | Deny | Deny | Own `memberId` only | Own `memberId` only | Allow | Members never see peers' points. |
| `pointTransactions/{id}` | create | Deny | Deny | Deny | Deny | Allow | Server timestamp `request.time`, explicit `familyIdAtTime`, mandatory reason. |
| `pointTransactions/{id}` | update / delete | Deny | Deny | Deny | Deny | **DENY** | Strictly append-only ledger; corrections use reversal/adjustment transactions. |
| `invitations/{codeHash}` | get | Deny | Matching verified `targetEmail` only | Matching verified `targetEmail` only | Matching verified `targetEmail` only | Allow | Allows invited user to verify & claim their own exact one-time code. |
| `invitations/{codeHash}` | list / create | Deny | Deny | Deny | Deny | Allow | Leaders manage invitations. |
| `invitations/{codeHash}` | update | Deny | Claim own pending invite only | Deny | Deny | Allow (revoke) | Claiming strictly sets `status = 'claimed'`, `claimedByUid == request.auth.uid`, `claimedAt == request.time`. |
| `invitations/{codeHash}` | delete | Deny | Deny | Deny | Deny | Deny | Retain invitation audit trail. |
| `auditLogs/{id}` | get / list / create | Deny | Deny | Deny | Deny | Allow | Leader-only; `actorUid == request.auth.uid` and `createdAt == request.time` on create. |
| `auditLogs/{id}` | update / delete | Deny | Deny | Deny | Deny | **DENY** | Strictly immutable; leaders cannot erase audit history. |
