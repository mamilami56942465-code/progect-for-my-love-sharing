# Product architecture specification

**Project:** AMUECSF Love Sharing Department Management System  
**Status:** Product requirements and local-prototype notes; not a production architecture decision  
**Scope:** Synthetic member/family management and leader-recorded participation prototype; secured parent access remains a future requirement

## Implementation update — 28 November 2026

The local demo remains available for fictional browser-only data. The repository now also contains an **undeployed shared-app foundation**: a Node.js API, PostgreSQL schema, signed-in leader/member sessions, role-filtered member responses, account invitations and revocation, server-side version checks for leader edits, and a server-side change log. Production builds select the shared app; `npm run dev` still opens the local demo.

This source implementation has not been deployed or independently security-reviewed. The code is now hosted in the private GitHub repository at https://github.com/BesletApp/amuecsf-love-sharing-department. There is no production hosting account, production database, monitoring, email delivery, or tested backup/restore plan. Do not use real member information.

The current planned online demo uses a Vercel static frontend and a Render Node API/PostgreSQL backend, with synthetic records only. Render's free PostgreSQL expires after 30 days and has no backups, and Render has no Ethiopia region. AletCloud remains an Ethiopia-hosted alternative, but any provider must be assessed for account ownership, data location, recovery and legal suitability before real data is entered.

## 1. Purpose and product boundary

The system is intended to help the three department leaders maintain a reliable member and family structure, identify unassigned members, and preserve continuity as people and leaders change. It supports human relationships and leadership; it does not replace them.

The current local prototype demonstrates:

1. **Overview** — a compact, data-derived member summary with a link to active families needing parent review.
2. **Members** — synthetic member records and directory management.
3. **Families** — family records, manually selected parents, current assignments, and unassigned-member handling.
4. **Activities** — leader-created activity records and manual participation entry.
5. **Points** — member and family/team adjustments, current-semester family averages, and a final score snapshot when a semester is closed.
6. **My view** — an explicitly unauthenticated preview showing a selected synthetic member's own points/history and currently assigned family peers by name only.

Department leaders make all family-parent and member-assignment decisions manually. This prototype has no authenticated roles; its leader controls are not authorization. A future parent view must be read-only and limited to explicitly assigned families.

Participation and points are for this local prototype only. They must not be presented as a measure of spiritual maturity. No spiritual ranking, attendance leaderboard, punitive streak, pastoral case-management record, chat, social feed, or unrelated engagement metric is in scope.

### Participation and points rules in the prototype

- Leaders create activities for a department program, family meeting, or service/teamwork.
- Participation starts as not recorded. Leaders may mark present, unexcused absent, or excused absent; unresolved entries remain not recorded.
- A member receives a one-time 50-point starting grant. An explicitly recorded unexcused absence deducts one point. Presence and excused absence have no automatic point effect.
- Leaders may add or subtract points for an individual or family/team, with a reason recorded in the local prototype data.
- The family average is the average of active assigned members' points plus family/team adjustments for the active semester. Closing the semester stores a final family-score snapshot.
- New member point transactions preserve the member's family assignment at transaction time. Older transactions without a family attribution remain unattributed and are not reassigned in family history.
- The local model records family assignment transitions, explicit Mother/Father parent responsibilities with assignment/end timestamps, and participation status corrections. Existing parent assignments without a role remain unspecified rather than inferring one.
- Member details show the available family, parent, participation, and point history in a local timeline. Missing timestamps/actors remain explicit; recorded-by labels are not verified identities.
- This timeline is a review aid, not a shared or authoritative audit log. The local prototype cannot identify which real leader made an edit, and its history metadata is not authenticated.

## 2. Navigation and user workflows

### Department leader

Primary navigation:

- **Overview**
- **Activities**
- **Members**
- **Families**

The overview may show only counts or warnings derived from the current records: active members, active families, active unassigned members, and active families with no current parent assignment. It should not show decorative metrics or charts.

Member workflow:

1. Search and review the department directory.
2. Add a member with a name and, optionally, a phone number.
3. Save even when the member has no family assignment.
4. Inspect assignment status and find unassigned active members.
5. Edit permitted details or manually assign/reassign the member.

Family workflow:

1. Create a family by giving it a name.
2. Select one or more existing eligible members as parents.
3. Assign existing active members to that family, or leave them unassigned.
4. Review membership and assignment warnings.
5. Change parent or member assignments explicitly when circumstances change.

Participation workflow:

1. Start a semester, then create a department or family activity.
2. Review the activity roster and manually mark known statuses; leave uncertain members not recorded.
3. Correct a status when needed; point changes caused by an unexcused absence are recorded as transactions.
4. Record optional member or family/team point adjustments with a reason.
5. Close the semester to freeze final family averages for that period.

### Family parent

A parent may parent a family without being a member of that family. A parent sees a simple, read-only view of each family they are currently assigned to parent, including its active assigned members and the names and parent roles of its other currently assigned parents. This co-parent information supports shared responsibility; it does not reveal those parents' own family memberships. A parent cannot view unrelated families, the full department directory, private phone numbers, or member/family management controls, and cannot create, edit, delete, or reassign member or family records. Department-leader authority is separate and must be granted explicitly.

The parent’s view is not implemented in the current prototype. Any frontend simulation must be visibly identified as a test/demo mode, not authentication or security.

## 3. Proposed domain model

This is a minimal conceptual model, not a database schema or migration. Stable IDs are generated independently of display names and phone numbers. Member and family membership is not duplicated in separate lists.

```text
Member
  id: stable ID
  fullName: string
  phoneNumber: optional string
  status: active | inactive
  familyId: optional Family ID
  createdAt / updatedAt: when supported by shared persistence

Family
  id: stable ID
  name: string
  status: active | archived
  createdAt / updatedAt: when supported by shared persistence

FamilyParentAssignment
  id: stable ID
  familyId: Family ID
  memberId: Member ID
  assignedAt / assignedBy
  endedAt / endedBy: empty while current

AccountAuthorization (production only; identity link requires verification)
  accountId: authentication-provider subject
  memberId: verified Member ID
  departmentLeader: separately granted permission
  parent family scope: derived from current FamilyParentAssignments

MemberFamilyAssignmentHistory (production record)
  id: stable ID
  memberId: Member ID
  previousFamilyId: optional Family ID
  newFamilyId: optional Family ID
  changedAt / changedBy
```

`Member.familyId` is the single source of truth for current member assignment. Family member lists are derived by selecting active members whose `familyId` equals that family’s ID. Assignment history records changes; it is not another current-membership source.

Parent responsibility is a **family-specific relationship to an existing member**, not a global member role. It may change while the person remains a department member. An active member may hold parent responsibility for more than one family only through explicit leader assignments; no automatic assignment or fixed parent count is imposed. Parent responsibility is independent of `Member.familyId`, which continues to represent that person's own single current family membership. Department-leader authority is a separate account permission and is never inherited from parent status.

The future account model must link an authenticated account to a verified member record. A parent account’s authorized family scope is derived from current parent assignments. Role claims must come from trusted provisioning, not a client-side selector or user-editable profile.

### Field decisions

| Entity/field | Decision and reason |
|---|---|
| Member `id` | Required stable unique ID; names and phone numbers are editable and must not be relationship keys. |
| Member `fullName` | Required; trim surrounding whitespace and reject an empty value. No arbitrary UI character cap is set in this phase. A practical storage limit must be selected and enforced consistently when a backend is approved. |
| Member `phoneNumber` | Optional. Existing organizational records may contain phone numbers, but the current demo does not. It is private; leaders may view it if collected. Parents do not see it by default. |
| Member `status` | `active` or `inactive`; sufficient for the current lifecycle without overlapping graduate/archive statuses. |
| Member `familyId` | Optional current assignment; null means unassigned. It is a foreign-key relationship in any shared store. |
| Family `id`, `name` | Stable ID and required nonblank name. |
| Family `status` | `active` or `archived`; archive only after current members and parent assignments have been resolved. |
| Parent assignment | Family-specific relationship to an active member, independent of their own family membership, with current assignment and closure metadata so transitions do not create duplicate people or erase responsibility history. |
| Metadata | `createdAt`, `updatedAt`, `changedBy` are expected in an approved shared system; the frontend prototype cannot provide authoritative actor metadata. |

No photos, birth dates, addresses, gender, medical/financial/spiritual information, or free-form pastoral notes are in scope. The local prototype's participation status is limited to the explicit activity record described above; it must not become a pastoral or spiritual profile.

### Phone visibility and duplicate warnings

Phone number is optional and never public. Leaders may view it if it is included in the approved model. Parents are denied access by default; any future exception must be explicitly approved and limited to their assigned family.

When adding a member, warn about a possible duplicate if a trimmed, case-insensitive name matches an existing record, or if both records have an identical normalized phone number. For comparison, normalization may remove spaces, hyphens, and parentheses while preserving a leading `+`; do not guess country prefixes or infer that two different formats identify the same person. A match is a warning, not proof. Never automatically merge or reject solely on a matching name. An authorized leader reviews and decides.

## 4. Lifecycle and transition rules

| Situation | Required behavior |
|---|---|
| New member joins | Create a stable-ID active member. Family assignment is optional; saving unassigned is valid and discoverable. |
| Member assigned | Set their current `familyId` to one active family through a leader action. Derive family membership from that field. |
| Member reassigned | Show the current family and proposed destination and require an explicit confirmation. Apply the change atomically in a shared system; show a clear error and retain the previous assignment if saving fails. Record the old/new family and actor/time in assignment history when shared persistence exists. |
| Member graduates, leaves, or becomes inactive | Set status to inactive; do not permanently delete the record. Clear current family assignment and end any parent responsibilities. Retain transition history. Do not infer inactivity automatically from dates or attendance. |
| Member reactivated | Set active only by leader action. Leave unassigned unless a leader explicitly assigns a family; do not silently restore a previous assignment. |
| Parent steps down or graduates | End that family-parent relationship. If the person remains active, their own member status and family assignment are unaffected unless leaders change them separately. Leaders manually choose any replacement. |
| Family has no parent | Keep the family and its members. Show a leader-facing “needs parent review” warning; never choose a parent automatically. A temporary gap is allowed. |
| Family no longer needed | Archive only when it has no active members and no current parent assignments. Leaders first reassign or unassign members and end parent assignments. Preserve the family record and historical references. |
| Department leadership changes | Reconcile records, provision incoming leaders through the approved identity process, verify their access, revoke outgoing leader access, and hand over backup/restore and recovery procedures. Do not transfer authority through an in-app self-service role switch. |

There is no separate archived-member state: inactive records are retained and excluded from active counts and current family lists. Active unassigned counts include only active members with no current family. Archived families are excluded from active family counts. Family size and number of parents are not hard limits. An active family with no current parent assignment is a warning for leaders, not an automatic correction.

The minimal history mechanism for production is an append-only record per assignment or parent-role change with IDs, previous/current relationship, time, and authorized actor. Do not store personal explanations or build general event sourcing in this phase. Retention and deletion policy still require approval before real records are stored.

## 5. Assignment integrity and validation

- A member may have zero or one current active family assignment.
- `familyId` must reference an existing active family. A member cannot be assigned to an archived family.
- A member may remain unassigned.
- A family’s displayed members are derived, never maintained in a second independent list.
- A parent must reference an existing active member and an existing active family. Parent responsibility is recorded separately from that person's own current family membership.
- A parent change closes the prior relationship; it does not delete the family or member.
- An inactive member has no current family assignment or parent responsibility.
- Reassignment and status transitions must not partially save. The shared implementation must use a transaction or equivalent atomic operation and protect against concurrent changes.
- UI validation is for usability only. The approved backend must repeat validation and enforce foreign keys, uniqueness/integrity rules, and authorization.
- Blank/whitespace-only names are rejected. Optional phone may be empty. Invalid phone syntax should be reported without coercing or guessing a country prefix.
- Suspected duplicates produce an actionable warning; leaders can inspect records and decide. No automatic merge.
- Editing inactive members, assigning to inactive families, or using invalid IDs must produce clear errors and preserve existing data.
- Empty member/family lists need a useful explanation and a leader action where applicable.
- Future backend screens need explicit loading, save-success, save-failure, and permission-denied states. No failed save may appear successful.
- Use confirmation for reassignment and deactivation because they affect responsibility; do not add confirmation to ordinary viewing or navigation.

## 6. Permission matrix

“Parent” means a verified family-parent account with an active assignment. Scope is limited to its assigned family or families. “Conditional” requires the condition in the final column. Hiding a control is not authorization.

| Operation | Department leader | Family parent | Condition / enforcement |
|---|---|---|---|
| View all members | Allow | Deny | Server/data policy must enforce scope. |
| View an individual member | Allow | Conditional | Parent may see active assigned members in a family they parent. For other currently assigned parents in that family, only their names and parent roles are visible; their own family memberships and other member details are not. |
| View family-parent names and roles | Allow | Conditional | Parent may see the names and parent roles of other current parents of the same family they are assigned to parent; this does not expose those parents' own family memberships. |
| View phone number | Conditional | Deny | Leader only if phone collection is approved; parent access remains denied by default. |
| Add a member | Allow | Deny | Validate on server in production. |
| Edit a member | Allow | Deny | Sensitive changes must preserve stable ID and record history as approved. |
| Deactivate/reactivate a member | Allow | Deny | Leader action; transition rules above apply. |
| Permanently delete a member | Deny by default | Deny | No ordinary delete workflow. Retention/deletion policy requires separate approval. |
| View all families | Allow | Deny | Parent cannot enumerate unrelated families. |
| View an assigned family | Allow | Conditional | Parent only for a current assigned parent relationship. |
| Create a family | Allow | Deny | Name must be valid. |
| Edit a family name | Allow | Deny | Preserve stable family ID. |
| Archive a family | Conditional | Deny | Only after current members and parent assignments have been resolved. |
| Select/change family parents | Allow | Deny | Must reference eligible member records; manual leader decision. |
| Assign/reassign a member | Allow | Deny | Destination must be active; confirm reassignment; atomic shared update. |
| View unassigned members | Allow | Deny | Active unassigned members appear in leader management. |
| View leader overview | Allow | Deny | Counts are data-derived. |
| Administrative settings | Conditional | Deny | Only specifically authorized leader/admin accounts; no generic client-side admin mode. |
| Change user roles | Conditional | Deny | Through trusted provisioning/approval; a user cannot grant themselves a role. |
| Leadership handover | Conditional | Deny | Approved identity/recovery process; verify incoming access and revoke outgoing access. |

If one person is both a parent and department leader, the leader permission is granted separately by trusted account provisioning. The family-parent relationship alone never increases authority.

## 7. Prototype and production boundary

The local demo is a synthetic frontend demonstration. It has no authentication or server-side role enforcement. It stores demo state in the current browser's local storage. This is not suitable for real member data or shared leader editing.

Shared mode stores department state in PostgreSQL. Only a signed-in leader can read or update the complete state. A member account is linked to one member record through a one-time leader-created invitation. The server returns that member's own profile and point history, their family peers' names, family parent names and roles, relevant activities, and any families for which they have an active parent assignment. Phone numbers and peer scores are not returned. The parent assignment alone does not grant leader access.

Leader updates carry an expected state version; the server rejects stale writes instead of silently replacing a newer leader's update. The server appends versioned change events with the authenticated leader account. Domain records also carry actor labels for new changes. The service has not been deployed, independently security-reviewed, load-tested, or tested for backup restoration. Treat this as an implementation foundation, not production approval.

Any local mode must prominently state that data is synthetic, not authoritative, not reliably shared by the three leaders, and not protected by real roles.

Before real member information is used, complete qualified legal review, provider due diligence, deployment, monitoring, verified account-to-member linking, password recovery, change history review, backup and restore, retention, privacy, and leadership handover. Never place privileged credentials in frontend code.

### Preliminary hosting and account-linking recommendation

Article 22 of Ethiopia's [Personal Data Protection Proclamation No. 1321/2024](https://pdp.eca.et/files/pdfs/pdp-proclamation/pdp_personal_data_protection_proclamation_No_1321_2024.pdf) says locally collected or obtained personal data must be stored on a server or data center located in Ethiopia. This is a significant design constraint; obtain qualified Ethiopian legal guidance on the law's application, sensitive data, cross-border processing, and required approvals before entering real data.

The Vercel + Render configuration is a **temporary synthetic-data pilot, not an approved production vendor or configured service**. Render's free PostgreSQL has a 1 GiB limit, no backups and a 30-day expiry. Vercel static hosting and Render compute are outside Ethiopia. AletCloud's [app-hosting page](https://aletcloud.com/products/app-hosting), [managed database documentation](https://aletcloud.com/docs/managed-databases), and [privacy policy](https://aletcloud.com/legal/privacy) describe an Ethiopia-hosted alternative with a free app and database, but its free database also has no backups. Before real data is considered, verify the data-center location for the app, database, logs, backups and support; encryption and key handling; access controls; incident response; contractual/data-processing terms; recovery; availability; support; and current plan limits, and obtain qualified Ethiopian legal guidance.

The current invitation implementation is one-use and expires after 24 hours. A leader selects the member record or the separate leader role; the recipient then sets their login email and password. The current version does not send an email or verify the email address. Leaders must verify identity before sharing a code, deliver it privately, and revoke/reissue access if the recipient loses the password. This flow requires qualified review and an approved account recovery process before operational use. Do not collect government identity documents solely for account linking.

## 8. Navigation and legacy feature disposition

The local demo navigation is Overview, Activities, Members, Families, and My view. My view is a synthetic preview with a selectable profile and no access isolation. Shared mode removes that selector: signed-in leaders see department navigation and account management; signed-in members see their own family and records, plus any explicitly assigned family-parent scope. Activities and points remain leader-recorded department data and do not make a spiritual judgment.

The earlier member-facing interest journey is not part of the current prototype. The Activities view replaces it with leader-recorded participation; it does not imply registration, verified identity, shared records, or production authorization.

## 9. Accessibility and user experience requirements

- Responsive layouts must work from 320px without horizontal overflow.
- Support keyboard navigation and visible focus indicators.
- Keep PWA install/offline behavior provider-independent and visibly limited to a local prototype until a production audit is complete. Full offline document rendering is not currently claimed from automated localhost checks.
- Give controls accessible names and forms readable labels and instructions.
- Do not communicate assignment or status by color alone.
- Keep routine screens concise; make common leader actions discoverable.
- Provide clear validation, save success/failure, loading, empty, and permission-denied states.
- Avoid excessive confirmations; reserve them for meaningful transitions such as reassignment and deactivation.

## 10. Test strategy and acceptance criteria

### Phase 2 member workflow tests

- A leader can add a member with a name and no family assignment.
- A leader can view and edit a member; editing does not change the stable ID.
- Search finds intended records.
- Likely duplicate names/normalized phone numbers cause warnings but no automatic merge.
- Invalid names and phone values are handled clearly.
- Active/inactive status and unassigned presentation are consistent.

### Phase 3 family workflow tests

- Leaders can create families and select valid existing parent members manually.
- Parent assignments are family-specific, reference active members, and changing them does not duplicate members.
- Members can be assigned, reassigned, or left unassigned.
- One member cannot be in two current families; family membership is derived from the canonical assignment.
- Invalid or archived family references are rejected.
- Inactive members lose current assignment and parent responsibility without deletion.
- Parent transition does not delete a family or its members.
- Family sizes are not limited by a hardcoded constant.

### Phase 4 parent view tests

- A parent sees their assigned family and its active members/parents only.
- Parent actions do not edit member/family records or assignments.
- Unrelated family and department-wide records are not exposed in the simulated view.
- Mark UI-only simulation and production security gaps explicitly.

### Production-only security tests

Direct API/data access by a member must be denied for department-wide state and administrative operations. These checks are implemented in the Node API but are not yet independently security-tested; client-side tests cannot prove server authorization.

The existing test suite covers client-side member/family workflows and the participation model's point and semester rules. The shared API, database authorization, invitation lifecycle, concurrency conflicts, actor attribution and backup/restore need dedicated server-side checks before deployment. No browser or restore audit has been completed for shared mode.

## 11. Current prototype status and next validation

The current local demo includes synthetic member/family management and participation/points flows. The shared-app code exists but is undeployed. Before real data is used, complete server-side security review, backup/restore exercises, legal review, provider setup, monitoring, leadership handover, and operational sign-in/account recovery. Keep test accounts fictional until those gates are complete.

## 12. Assumptions and unresolved decisions

Defaults from the agreed requirements:

- Phone number is optional and private; parents cannot view it by default.
- Members may be saved unassigned.
- Leaders manually select parents and assignments.
- Family size and parent count have no coded maximum.
- Current family assignment is at most one active family per active member.
- Inactive member records are retained; reactivation does not restore assignments automatically.
- An active family with no current parent is allowed temporarily and shown to leaders for review.
- Parent responsibilities are independent of the parent's own family membership and remain separately assigned by leaders.
- Family archive requires no current members or parent assignments.

Decisions still required before production:

- Local hosting vendor/service and written verification of the deployed data location and operational controls.
- Authentication implementation and the leader-verified invitation policy's exact verification, recovery, and revocation steps.
- Shared database/API and exact server-side policy implementation for the chosen local services.
- Exact member detail fields beyond name and optional phone, including parent-visible member information.
- Who can provision/revoke leader accounts and the approval/recovery procedure.
- Retention, backup, restore, and deletion policies.
- Hosting, cost/account requirements, deployment, monitoring, and operations.
- Whether assignment history needs a particular retention period or export.
- Phone-number format/normalization requirements for actual records.

No backend, vendor account, database schema, or production security guarantee is approved or configured by this specification. The recommendations above do not authorize deployment or use of real personal data.
