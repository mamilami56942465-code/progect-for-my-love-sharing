# Love Sharing — System and User Manual

This guide explains what the Love Sharing app does, how leaders set it up, and how members use it. The project has two modes:

- **Local demo:** `npm run dev`. Uses fictional records stored in the browser. It has no sign-in and is not private.
- **Shared app:** the production build. Uses a PostgreSQL database and signed-in accounts. Leaders manage the department; members see their own profile and permitted family information.

The shared app has been implemented in the project, but it is **not deployed yet**. Vercel + Render deployment configuration is in the repository, but no hosted app, database, or live website has been created. The free Render database expires after 30 days and has no backups. Do not enter real member information in the local demo or pilot.

## 1. What the app is for

Love Sharing helps AMUECSF leaders organize members, families, family-parent responsibilities, activities, participation records and point adjustments. It is an administrative aid for real fellowship. It does not measure anyone’s faith, spiritual maturity or worth.

The app does not include chat, a social feed, public attendance rankings or automated spiritual judgments.

## 2. Roles and what each person can see

### Department leader

Leaders can manage the department directory, create and rename families, assign members and family parents, create activities, record participation, manage point adjustments, review account access and revoke accounts.

Leaders can see member contact information entered into the directory. Collect only what the department has approved and needs.

### Member

Members sign in to see their own profile, current family, assigned family parents, the names of fellow members in that family, their relevant activities, and their own point history. They do not see other members’ contact details or points.

### Family parent

A family parent signs in using a member account. The leader explicitly assigns that member as Mother or Father for a specific family. The parent can then see the names of members and co-parents in the assigned family. Parent responsibility does not grant department-wide leader access.

## 3. First-time setup for the site owner

The current free pilot uses Vercel for the static React/Vite frontend and Render for the Node API and PostgreSQL database. Follow [the detailed Vercel + Render deployment guide](./VERCEL-RENDER-DEPLOYMENT.md). Use fictional names and records only. Removing phone numbers does not make real names, family assignments, or participation records anonymous. The free Render database expires after 30 days and has no backups, so it is not suitable for real member records.

### Run the app and PostgreSQL locally with Docker

This runs the shared app on your computer for development and synthetic-data checks. It does not publish the site to the internet.

1. Install and start Docker Desktop, then wait until it reports that the engine is running.
2. In PowerShell, from the project folder, copy `.env.docker.example` to `.env` and replace both placeholder values with different long random strings. Keep `.env` private; it is ignored by Git and Docker.
3. Run `docker compose up --build -d`.
4. Open `http://localhost:3000` and use **First leader** with the `ADMIN_BOOTSTRAP_TOKEN` value from `.env`.
5. To check service status, run `docker compose ps`. To view app output, run `docker compose logs app`.
6. Stop the services with `docker compose down`. The PostgreSQL data remains in the named volume. To permanently erase that local database, `docker compose down -v` deletes the volume; confirm it contains no needed data first.

The default setup is for local use only: it does not provide HTTPS or remote access. Do not expose port 3000 publicly or enter real member information.

## 4. Leader workflow

### Add a member

1. Open **Members** and choose **Add member**.
2. Enter the person’s name. Add a phone number only if needed and approved.
3. Review duplicate warnings. A matching name or number is a prompt for a human review, not proof that two records are the same person.
4. Save the record. A new member begins unassigned and receives the prototype’s one-time 50-point starting grant.

### Create a family and assign members

1. Open **Families** and create a family with a clear name.
2. Assign active members manually. A member belongs to one current family at a time, or can remain unassigned.
3. Assign each parent separately and choose the explicit Mother or Father responsibility.
4. Review families needing a parent and members who remain unassigned.

Changing or ending assignments records a local transition in the department data. In shared mode, the server records the signed-in leader and the version of each saved change.

### Create an activity and record participation

1. Open **Activities** and start the correct semester if one is not active.
2. Create a department program, family meeting or service/teamwork activity.
3. Mark only statuses the leader knows. Leave uncertain entries as **Not recorded**.
4. Correct an entry if necessary. The history keeps the previous and new status.
5. Close a semester only when the department is ready to keep its final family score snapshot.

An explicitly recorded unexcused absence deducts one point in the prototype. Presence and excused absence do not change points automatically. Point adjustments require a reason. Points are participation records, never spiritual rankings.

### Invite a member or leader

1. Open **Accounts & access**.
2. Choose **Member** and select the already verified member record, or choose **Department leader**.
3. Create the invitation and give the displayed code directly to the person after verifying their identity.
4. The recipient chooses **Use invitation** on the sign-in page, enters the code, email and a password of at least 12 characters.
5. The code works once and expires after 24 hours. It is not shown again after leaving the page.

The email address is used as a login name; this version does not send an email verification message. A leader must verify identity before issuing the invitation. Never post invitation codes in a public chat or shared document.

If a user loses their password, a leader must revoke the old account and issue a fresh invitation. This version has no self-service password reset.

### Revoke access

Open **Accounts & access**, find the account, and choose **Revoke access**. Its active sessions end immediately. The last active leader cannot revoke their own account or leave the department without an active leader.

## 5. Member workflow

1. Open the shared HTTPS address and sign in.
2. Review **Your family**, including the listed family parents and fellow members.
3. Review activity history and your own participation and point records.
4. If you have a family-parent assignment, review the separate list of families you help care for.
5. Contact a leader if an assignment or record appears wrong. Members cannot change official records from this screen.
6. Sign out on a shared device.

If the family section says no family is assigned, ask a leader to check the record. Do not create a second account to work around a missing assignment.

## 6. Backups and recovery

The current Render free PostgreSQL database has **no backups** and expires after 30 days. It is only for fictional pilot records. Before real member information is stored on a suitable provider, the department must approve a backup and restore plan and regularly test a restore.

Until a provider-supported recovery plan is selected, keep only fictional data. If a qualified operator performs a manual `pg_dump`, keep the encrypted backup in an access-controlled location in Ethiopia, outside the code repository and outside unapproved cloud-sync folders. A backup is useful only if a restore has been tested. Do not paste a database URL or password into this document, chat or GitHub.

Example Windows PowerShell commands for an operator who has securely set `DATABASE_URL` in their private terminal environment:

```powershell
$backupFolder = Join-Path $env:USERPROFILE 'Documents\LoveSharing-Backups'
New-Item -ItemType Directory -Force -Path $backupFolder | Out-Null
$backupFile = Join-Path $backupFolder ("love-sharing-{0}.dump" -f (Get-Date -Format 'yyyyMMdd-HHmm'))
pg_dump --format=custom --no-owner --no-acl --dbname $env:DATABASE_URL --file $backupFile
```

This command creates a database export; it does not encrypt the file or verify a restore. Protect the folder with approved encryption and access controls. Do not keep copies on a shared computer.

## 7. Privacy and safe use

- The local demo is not sign-in, privacy protection, a shared database or a backup.
- Do not use the demo for real member information.
- The shared API sends full department records only to signed-in leaders. Member responses are restricted on the server to the linked member’s own record and assigned family scope.
- The browser’s offline cache explicitly bypasses `/api/` responses so account and member data are not saved by the service worker.
- Use HTTPS only. Never commit credentials, bootstrap codes, invitation codes, database exports or real contact data.
- The Ethiopian Personal Data Protection Proclamation No. 1321/2024 includes a local-storage requirement for personal data collected or obtained locally. Obtain qualified Ethiopian legal guidance and complete provider due diligence before entering real member records. This manual is not legal advice.
- Keep point records explainable and correctable. They do not describe a person’s faith or worth.

## 8. What is not yet ready

The app code includes shared authentication, role-restricted API routes, PostgreSQL persistence and account invitations. The following work remains before operational use:

- create and connect the owner-controlled hosting account and code repository;
- deploy the app and database, set secrets and complete the first-leader bootstrap;
- confirm the provider’s current terms, legal and data processing suitability with qualified counsel;
- establish and test backups, restore, incident response, retention and leader handover;
- verify the deployed member and leader workflows using synthetic accounts before considering real records.

