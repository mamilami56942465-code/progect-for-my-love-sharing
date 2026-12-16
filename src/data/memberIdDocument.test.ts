import { describe, expect, it } from 'vitest'
import { LOVE_SHARE_2019_GROUPS } from './loveShare2019Directory'
import { getLoveShare2019CodeMap, resolveMemberCode } from './memberCodeModel'
import {
  buildDefaultLoveShare2019IdGroups,
  buildMemberIdEditorialHtml,
  buildMemberIdExportFilename,
  buildMemberIdWordDocHtml,
  buildTelegramDirectoryMessages,
  buildWorkspaceMemberIdGroups,
  countDirectoryStats,
  filterMemberIdGroups,
  formatShortFamilyTabLabel,
} from './memberIdDocument'

describe('Official Member ID Directory & Telegram/Word Exporters', () => {
  const codeMap = getLoveShare2019CodeMap()
  const groups = buildDefaultLoveShare2019IdGroups(codeMap)

  it('includes all 97 members across 9 families with exact 3-digit codes 102–203', () => {
    const stats = countDirectoryStats(groups)
    expect(stats.totalMembers).toBe(97)
    expect(stats.totalFamilies).toBe(9)
    expect(stats.codeRangeLabel).toBe('#102 – #203')
  })

  it('generates a Word (.doc) document containing every member and zero phone numbers', () => {
    const docHtml = buildMemberIdWordDocHtml({
      generatedDate: '2026-12-14',
      appUrl: 'https://example.app/',
      groups,
    })

    expect(docHtml).toContain('urn:schemas-microsoft-com:office:word')
    expect(docHtml).toContain('Love Sharing — Official Member ID Directory')
    expect(docHtml).toContain('Group 1 (Habte &amp; Tade)')
    expect(docHtml).toContain('Abeni (Batch 18)')
    expect(docHtml).toContain('Bety (Batch 17)')
    expect(docHtml).toContain('Mihret Nagesa (Batch 18)')
    expect(docHtml).toContain('Roben (Batch 16)')
    expect(docHtml).toContain('Efrata (Batch 18)')
    expect(docHtml).toContain('Fenu (Batch 17)')
    expect(docHtml).toContain('102')
    expect(docHtml).toContain('203')
    expect(docHtml).not.toContain('Thoone (Batch 18)')
    expect(docHtml).not.toContain('Yalew Belete (Batch 17)')

    // Strictly verify NO phone number from the directory appears anywhere in the Word doc
    for (const g of LOVE_SHARE_2019_GROUPS) {
      for (const m of g.members) {
        if (m.phoneNumber) {
          expect(docHtml).not.toContain(m.phoneNumber)
        }
      }
    }
  })

  it('generates Telegram messages with tap-to-copy monospace codes, Amharic guidance, and safe chunking', () => {
    const tg = buildTelegramDirectoryMessages({
      groups,
      appUrl: 'https://example.app/',
      semesterLabel: 'Love Share 2019',
    })

    expect(tg.fullText).toContain('`102`')
    expect(tg.fullText).toContain('`203`')
    expect(tg.fullText).toContain('Fenu (Batch 17)')
    expect(tg.fullText).toContain('Mihret Nagesa (Batch 18)')
    expect(tg.fullText).toContain('ሰላም ውድ ቤተሰቦቻችን')
    expect(tg.chunks.length).toBeGreaterThanOrEqual(1)
    for (const chunk of tg.chunks) {
      expect(chunk.length).toBeLessThanOrEqual(4096)
    }
    expect(tg.fullText).not.toContain('0912256511')
    expect(tg.fullText).not.toContain('0937475787')
    expect(tg.fullText).not.toContain('0929796359')
    expect(tg.fullText).not.toContain('0916835568')
    expect(tg.fullText).not.toContain('0941792058')
    expect(tg.fullText).not.toContain('Thoone (Batch 18)')
    expect(tg.fullText).not.toContain('Yalew Belete (Batch 17)')
  })

  it('arranges every family with Parents first (Father, Mother) followed by members sorted by 3-digit ID', () => {
    const group1 = groups[0]
    expect(group1.members[0]).toMatchObject({ fullName: 'Habte', isParent: true, parentRole: 'father', code: '180' })
    expect(group1.members[1]).toMatchObject({ fullName: 'Tade', isParent: true, parentRole: 'mother', code: '181' })
    expect(group1.members[2]).toMatchObject({ fullName: 'Abeni (Batch 18)', isParent: false, code: '102' })
    expect(group1.members[3]).toMatchObject({ fullName: 'Etsub (Batch 18)', isParent: false, code: '103' })
  })

  it('generates standalone editorial HTML and includes unassigned or orphaned active members without phones', () => {
    const liveGroups = buildWorkspaceMemberIdGroups({
      families: [
        { id: 'fam-1', name: 'Group 1 (Habte & Tade)', status: 'active' },
        { id: 'fam-old', name: 'Archived Family', status: 'archived' },
      ],
      members: [
        {
          id: 'ls2019-mem-g1-02',
          fullName: 'Abeni (Batch 18)',
          status: 'active',
          familyId: 'fam-1',
          memberCode: '102',
        },
        {
          id: 'ls2019-mem-p1-1',
          fullName: 'Habte',
          status: 'active',
          familyId: 'fam-1',
          memberCode: '180',
        },
        {
          id: 'mem-new-1',
          fullName: 'Samuel New Member',
          status: 'active',
          familyId: null,
          memberCode: '198',
        },
        {
          id: 'mem-orphan-1',
          fullName: 'Orphaned Active Member',
          status: 'active',
          familyId: 'fam-old',
          memberCode: '199',
        },
      ],
      parentAssignments: [
        {
          familyId: 'fam-1',
          memberId: 'ls2019-mem-p1-1',
          parentName: 'Habte',
          role: 'father',
          status: 'current',
        },
      ],
      resolveCode: resolveMemberCode,
    })

    expect(liveGroups.length).toBe(2)
    expect(liveGroups[0].members[0]).toMatchObject({ fullName: 'Habte', isParent: true })
    expect(liveGroups[0].members[1]).toMatchObject({ fullName: 'Abeni (Batch 18)', isParent: false })
    expect(liveGroups[1].familyName).toBe('New & Unassigned Members')
    expect(liveGroups[1].members.map((m) => m.code)).toEqual(['198', '199'])

    const html = buildMemberIdEditorialHtml({
      generatedDate: '2026-12-14',
      groups: liveGroups,
    })
    expect(html).toContain('Samuel New Member')
    expect(html).toContain('Orphaned Active Member')
    expect(html).toContain('198')
    expect(html).toContain('199')
  })

  it('immediately reflects live family renames, member renames, parent renames, transfers, and inactivations across exports', () => {
    // Simulate a live leader editing family name, member name, parent name (even when parentAssignment.parentName is stale),
    // transferring a member to a different family, adding a new member, and marking another inactive.
    const liveGroups = buildWorkspaceMemberIdGroups({
      families: [
        { id: 'fam-1', name: 'Grace Fellowship Family', status: 'active' },
        { id: 'fam-2', name: 'Hope Fellowship Family', status: 'active' },
      ],
      members: [
        {
          id: 'p1',
          fullName: 'Habte Updated Parent',
          status: 'active',
          familyId: 'fam-1',
          memberCode: '180',
        },
        {
          id: 'm1',
          fullName: 'Abeni Live Renamed',
          status: 'active',
          familyId: 'fam-2', // transferred from fam-1 to fam-2
          memberCode: '102',
        },
        {
          id: 'm2',
          fullName: 'Inactive Former Member',
          status: 'inactive',
          familyId: null,
          memberCode: '103',
        },
        {
          id: 'm3',
          fullName: 'Brand New Member',
          status: 'active',
          familyId: 'fam-1',
          memberCode: '205',
        },
      ],
      parentAssignments: [
        {
          familyId: 'fam-1',
          memberId: 'p1',
          parentName: 'Old Stale Parent Snapshot',
          role: 'father',
          status: 'current',
        },
      ],
      resolveCode: resolveMemberCode,
    })

    expect(liveGroups.map((g) => g.familyName)).toEqual([
      'Grace Fellowship Family',
      'Hope Fellowship Family',
    ])
    // Parent label MUST resolve live member name instead of stale parentAssignment snapshot
    expect(liveGroups[0].parentsLabel).toBe('Habte Updated Parent')
    expect(liveGroups[0].members.map((m) => m.fullName)).toEqual([
      'Habte Updated Parent',
      'Brand New Member',
    ])
    expect(liveGroups[1].members.map((m) => m.fullName)).toEqual(['Abeni Live Renamed'])

    const wordHtml = buildMemberIdWordDocHtml({
      generatedDate: '2026-12-15 · 14:32',
      groups: liveGroups,
    })
    expect(wordHtml).toContain('Grace Fellowship Family')
    expect(wordHtml).toContain('Hope Fellowship Family')
    expect(wordHtml).toContain('Habte Updated Parent')
    expect(wordHtml).toContain('Abeni Live Renamed')
    expect(wordHtml).toContain('Brand New Member')
    expect(wordHtml).toContain('2026-12-15 · 14:32')
    expect(wordHtml).not.toContain('Old Stale Parent Snapshot')
    expect(wordHtml).not.toContain('Inactive Former Member')

    const tg = buildTelegramDirectoryMessages({ groups: liveGroups })
    expect(tg.fullText).toContain('GRACE FELLOWSHIP FAMILY')
    expect(tg.fullText).toContain('Parents: Habte Updated Parent')
    expect(tg.fullText).not.toContain('Old Stale Parent Snapshot')

    // Filtering falls back cleanly if selected family ID no longer exists
    const filteredFallback = filterMemberIdGroups(liveGroups, 'deleted-family-id', '')
    expect(filteredFallback.length).toBe(2)

    // Short tab label preserves renamed family name instead of hardcoding "Group N"
    expect(formatShortFamilyTabLabel('Grace Fellowship Family')).toBe('Grace Fellowship Family')

    // Export filenames include live family slug + unique timestamp down to seconds
    const fnameAll = buildMemberIdExportFilename({
      groups: liveGroups,
      selectedFamilyId: 'all',
      ext: 'pdf',
      now: new Date('2026-12-15T11:32:05.000Z'), // 14:32:05 Addis Ababa (UTC+3)
    })
    expect(fnameAll).toBe('love-sharing-member-ids-all-members-2026-12-15-143205.pdf')

    const fnameOne = buildMemberIdExportFilename({
      groups: liveGroups,
      selectedFamilyId: 'fam-1',
      ext: 'doc',
      now: new Date('2026-12-15T11:32:09.000Z'),
    })
    expect(fnameOne).toBe('love-sharing-member-ids-grace-fellowship-family-2026-12-15-143209.doc')
  })

  it('builds a valid multi-page PDF 1.4 binary with xref table and rejects empty pages cleanly', async () => {
    const { buildPdfBytesFromJpegPages } = await import('./memberIdPosterCanvas')
    expect(() => buildPdfBytesFromJpegPages([])).toThrow('At least one page is required')

    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9])
    const pdfBytes = buildPdfBytesFromJpegPages([
      { jpegBytes: fakeJpeg, pixelWidth: 1920, pixelHeight: 2560 },
      { jpegBytes: fakeJpeg, pixelWidth: 1920, pixelHeight: 2560 },
    ])
    const text = new TextDecoder('latin1').decode(pdfBytes)
    expect(text.startsWith('%PDF-1.4\n')).toBe(true)
    expect(text).toContain('/Type /Catalog /Pages 2 0 R')
    expect(text).toContain('/Count 2')
    expect(text).toContain('/Filter /DCTDecode')
    expect(text).toContain('xref\n')
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true)
  })
})
