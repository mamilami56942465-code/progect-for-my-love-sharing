# Account Provisioning & Role Continuity Guide

There is **no open public self-registration** into AMUECSF Love Sharing records. Every user must sign in with a **verified email address** and be authorized by department leadership.

## 1. Initial Leader Bootstrap

- The bootstrapped primary leader email (`mamilami56942465@gmail.com`) is automatically provisioned as an active Department Leader upon first verified sign-in.
- Immediately after first sign-in, provision at least one **second active Department Leader** so the fellowship is never locked out during exams, travel, or graduation.

## 2. Provisioning New Leaders, Family Parents & Members

### Option A — In-App Approval of Pending Sign-Ins (Simplest)
1. Ask the student or incoming leader to sign in with Google (or verified Email/Password).
2. Their account automatically lands in a locked **Pending Approval** state with zero data access.
3. A Department Leader opens **Access & Backup → Pending approval requests**, clicks **Review & approve**, selects `Active`, links the account to their fellowship `Member` record (if applicable), and checks **Grant Department Leader administrative authority** only for leaders.
4. Linking a member record automatically syncs their `memberFamilyId` and active `parentFamilyIds` so Family Parents and Members immediately see only their authorized scope.

### Option B — One-Time 24-Hour Invitation Codes
1. A Department Leader opens **Access & Backup → Issue one-time invitation**.
2. Enter the recipient's exact verified email address, choose **Member / Family Parent** or **Department Leader**, optionally link their member record, and click **Generate one-time code**.
3. Share the code once privately with the recipient. Only the SHA-256 hash is stored in Firestore (`invitations/{codeHash}`); the code expires in 24 hours and can only be claimed by that exact verified email.
4. You can also generate invitation hashes offline via CLI:
   ```bash
   npx tsx scripts/provision-account.ts --email incoming@example.com --role leader
   ```

## 3. Password Recovery & Revocation

- **Password Recovery:** Email/Password users click **Forgot password?** on the sign-in screen to trigger Firebase's native `sendPasswordResetEmail` flow.
- **Revoking Departing Leaders or Accounts:** Open **Access & Backup → Provisioned accounts → Edit access**, change status to `Revoked` (or uncheck leader authority). The app and Firestore rules prevent revoking the last remaining active leader.
