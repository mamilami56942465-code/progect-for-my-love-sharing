# Architecture Specification — AMUECSF Love Sharing Department

## 1. Architectural Overview

Love Sharing is a single responsive web application backed by **Firebase Authentication** and **Cloud Firestore**, designed for zero-cost operation on the **Firebase Spark plan** while enforcing strict role-based and family-scoped data isolation at the database layer.

> **Decision on Legacy PostgreSQL Prototype:** The repository previously contained an undeployed local Node.js + PostgreSQL prototype (`server/index.ts`, `database/schema.sql`) storing the entire department in a single JSONB row (`app_state.singleton`) and targeting Render's 30-day expiring free PostgreSQL database with no backups. Per the project brief, this release establishes **Firebase (Authentication + Cloud Firestore + Firestore Security Rules + Firebase Hosting)** as the single authoritative backend, avoiding mixed backends and eliminating `localStorage` as an authoritative store.

## 2. Frontend Architecture

- **Framework:** React 19 + TypeScript (strict mode) + Vite 8.
- **Modular Structure:**
  - `src/firebase/config.ts` — Firebase app, Auth, and Firestore initialization from `firebase-applet-config.json`, plus startup `testConnection()` check.
  - `src/firebase/errorHandler.ts` — Structured `OperationType` / `FirestoreErrorInfo` error reporting and React `ErrorBoundary`.
  - `src/firebase/authContext.tsx` — Authentication state, trusted `users/{uid}` profile loading, access-pending state, and atomic one-time invitation claiming.
  - `src/firebase/repository.ts` — Role-scoped Firestore queries, atomic transactions/batches, optimistic concurrency (`version` increments), payload sanitization, and audit logging.
  - `src/data/` — Pure, framework-independent domain rules (`memberModel.ts`, `familyModel.ts`, `participationModel.ts`, `competitionPolicy.ts`, `dateUtils.ts`, `backupCrypto.ts`, `syntheticSeed.ts`) with fast unit tests.
  - `src/components/` — Focused, accessible UI views separated by responsibility:
    - `AuthScreen.tsx` (Sign-in, password reset, access-pending & invitation claim)
    - `LeaderShell.tsx` + `LeaderOverviewView.tsx`, `LeaderMembersView.tsx`, `LeaderFamiliesView.tsx`, `LeaderActivitiesView.tsx`, `LeaderContinuityView.tsx`
    - `ParentWorkspaceView.tsx` (Read-only family-parent experience)
    - `MemberWorkspaceView.tsx` (Personal profile + my family + guided families when also a parent)
    - `AccessibleDialog.tsx` (Focus-trapped, Escape-closable dialog replacing browser `confirm`/`alert`)
- **Responsive Design:** Tested at `320px`, `360px`, `390px`, `768px`, `1280px`, and `1440px`. Zero horizontal overflow, visible focus rings, WCAG AA contrast, and `Africa/Addis_Ababa` display formatting.
- **PWA / Offline Safety:** Service worker (`public/sw.js`) caches static shell assets only and never permits unverified offline writes to shared data.

## 3. Backend & Database Architecture

- **Firebase Project:** Provisioned via AI Studio (`emerald-sphere-cg33w`), Firestore database ID `ai-studio-amuecsfloveshari-f9b897be-3d74-4dc5-be6c-0b65baa37e28`, targeting region `africa-south1` (Johannesburg, South Africa).
- **Database Model (Cloud Firestore):**
  - `admins/{uid}` — Trusted department-leader markers.
  - `users/{uid}` — Trusted Auth UID -> `{ status, isLeader, memberId, memberFamilyId, parentFamilyIds }` mapping.
  - `members/{memberId}` — Non-private core member records (`id`, `fullName`, `status`, `familyId`, `version`, timestamps).
  - `memberPrivate/{memberId}` — Leader-only isolated PII (`phoneNumber`).
  - `families/{familyId}` — Family records (`id`, `name`, `status`, `version`, timestamps).
  - `familyParentAssignments/{assignmentId}` — Independent parent-responsibility relationships (`familyId`, `memberId`, `parentUserId`, `parentName`, `role: 'mother' | 'father'`, `status: 'current' | 'ended'`).
  - `memberAssignmentHistory/{entryId}` — Append-only family assignment history.
  - `parentAssignmentHistory/{entryId}` — Append-only parent responsibility history.
  - `competitionPolicies/{policyId}` — Leader-configurable, versioned scoring policies (`draft` / `approved` / `retired`).
  - `semesters/{semesterId}` — Semesters with locked policy version snapshots and frozen final family snapshots.
  - `activities/{activityId}` — Department or family activities with strict calendar dates.
  - `participationRecords/{recordId}` — Per-member participation records storing `familyIdAtTime` and traceable revision history.
  - `pointTransactions/{txId}` — Strictly append-only immutable contribution/point ledger storing `familyIdAtTime` and reversal references.
  - `invitations/{codeHash}` — Hashed one-time 24-hour leader-created account invitations.
  - `auditLogs/{logId}` — Append-only administrative change log without private phone numbers.

See `docs/data-dictionary.md` and `firebase-blueprint.json` for complete schemas.

## 4. Authentication & Account Provisioning Model

- **Authentication Provider:** Firebase Authentication (Google Sign-In enabled by default; Email/Password supported once enabled in Firebase Console—never SMS authentication due to cost risk).
- **Controlled Access:** Signing in to Firebase Auth alone does **not** grant access to any department record.
  1. Unprovisioned users create only a `status: 'pending'` user profile (enforced by Firestore Security Rules) and see an **Access Pending** screen.
  2. Leaders either issue a one-time 24-hour invitation code bound to the user's verified email and member/leader role, OR directly approve and link a pending user from **Accounts & Continuity**.
  3. Claiming an invitation executes an atomic Firestore batch verified by Security Rules against `invitations/{codeHash}` (`existsAfter`/`getAfter`, verified email match, non-expired, exact role/memberId match).
  4. Initial leader bootstrap is anchored to the project owner's verified email (`mamilami56942465@gmail.com`) and documented CLI provisioning (`scripts/provision-account.ts`).

## 5. Permission & Security Model

- Default-deny catch-all rule (`match /{document=**} { allow read, write: if false; }`).
- Every collection enforces authentication, verified email, strict schema/type/size validation helpers (`isValid*`), immutable fields (`createdAt`, `id`), server timestamps (`request.time`), and explicit role/scope checks.
- **PII Isolation:** Phone numbers live exclusively in `memberPrivate/{memberId}` which denies all reads/writes to non-leaders.
- **Scoped Queries:** Ordinary members and family parents query only documents matching their authorized `memberId`, `memberFamilyId`, or `parentFamilyIds`; Firestore Security Rules reject unscoped directory queries.
- **Concurrency Safety:** Member and family mutations use Firestore transactions checking `existing.version == expectedVersion` and incrementing `version` atomically so two leaders cannot silently overwrite one another.
- **Audit Immutability:** `auditLogs`, `memberAssignmentHistory`, `parentAssignmentHistory`, and `pointTransactions` forbid `update` and `delete` for all roles, including leaders.

See `docs/permission-matrix.md` and `security_spec.md` for the full access matrix and threat tests.

## 6. Data Lifecycle

- **Inactivation:** Atomic transaction marks `members/{id}` inactive, clears `familyId = null`, ends all `current` `familyParentAssignments`, clears linked `users/{uid}` family/parent scopes, appends history entries, and writes an audit log.
- **Reactivation:** Sets `status = 'active'` with `familyId = null`; never auto-restores old family or parent assignments.
- **Family Archiving:** Blocked in both domain logic and transactional checks whenever any active member has `familyId == family.id` or any `current` parent assignment references `family.id`.
- **No Destructive Deletes:** Members, families, parent assignments, participation records, point transactions, and audit logs are never permanently deleted in ordinary workflows.

## 7. Hosting, Deployment & Costs (Free-First Spark Plan)

- **Hosting:** Firebase Hosting (`firebase.json`, single-page rewrite, strict security headers, `.github/workflows/firebase-hosting.yml`).
- **Plan:** Firebase Spark (no-cost) plan. No paid Cloud Functions, no paid SMS auth, no paid AI APIs, no paid storage dependencies.
- **Published Spark Allowances (verify against official Firebase docs):**
  - Firestore: 1 GiB storage, 50,000 reads/day, 20,000 writes/day, 20,000 deletes/day.
  - Firebase Hosting: 10 GB storage, 360 MB/day transfer.
  - Firebase Auth (Google / Email+Password): no-cost allowance.
- **Note on Latency & Residency:** `africa-south1` (Johannesburg) is the nearest listed African Firestore region. Real latency from Arba Minch has not been measured from this build container, and Ethiopian Proclamation No. 1321/2024 must be reviewed with qualified local counsel before storing real student data.

## 8. Backup, Recovery & Security Testing

- **Encrypted Backups:** `scripts/backup-firestore.ts` (and leader UI export in Accounts & Continuity) serializes all collections preserving stable IDs, relationships, assignment history, and historical family attributions, encrypting output with **AES-256-GCM + scrypt key derivation** (`src/data/backupCrypto.ts`). Backup files (`*.lsbackup.enc`) are gitignored.
- **Verified Restore:** `scripts/restore-firestore.ts` supports `--dry-run` integrity verification (decrypts, validates checksum/schema/referential integrity without touching Firestore) before any explicitly confirmed restore.
- **Security Verification:**
  - ESLint static security audit via `@firebase/eslint-plugin-security-rules`.
  - Complete Security Acceptance Test suite (`firestore.rules.test.ts`) testing unauthenticated users, leaders, parents, ordinary members, combined roles, and account lifecycle against the Firebase Emulator Suite (`firebase.json` emulator configuration included).
