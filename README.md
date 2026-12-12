# AMUECSF Love Sharing Department

Internal fellowship care, family community, participation, and leadership continuity application for the **Love Sharing Department** of **Arba Minch University Christian Students Fellowship (AMUECSF), Ethiopia**.

## Core Capabilities

- **Three Role-Aware Experiences (Strict RBAC):**
  - **Department Leaders:** Full directory with strictly isolated leader-only private phone numbers (`memberPrivate`), family and Mother/Father parent management, semester/activity participation tracking, configurable competition policy, immutable audit log, leader-controlled account provisioning, and AES-256-GCM encrypted backup/dry-run verification.
  - **Family Parents:** Read-only view scoped strictly to the families they guide (names of active family members, co-parents with Mother/Father labels, family activities — zero private phone numbers and zero access to unrelated families). Supports cross-family parents and combined member + parent accounts.
  - **Ordinary Members:** Personal fellowship view showing own status, family parents, fellow active family members' names (no phone numbers), respectful Unassigned/Inactive states, and personal participation/contribution history.
- **Privacy & Integrity By Design:**
  - Single **Firebase Auth + Cloud Firestore** backend (Spark free-tier compatible, zero Cloud Functions required).
  - Hardened `firestore.rules` audited with `@firebase/eslint-plugin-security-rules`, isolating `memberPrivate` to verified leaders and locking `auditLogs`, `pointTransactions`, `memberAssignmentHistory`, and `parentAssignmentHistory` as strictly append-only.
  - Configurable positive competition scoring stays honestly **"Not configured"** until leaders explicitly draft and approve a policy with a fair family-size comparison method.
  - Non-destructive member inactivation and family archive safety guards preserve all historical attribution (`familyIdAtTime`).

## Local Development & Verification Commands

```bash
npm ci
npm run dev                # Start local Vite dev server (port 3000 in AI Studio / Vite default)
npm run typecheck          # Full TypeScript checks
npm run lint               # Oxlint codebase check
npx eslint firestore.rules # Firebase security rules static audit
npx tsx --test tests/domainRules.node-spec.ts # Fast domain & crypto node:test suite
npm test                   # Full Vitest suite (domain, UI, crypto, rules structure)
npm run build              # Production bundle
```

### Synthetic UI Preview (Dev Mode Only)

While running `npm run dev`, you can inspect each role layout with isolated in-memory synthetic data (zero Firestore reads/writes) via:

- `/?preview=leader`
- `/?preview=parent`
- `/?preview=member-parent`
- `/?preview=member`
- `/?preview=unassigned`
- `/?preview=pending`

Default `/` always loads the real Firebase-authenticated application.

## Documentation

- [`docs/product-understanding.md`](docs/product-understanding.md) — Fellowship context, role workflows, and explicit non-goals
- [`docs/architecture.md`](docs/architecture.md) — Firebase Auth + Firestore system architecture
- [`docs/permission-matrix.md`](docs/permission-matrix.md) — Role-by-collection access boundaries
- [`docs/data-dictionary.md`](docs/data-dictionary.md) — All 15 Firestore collections and invariants
- [`docs/firebase-setup.md`](docs/firebase-setup.md) — Provisioned Firebase project, Spark-tier setup, and Hosting deploy steps
- [`docs/account-provisioning.md`](docs/account-provisioning.md) — Leader bootstrap, approvals, and one-time invitations
- [`docs/backup-and-restore.md`](docs/backup-and-restore.md) — AES-256-GCM encrypted backup & dry-run verification
- [`docs/leadership-handover.md`](docs/leadership-handover.md) — Annual graduation handover checklist

## Important Pre-Production Security Note

Before entering real student records or sharing broadly, department leaders should review `firestore.rules`, run the local Firestore Emulator suite (`firestore.rules.test.ts`) on a workstation with Java 17+ and Firebase CLI, enable any optional Auth providers (such as Email/Password), and deploy Hosting + composite indexes (`firebase.json`, `firestore.indexes.json`) via Firebase CLI.
