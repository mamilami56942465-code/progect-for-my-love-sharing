import { formatAddisTimestampForFilename } from './dateUtils'
import { LOVE_SHARE_2019_GROUPS } from './loveShare2019Directory'

export type MemberIdDocEntry = {
  code: string
  fullName: string
  isParent?: boolean
  parentRole?: 'mother' | 'father' | null
}

export type MemberIdDocGroup = {
  id: string
  groupNumber: number | null
  familyName: string
  parentsLabel: string
  members: MemberIdDocEntry[]
}

export type MemberIdDocumentParams = {
  title?: string
  subtitle?: string
  semesterLabel?: string
  generatedDate: string
  appUrl?: string
  groups: MemberIdDocGroup[]
}

const DEFAULT_TITLE = 'Love Sharing — Official Member ID Directory'
const DEFAULT_SUBTITLE = 'AMUECSF · Arba Minch University Evangelical Christian Students Fellowship'
const DEFAULT_SEMESTER = 'Love Share 2019'

export function escapeHtmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Formats a concise tab/header label directly from a family's live name
 * so renamed families immediately show their updated name everywhere.
 */
export function formatShortFamilyTabLabel(familyName: string, maxLength = 26): string {
  const clean = familyName.trim()
  if (!clean) return 'Family'
  if (clean.length <= maxLength) return clean
  return `${clean.slice(0, Math.max(4, maxLength - 1)).trimEnd()}…`
}

/**
 * Filters directory groups by selected family ID (falling back to all if that family
 * was archived/removed) and search query.
 */
export function filterMemberIdGroups(
  groups: MemberIdDocGroup[],
  selectedFamilyId: string,
  search: string,
): MemberIdDocGroup[] {
  const hasSelectedFamily =
    selectedFamilyId !== 'all' && groups.some((g) => g.id === selectedFamilyId)
  const effectiveFamilyId = hasSelectedFamily ? selectedFamilyId : 'all'
  const q = search.trim().toLowerCase()

  return groups
    .filter((g) => effectiveFamilyId === 'all' || g.id === effectiveFamilyId)
    .map((g) => {
      if (!q) return g
      const groupMatch =
        g.familyName.toLowerCase().includes(q) || g.parentsLabel.toLowerCase().includes(q)
      if (groupMatch) return g
      const matchedMembers = g.members.filter(
        (m) => m.fullName.toLowerCase().includes(q) || m.code.toLowerCase().includes(q),
      )
      return { ...g, members: matchedMembers }
    })
    .filter((g) => g.members.length > 0)
}

function slugifyFilenamePart(raw: string): string {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36)
  return slug || 'family'
}

/**
 * Builds a unique timestamped filename for PDF/Word exports using the live family name
 * (or 'all-members') and Addis Ababa date+time so repeated downloads never collide.
 */
export function buildMemberIdExportFilename(params: {
  groups: MemberIdDocGroup[]
  selectedFamilyId: string
  ext: 'pdf' | 'doc'
  now?: Date
}): string {
  const selectedGroup =
    params.selectedFamilyId !== 'all'
      ? params.groups.find((g) => g.id === params.selectedFamilyId) ?? null
      : null
  const scopeSlug = selectedGroup ? slugifyFilenamePart(selectedGroup.familyName) : 'all-members'
  const stamp = formatAddisTimestampForFilename(params.now)
  return `love-sharing-member-ids-${scopeSlug}-${stamp}.${params.ext}`
}

/**
 * Arranges each family cleanly: Family Parents first (Father, then Mother),
 * followed by all family members sorted by their 3-digit ID.
 */
export function sortDirectoryEntries(entries: MemberIdDocEntry[]): MemberIdDocEntry[] {
  const rank = (entry: MemberIdDocEntry): number => {
    if (!entry.isParent) return 2
    if (entry.parentRole === 'father') return 0
    if (entry.parentRole === 'mother') return 1
    return 1
  }
  return entries.slice().sort((a, b) => {
    const rDiff = rank(a) - rank(b)
    if (rDiff !== 0) return rDiff
    const codeDiff = a.code.localeCompare(b.code)
    if (codeDiff !== 0) return codeDiff
    return a.fullName.localeCompare(b.fullName)
  })
}

/**
 * Builds the privacy-safe built-in Love Share 2019 directory (all 98 unique members, codes 102–202).
 * Strictly excludes phone numbers and private metadata.
 */
export function buildDefaultLoveShare2019IdGroups(
  codeMap: Record<string, string>,
): MemberIdDocGroup[] {
  return LOVE_SHARE_2019_GROUPS.map((group, idx) => {
    const parentRoleByMemberId = new Map<string, 'mother' | 'father'>()
    for (const p of group.parents) {
      parentRoleByMemberId.set(p.memberId, p.role)
    }

    const parentsLabel = group.parents
      .slice()
      .sort((a, b) => (a.role === 'father' ? -1 : b.role === 'father' ? 1 : 0))
      .map((p) => p.parentName)
      .join(' & ')

    const members = sortDirectoryEntries(
      group.members.map((m) => {
        const parentRole = parentRoleByMemberId.get(m.id) ?? null
        return {
          code: codeMap[m.id] ?? '---',
          fullName: m.fullName,
          isParent: parentRole !== null,
          parentRole,
        }
      }),
    )

    return {
      id: group.id,
      groupNumber: idx + 1,
      familyName: group.name,
      parentsLabel,
      members,
    }
  })
}

/**
 * Builds the privacy-safe Member ID Directory directly from live leader workspace data
 * (automatically reflects renamed families, renamed members/parents, transfers, and new members
 * while strictly excluding phone numbers).
 */
export function buildWorkspaceMemberIdGroups(params: {
  families: Array<{ id: string; name: string; status: 'active' | 'archived' }>
  members: Array<{
    id: string
    fullName: string
    status: 'active' | 'inactive'
    familyId: string | null
    memberCode?: string | null
  }>
  parentAssignments: Array<{
    familyId: string
    memberId?: string | null
    parentName: string
    role: 'mother' | 'father'
    status: 'current' | 'ended'
  }>
  resolveCode: (memberId: string, storedCode: string | null | undefined) => string | null
}): MemberIdDocGroup[] {
  const groups: MemberIdDocGroup[] = []
  const activeFamilies = params.families
    .filter((f) => f.status === 'active')
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  const activeFamilyIds = new Set(activeFamilies.map((f) => f.id))
  const memberById = new Map(params.members.map((m) => [m.id, m]))

  const resolveLiveParentName = (parent: { memberId?: string | null; parentName: string }): string => {
    if (parent.memberId) {
      const liveMember = memberById.get(parent.memberId)
      if (liveMember?.fullName.trim()) {
        return liveMember.fullName.trim()
      }
    }
    return parent.parentName.trim()
  }

  activeFamilies.forEach((fam, index) => {
    const activeParents = params.parentAssignments.filter(
      (p) => p.familyId === fam.id && p.status === 'current',
    )
    const parentRoleByMemberId = new Map<string, 'mother' | 'father'>()
    const parentRoleByName = new Map<string, 'mother' | 'father'>()
    for (const p of activeParents) {
      if (p.memberId) parentRoleByMemberId.set(p.memberId, p.role)
      const liveName = resolveLiveParentName(p)
      if (liveName) parentRoleByName.set(liveName.toLowerCase(), p.role)
      if (p.parentName.trim()) parentRoleByName.set(p.parentName.trim().toLowerCase(), p.role)
    }

    const famMembers = sortDirectoryEntries(
      params.members
        .filter((m) => m.status === 'active' && m.familyId === fam.id)
        .map((m) => {
          const parentRole =
            parentRoleByMemberId.get(m.id) ??
            parentRoleByName.get(m.fullName.trim().toLowerCase()) ??
            null
          return {
            code: params.resolveCode(m.id, m.memberCode) ?? '---',
            fullName: m.fullName,
            isParent: parentRole !== null,
            parentRole,
          }
        }),
    )

    if (famMembers.length === 0) return

    const parentsLabel = activeParents
      .slice()
      .sort((a, b) => (a.role === 'father' ? -1 : b.role === 'father' ? 1 : 0))
      .map((p) => resolveLiveParentName(p))
      .filter(Boolean)
      .join(' & ')

    groups.push({
      id: fam.id,
      groupNumber: index + 1,
      familyName: fam.name,
      parentsLabel,
      members: famMembers,
    })
  })

  // Include any active member whose familyId is null OR points to an archived/missing family
  const unassigned = sortDirectoryEntries(
    params.members
      .filter((m) => m.status === 'active' && (!m.familyId || !activeFamilyIds.has(m.familyId)))
      .map((m) => ({
        code: params.resolveCode(m.id, m.memberCode) ?? '---',
        fullName: m.fullName,
        isParent: false,
        parentRole: null,
      })),
  )

  if (unassigned.length > 0) {
    groups.push({
      id: 'unassigned',
      groupNumber: null,
      familyName: 'New & Unassigned Members',
      parentsLabel: '',
      members: unassigned,
    })
  }

  return groups
}

export function countDirectoryStats(groups: MemberIdDocGroup[]): {
  totalMembers: number
  totalFamilies: number
  codeRangeLabel: string
} {
  const codes: string[] = []
  let totalMembers = 0
  for (const g of groups) {
    totalMembers += g.members.length
    for (const m of g.members) {
      if (/^\d{3}$/.test(m.code)) codes.push(m.code)
    }
  }
  codes.sort()
  const codeRangeLabel =
    codes.length > 0 ? `#${codes[0]} – #${codes[codes.length - 1]}` : '—'
  return {
    totalMembers,
    totalFamilies: groups.filter((g) => g.id !== 'unassigned').length,
    codeRangeLabel,
  }
}

/**
 * Generates a Telegram-ready message (and safely chunked array if >3,900 chars)
 * with tap-to-copy monospace 3-digit codes (`101`), natural Amharic + English intro,
 * and zero phone numbers.
 */
export function buildTelegramDirectoryMessages(params: {
  groups: MemberIdDocGroup[]
  appUrl?: string
  semesterLabel?: string
  singleFamilyId?: string | null
}): { fullText: string; chunks: string[] } {
  const targetGroups = params.singleFamilyId
    ? params.groups.filter((g) => g.id === params.singleFamilyId)
    : params.groups

  const stats = countDirectoryStats(targetGroups)
  const semester = params.semesterLabel ?? DEFAULT_SEMESTER
  const cleanUrl = params.appUrl?.trim()

  const headerLines = [
    '✦ LOVE SHARING — MEMBER 3-DIGIT IDs ✦',
    `AMUECSF · ${semester} · ${stats.totalMembers} Members`,
    '━━━━━━━━━━━━━━━━━━━━━━',
    'ሰላም ውድ ቤተሰቦቻችን! የግል 3-አሃዝ መለያ ቁጥርዎን ከታች ይፈልጉ።',
    'ቁጥሩን ሲነኩት በቀጥታ Copy ይሆናል — ከዚያ አፑን ከፍተው ይግቡ።',
    ...(cleanUrl ? [`App Link: ${cleanUrl}`] : []),
    '',
  ]

  const groupBlocks = targetGroups.map((group) => {
    const roman = group.groupNumber ? String(group.groupNumber).padStart(2, '0') : 'NEW'
    const header = group.parentsLabel
      ? `▸ ${roman}. ${group.familyName.toUpperCase()} (${group.members.length})\n   Parents: ${group.parentsLabel}`
      : `▸ ${roman}. ${group.familyName.toUpperCase()} (${group.members.length})`
    const rows = group.members.map((m) => {
      const roleNote = m.isParent
        ? m.parentRole === 'father'
          ? ' · Father'
          : m.parentRole === 'mother'
            ? ' · Mother'
            : ' · Parent'
        : ''
      return `\`${m.code}\`  ${m.fullName}${roleNote}`
    })
    return `${header}\n${rows.join('\n')}`
  })

  const footer = [
    '',
    '━━━━━━━━━━━━━━━━━━━━━━',
    'How to sign in: Open Love Sharing → Enter your 3-digit ID → Open Profile.',
    'በፍቅር ተሳስረን እንኖራለን · AMUECSF Love Sharing Department',
  ].join('\n')

  const fullText = `${headerLines.join('\n')}\n${groupBlocks.join('\n\n')}${footer}`

  // Split safely for Telegram's 4096-char single-message limit
  const MAX_CHUNK = 3850
  if (fullText.length <= MAX_CHUNK) {
    return { fullText, chunks: [fullText] }
  }

  const chunks: string[] = []
  let current = headerLines.join('\n')
  for (const block of groupBlocks) {
    if (current.length + block.length + 4 > MAX_CHUNK && current.length > 0) {
      chunks.push(current.trimEnd())
      current = block
    } else {
      current = current ? `${current}\n\n${block}` : block
    }
  }
  if (current.length + footer.length <= MAX_CHUNK) {
    chunks.push(`${current}${footer}`)
  } else {
    if (current) chunks.push(current.trimEnd())
    chunks.push(footer.trim())
  }

  return { fullText, chunks }
}

/**
 * Generates a rich Microsoft Word / Google Docs / Telegram Document Viewer compatible
 * `.doc` file (Word HTML with MSO page settings, A4 print framing, 2-column family spreads,
 * emerald & antique gold archival typography, and strictly zero phone numbers).
 */
export function buildMemberIdWordDocHtml(params: MemberIdDocumentParams): string {
  const title = params.title ?? DEFAULT_TITLE
  const subtitle = params.subtitle ?? DEFAULT_SUBTITLE
  const semester = params.semesterLabel ?? DEFAULT_SEMESTER
  const stats = countDirectoryStats(params.groups)

  const familySections = params.groups
    .map((group) => {
      const indexStr = group.groupNumber
        ? String(group.groupNumber).padStart(2, '0')
        : 'NEW'

      // Pair members into balanced 2-column rows for crisp, compact Word layout
      const half = Math.ceil(group.members.length / 2)
      const leftCol = group.members.slice(0, half)
      const rightCol = group.members.slice(half)

      const pairedRows = leftCol
        .map((left, i) => {
          const right = rightCol[i]
          const bg = i % 2 === 1 ? '#F7F4EE' : '#FFFFFF'
          const leftRole = left.isParent
            ? `<span style="color:#9A723A;font-size:8.5pt;font-weight:bold;"> · ${left.parentRole === 'father' ? 'Father' : 'Mother'}</span>`
            : ''
          const rightRole = right?.isParent
            ? `<span style="color:#9A723A;font-size:8.5pt;font-weight:bold;"> · ${right.parentRole === 'father' ? 'Father' : 'Mother'}</span>`
            : ''

          return `
            <tr style="background:${bg};">
              <td style="width:54pt;padding:6pt 8pt;border-bottom:1px solid #E5DFD3;font-family:'Consolas','Courier New',monospace;font-size:11pt;font-weight:bold;color:#143A2F;letter-spacing:1.2pt;text-align:center;background:#EEF3F0;">
                ${escapeHtmlText(left.code)}
              </td>
              <td style="padding:6pt 10pt;border-bottom:1px solid #E5DFD3;border-right:1px solid #E5DFD3;font-size:10pt;color:#1C1917;">
                ${escapeHtmlText(left.fullName)}${leftRole}
              </td>
              ${
                right
                  ? `
              <td style="width:54pt;padding:6pt 8pt;border-bottom:1px solid #E5DFD3;font-family:'Consolas','Courier New',monospace;font-size:11pt;font-weight:bold;color:#143A2F;letter-spacing:1.2pt;text-align:center;background:#EEF3F0;">
                ${escapeHtmlText(right.code)}
              </td>
              <td style="padding:6pt 10pt;border-bottom:1px solid #E5DFD3;font-size:10pt;color:#1C1917;">
                ${escapeHtmlText(right.fullName)}${rightRole}
              </td>`
                  : `
              <td style="width:54pt;padding:6pt 8pt;border-bottom:1px solid #E5DFD3;background:#FBF9F5;">&nbsp;</td>
              <td style="padding:6pt 10pt;border-bottom:1px solid #E5DFD3;background:#FBF9F5;">&nbsp;</td>`
              }
            </tr>`
        })
        .join('')

      return `
        <div style="page-break-inside:avoid;margin-bottom:16pt;">
          <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #D6CEBE;">
            <tr>
              <td colspan="4" style="background:#143A2F;color:#FBF9F5;padding:9pt 12pt;border-bottom:2pt solid #9A723A;">
                <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
                  <tr>
                    <td style="font-family:Georgia,'Times New Roman',serif;font-size:12.5pt;font-weight:bold;color:#FFFFFF;">
                      <span style="color:#DFC492;font-family:'Consolas','Courier New',monospace;font-size:10pt;">${indexStr}</span>
                      &nbsp;&nbsp;${escapeHtmlText(group.familyName)}
                    </td>
                    <td align="right" style="font-size:9pt;color:#D8E4DE;">
                      ${group.parentsLabel ? `Parents: ${escapeHtmlText(group.parentsLabel)} &nbsp;·&nbsp; ` : ''}${group.members.length} Members
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr style="background:#F3EFE6;">
              <th style="width:54pt;padding:5pt 8pt;text-align:center;font-size:8pt;color:#5A534A;letter-spacing:1pt;border-bottom:1px solid #D6CEBE;">ID</th>
              <th style="padding:5pt 10pt;text-align:left;font-size:8pt;color:#5A534A;letter-spacing:1pt;border-bottom:1px solid #D6CEBE;border-right:1px solid #D6CEBE;">MEMBER NAME</th>
              <th style="width:54pt;padding:5pt 8pt;text-align:center;font-size:8pt;color:#5A534A;letter-spacing:1pt;border-bottom:1px solid #D6CEBE;">ID</th>
              <th style="padding:5pt 10pt;text-align:left;font-size:8pt;color:#5A534A;letter-spacing:1pt;border-bottom:1px solid #D6CEBE;">MEMBER NAME</th>
            </tr>
            ${pairedRows}
          </table>
        </div>`
    })
    .join('')

  return `\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office"
xmlns:w="urn:schemas-microsoft-com:office:word"
xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtmlText(title)}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>
    @page Section1 {
      size: 210mm 297mm;
      margin: 14mm 14mm 16mm 14mm;
      mso-header-margin: 10mm;
      mso-footer-margin: 10mm;
    }
    div.Section1 { page: Section1; }
    body {
      font-family: 'Segoe UI', Calibri, Arial, sans-serif;
      color: #1C1917;
      background: #FFFFFF;
      margin: 0;
      padding: 0;
    }
  </style>
</head>
<body>
  <div class="Section1">
    <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1.5pt solid #143A2F;background:#FBF9F5;margin-bottom:16pt;">
      <tr>
        <td style="padding:18pt 20pt;text-align:center;border-bottom:2pt solid #9A723A;">
          <p style="margin:0 0 6pt 0;font-size:8.5pt;letter-spacing:2pt;color:#9A723A;font-weight:bold;text-transform:uppercase;">
            ${escapeHtmlText(subtitle)}
          </p>
          <h1 style="margin:0 0 6pt 0;font-family:Georgia,'Times New Roman',serif;font-size:22pt;font-weight:bold;color:#143A2F;">
            ${escapeHtmlText(title)}
          </h1>
          <p style="margin:0;font-size:10pt;color:#524B42;">
            ${escapeHtmlText(semester)} &nbsp;&middot;&nbsp; ${stats.totalMembers} Members &nbsp;&middot;&nbsp; ${stats.totalFamilies} Families &nbsp;&middot;&nbsp; Codes ${escapeHtmlText(stats.codeRangeLabel)} &nbsp;&middot;&nbsp; Issued ${escapeHtmlText(params.generatedDate)}
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding:10pt 20pt;background:#FFFFFF;text-align:center;font-size:9.5pt;color:#2F2B26;line-height:1.5;">
          <strong>How to Sign In / እንዴት መግባት ይቻላል?</strong><br/>
          Find your name below, note your personal <strong>3-Digit ID</strong>, open the Love Sharing app, and enter those 3 digits to view your profile and join weekly Family Mystery Quest.
          ${params.appUrl ? `<br/><span style="color:#143A2F;font-family:'Consolas','Courier New',monospace;font-size:9pt;">${escapeHtmlText(params.appUrl)}</span>` : ''}
        </td>
      </tr>
    </table>

    ${familySections}

    <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border-top:1px solid #D6CEBE;margin-top:8pt;">
      <tr>
        <td style="padding-top:8pt;font-size:8.5pt;color:#6B6359;">
          AMUECSF Love Sharing Department &middot; Official Member Access Directory (Phone numbers intentionally omitted for member privacy)
        </td>
        <td align="right" style="padding-top:8pt;font-size:8.5pt;color:#6B6359;">
          ${escapeHtmlText(params.generatedDate)}
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`
}

/**
 * Generates a standalone museum-editorial HTML/Print-to-PDF publication of the Member ID Directory.
 * Strictly excludes phone numbers or private fields.
 */
export function buildMemberIdEditorialHtml(params: MemberIdDocumentParams): string {
  const title = params.title ?? DEFAULT_TITLE
  const subtitle = params.subtitle ?? DEFAULT_SUBTITLE
  const semester = params.semesterLabel ?? DEFAULT_SEMESTER
  const stats = countDirectoryStats(params.groups)

  const sections = params.groups
    .map((group) => {
      const indexStr = group.groupNumber
        ? String(group.groupNumber).padStart(2, '0')
        : 'NEW'

      const items = group.members
        .map((m) => {
          const roleNote = m.isParent
            ? `<span class="role">${m.parentRole === 'father' ? 'Father' : 'Mother'}</span>`
            : ''
          return `
            <li class="entry">
              <span class="code">${escapeHtmlText(m.code)}</span>
              <span class="name">${escapeHtmlText(m.fullName)}${roleNote}</span>
            </li>`
        })
        .join('')

      return `
        <section class="family-card">
          <div class="family-head">
            <div class="family-title-wrap">
              <span class="family-index">${indexStr}</span>
              <h2>${escapeHtmlText(group.familyName)}</h2>
            </div>
            <div class="family-meta">
              ${group.parentsLabel ? `<span>Parents: ${escapeHtmlText(group.parentsLabel)}</span><span aria-hidden="true">·</span>` : ''}
              <span>${group.members.length} Members</span>
            </div>
          </div>
          <ul class="entry-grid">
            ${items}
          </ul>
        </section>`
    })
    .join('')

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlText(title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;600;700&family=Noto+Sans+Ethiopic:wght@400;600&family=Playfair+Display:ital,wght@0,600;0,700;1,500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 36px 24px 48px;
      background: #F5F1E8;
      color: #1C1917;
      font-family: 'Plus Jakarta Sans', 'Noto Sans Ethiopic', -apple-system, BlinkMacSystemFont, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .sheet {
      max-width: 980px;
      margin: 0 auto;
      background: #FBF9F5;
      border: 1px solid #D6CEBE;
      padding: 40px 44px;
      box-shadow: 0 22px 54px -28px rgba(20, 58, 47, 0.22);
    }
    .masthead {
      text-align: center;
      padding-bottom: 26px;
      border-bottom: 2px solid #143A2F;
      position: relative;
      margin-bottom: 28px;
    }
    .masthead::after {
      content: '';
      display: block;
      height: 1px;
      background: #9A723A;
      margin-top: 24px;
      margin-bottom: -29px;
    }
    .kicker {
      margin: 0 0 10px;
      font-size: 11px;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: #9A723A;
      font-weight: 700;
    }
    h1 {
      margin: 0 0 10px;
      font-family: 'Playfair Display', Georgia, serif;
      font-size: 34px;
      line-height: 1.15;
      color: #143A2F;
      letter-spacing: -0.015em;
    }
    .meta-strip {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 10px;
      font-size: 12.5px;
      color: #5C554C;
      margin-bottom: 16px;
    }
    .howto {
      max-width: 680px;
      margin: 0 auto;
      font-size: 13.5px;
      line-height: 1.65;
      color: #3B3630;
    }
    .app-url {
      display: inline-block;
      margin-top: 8px;
      font-family: 'IBM Plex Mono', monospace;
      font-size: 12px;
      color: #143A2F;
    }
    .families {
      display: grid;
      grid-template-columns: 1fr;
      gap: 22px;
    }
    .family-card {
      background: #FFFFFF;
      border: 1px solid #DFD8CA;
      break-inside: avoid;
    }
    .family-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 8px 16px;
      padding: 14px 20px;
      background: #143A2F;
      color: #FFFFFF;
      border-bottom: 2px solid #9A723A;
    }
    .family-title-wrap {
      display: flex;
      align-items: baseline;
      gap: 12px;
    }
    .family-index {
      font-family: 'IBM Plex Mono', monospace;
      font-size: 12px;
      font-weight: 600;
      color: #DFC492;
      letter-spacing: 0.08em;
    }
    .family-head h2 {
      margin: 0;
      font-family: 'Playfair Display', Georgia, serif;
      font-size: 19px;
      font-weight: 600;
      color: #FFFFFF;
    }
    .family-meta {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      color: #D6E3DC;
    }
    .entry-grid {
      list-style: none;
      margin: 0;
      padding: 6px 0;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .entry {
      display: flex;
      align-items: baseline;
      gap: 14px;
      padding: 9px 20px;
      border-bottom: 1px solid #EFEAE0;
    }
    .entry:nth-child(odd) {
      border-right: 1px solid #EFEAE0;
    }
    .code {
      font-family: 'IBM Plex Mono', monospace;
      font-variant-numeric: tabular-nums;
      font-weight: 700;
      font-size: 15px;
      letter-spacing: 0.08em;
      color: #143A2F;
      min-width: 44px;
    }
    .name {
      font-size: 14px;
      font-weight: 500;
      color: #1C1917;
      line-height: 1.35;
    }
    .role {
      margin-left: 8px;
      font-size: 11px;
      font-weight: 600;
      color: #9A723A;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }
    footer {
      margin-top: 28px;
      padding-top: 14px;
      border-top: 1px solid #D6CEBE;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 11.5px;
      color: #6B6359;
    }
    @media (max-width: 680px) {
      body { padding: 12px; }
      .sheet { padding: 24px 18px; }
      h1 { font-size: 26px; }
      .entry-grid { grid-template-columns: 1fr; }
      .entry:nth-child(odd) { border-right: none; }
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .sheet { border: none; box-shadow: none; padding: 0; max-width: none; }
      .family-head { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <article class="sheet">
    <header class="masthead">
      <p class="kicker">${escapeHtmlText(subtitle)}</p>
      <h1>${escapeHtmlText(title)}</h1>
      <div class="meta-strip">
        <span>${escapeHtmlText(semester)}</span>
        <span aria-hidden="true">·</span>
        <span>${stats.totalMembers} Members</span>
        <span aria-hidden="true">·</span>
        <span>${stats.totalFamilies} Families</span>
        <span aria-hidden="true">·</span>
        <span>Codes ${escapeHtmlText(stats.codeRangeLabel)}</span>
        <span aria-hidden="true">·</span>
        <span>${escapeHtmlText(params.generatedDate)}</span>
      </div>
      <p class="howto">
        ሰላም ውድ ቤተሰቦቻችን! ከታች ስምዎን ፈልገው የግል <strong>3-አሃዝ መለያ ቁጥርዎን</strong> ይያዙ።<br/>
        Find your name below, open Love Sharing, and enter your <strong>3-Digit ID</strong> to view your profile and join Family Mystery Quest.
        ${params.appUrl ? `<br/><span class="app-url">${escapeHtmlText(params.appUrl)}</span>` : ''}
      </p>
    </header>

    <div class="families">
      ${sections}
    </div>

    <footer>
      <span>AMUECSF Love Sharing Department · Official Member Directory (Private phone numbers excluded)</span>
      <span>Issued ${escapeHtmlText(params.generatedDate)}</span>
    </footer>
  </article>
</body>
</html>`
}
