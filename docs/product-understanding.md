# Product Understanding — AMUECSF Love Sharing Department

## 1. Mission

This application serves the **Love Sharing Department** of the **Arba Minch University Christian Students Fellowship (AMUECSF)** in Ethiopia.

The department exists to care for students in need, preserve genuine spiritual life and Christian fellowship among members, encourage mutual support, organize fellowship families, and serve Jesus Christ and His Kingdom.

**Foundational Principle:** *The software supports the ministry; it must never become the ministry.* Real fellowship happens in person through shared meals, Scripture, prayer, walking together, visiting people in need, and personal care. The application exists strictly to bring clarity, stewardship, and multi-generation leadership continuity to the administrative side of that care.

## 2. The People Served

- **Ordinary members (~100 students, scalable to 1,000+):** Students participating in weekly fellowship meetings, Sunday programs, and small fellowship families.
- **Family parents:** Mature fellowship members manually discerned and entrusted by department leaders to guide a fellowship family (with explicit `Mother` or `Father` responsibility labels).
- **Department leaders:** Students entrusted with overseeing the whole department, maintaining member and family records, coordinating activities, and handing over a trustworthy system to the next generation of leaders when they graduate.

## 3. The Real Problem

Student leadership rotates as students graduate. Without a shared, structured, trustworthy record:

- Incoming leaders have to reconstruct membership, family placements, and parent responsibilities from scattered notes, personal contacts, and memory.
- Unassigned members or families missing a parent can be overlooked.
- Historical changes in family assignments, parent responsibilities, and semester activities are lost.

## 4. Why Families Matter

A fellowship family is a small community (roughly eight people as a planning guideline, with **no hardcoded maximum**) where parents and fellow members walk together, share meals, pray, encourage one another, and serve together.

- `Member.familyId` is the single canonical source of truth for a member's current family membership (at most one active family, or unassigned).
- Family membership is never duplicated in a separate editable list.
- All assignments are human leadership decisions—never automated.

## 5. The Purpose of Family Parents

Department leaders manually select family parents through discernment and personal knowledge—never by an algorithm or score.

- **Parent responsibility is independent of `Member.familyId`.** A person may guide Family B as a parent while belonging to Family A as a member, belong to the same family they guide, have no member family assignment, or guide more than one family if leaders explicitly authorize it.
- Approved responsibility labels preserved from department documentation: **Mother** and **Father** (explicitly selected by leaders, never inferred from names).
- A family temporarily without a parent remains active and raises a calm leader-facing **"Needs parent review"** warning rather than auto-assigning anyone.

## 6. The Three Roles & Boundaries

| Role | What They See & Do | Strictly Prohibited |
|---|---|---|
| **Department Leader** | Full department overview, member directory (including optional private phone numbers), family creation/renaming/archiving, member & parent assignments, activity/participation management, configurable competition policy, account provisioning/revocation, immutable audit logs, encrypted backups. | Silently deleting member records, erasing audit logs, overwriting another leader's concurrent edit silently, auto-selecting parents, or computing spiritual scores. |
| **Family Parent** | Read-only view of the family or families they currently guide: family name, current active members (names only), co-parents and their approved responsibility labels, and approved family activities. | Viewing full directory, browsing unrelated families, seeing private phone numbers, seeing co-parents' own family memberships, editing/adding/reopening/archiving any record, changing roles. |
| **Ordinary Member** | Personal profile (own name, status, assignment status), own family (family name, family parents & labels, fellow members' names only), clear unassigned/inactive explanation if applicable, and own participation/contribution history when enabled. | Browsing full directory, seeing unrelated families, seeing others' private phone numbers or peer scores, editing authoritative records, assigning themselves to a family, granting themselves points or roles. |

One person may hold combined roles (e.g., an ordinary member who is also a family parent of another family, or a member who is also a department leader). Permissions are always derived from trusted backend records, never a client-side switcher.

## 7. Positive Family Competition Vision

The department plans to encourage unity, punctuality, family meetings, teamwork, practical acts of care, and service through friendly semester family competition and recognition.

- **No spiritual measurement:** Never score spiritual maturity, faithfulness, prayer, Bible reading, or salvation. Never create shame-based attendance streaks or device/location surveillance.
- **No invented scoring policy:** Earlier prototype values (50 starting points, -1 absence deduction, raw averages) are **not** assumed to be approved department policy. Until authorized department leaders explicitly configure and approve a scoring policy, the competition module displays as **Not configured** and does not fabricate scores or winners.
- **Historical integrity & fairness:** Every participation record and point transaction stores explicit `familyIdAtTime`. Moving a member later never rewrites earlier family history. Point transactions are append-only; corrections use reversal/adjustment transactions with reasons. Policy versions are locked onto each semester when started.

## 8. Human Responsibilities the Software Must Not Replace

- Pastoral discernment, personal care, mentoring, and spiritual leadership.
- Choosing family parents and placing students into families.
- Deciding when a student is excused, needs follow-up, or has graduated/become inactive.
- Day-to-day fellowship communication (which stays in Telegram and direct personal contact).

## 9. Scope Boundaries

### In Scope
- Shared Firebase Authentication + Cloud Firestore backend with strict Security Rules.
- Three role-isolated user experiences (Leader, Family Parent, Ordinary Member) in one responsive web app (320px–1440px).
- Full member, family, and parent-assignment lifecycle with append-only assignment and audit history.
- Structured activity participation (`not-recorded`, `participated`, `participated-on-time`, `participated-late`, `excused`, `did-not-participate`) with traceable revisions and confirmed bulk actions.
- Configurable, policy-driven competition foundation (disabled/unconfigured until approved by leaders).
- Leader-controlled account provisioning (one-time invitations + pending-request approval) and revocation.
- Encrypted backup and verified dry-run restore tooling.

### Intentionally Out of Scope
- Chat, social feeds, posts, likes, comments, friend requests, public profiles, announcement feeds, or Telegram replacement.
- AI features, chatbots, or AI-based member/spiritual analysis.
- Sensitive personal/pastoral records (birth dates, home addresses, medical/financial records, pastoral notes).
- Paid Firebase plans, SMS authentication, or paid Cloud Functions.
- Automatic import of the legacy 2019 member directory.

## 10. Confirmed Requirements vs. Unresolved Leadership Decisions

### Confirmed Requirements
- Single shared database, zero-trust backend enforcement, private phone numbers isolated from non-leaders.
- Separate parent responsibility model independent of `member.familyId`, preserving `Mother` / `Father` labels.
- Non-destructive member inactivation (clears family, ends parent roles, retains history; reactivation leaves member unassigned).
- Family archiving blocked until active members and current parent assignments are resolved.
- Display timezone: `Africa/Addis_Ababa`; strict calendar date validation; server timestamps for authoritative history.
- Free-first Firebase Spark tier architecture; synthetic data only until security, backup/restore, and legal review are complete.

### Unresolved Decisions Requiring Department Leadership Approval
1. **Approved competition scoring policy:** Exact weights/points per participation status, whether starting grants or absence deductions exist, fair family comparison formula (e.g., per-eligible-member average vs. participation-rate weighted), and semester recognition criteria.
2. **Ethiopian legal & data-residency approval:** Review of Proclamation No. 1321/2024 (Article 22 local storage requirement) with qualified Ethiopian legal counsel before storing real student personal data in `africa-south1` (Johannesburg).
3. **Optional phone-number collection policy:** Confirm whether leaders should store member phone numbers in `memberPrivate` and define retention/deletion timelines for graduated/inactive members.
4. **Sign-in provider confirmation:** Confirm Google Sign-In (enabled by default) vs. also enabling no-cost Email/Password authentication in Firebase Console.
5. **Approved migration plan for real roster data:** Review and approve a separate validated migration before entering any real student records.
