export type DirectoryParentEntry = {
  id: string
  familyId: string
  memberId: string
  parentName: string
  role: 'mother' | 'father'
  phoneNumber: string | null
}

export type DirectoryMemberEntry = {
  id: string
  familyId: string
  fullName: string
  phoneNumber: string | null
  isParent?: boolean
  addedOrder?: number
}

export type DirectoryFamilyEntry = {
  id: string
  name: string
  parents: DirectoryParentEntry[]
  members: DirectoryMemberEntry[]
}

export const LOVE_SHARE_2019_GROUPS: DirectoryFamilyEntry[] = [
  {
    id: 'ls2019-fam-1',
    name: 'Group 1 (Habte & Tade)',
    parents: [
      { id: 'ls2019-par-g1-1', familyId: 'ls2019-fam-1', memberId: 'ls2019-mem-p1-1', parentName: 'Habte', role: 'father', phoneNumber: '0937475787' },
      { id: 'ls2019-par-g1-2', familyId: 'ls2019-fam-1', memberId: 'ls2019-mem-p1-2', parentName: 'Tade', role: 'mother', phoneNumber: '0946135704' },
    ],
    members: [
      { id: 'ls2019-mem-g1-02', familyId: 'ls2019-fam-1', fullName: 'Abeni (Batch 18)', phoneNumber: '0912256511' },
      { id: 'ls2019-mem-g1-03', familyId: 'ls2019-fam-1', fullName: 'Etsub (Batch 18)', phoneNumber: '0904825253' },
      { id: 'ls2019-mem-g1-04', familyId: 'ls2019-fam-1', fullName: 'Nati (Batch 18)', phoneNumber: '0951343770' },
      { id: 'ls2019-mem-g1-05', familyId: 'ls2019-fam-1', fullName: 'Yosef (Yoset) (Batch 18)', phoneNumber: '0922582215' },
      { id: 'ls2019-mem-g1-06', familyId: 'ls2019-fam-1', fullName: 'Besufikad (Batch 17)', phoneNumber: '0962486823' },
      { id: 'ls2019-mem-g1-07', familyId: 'ls2019-fam-1', fullName: 'Liya (Batch 17)', phoneNumber: '0982439410' },
      { id: 'ls2019-mem-g1-08', familyId: 'ls2019-fam-1', fullName: 'Thiyon Liya (Batch 17)', phoneNumber: '0924330198' },
      { id: 'ls2019-mem-g1-09', familyId: 'ls2019-fam-1', fullName: 'Ermi (Batch 16)', phoneNumber: '0928823269' },
      { id: 'ls2019-mem-g1-10', familyId: 'ls2019-fam-1', fullName: 'Simgegn (Batch 16)', phoneNumber: '0980398386' },
      { id: 'ls2019-mem-p1-1', familyId: 'ls2019-fam-1', fullName: 'Habte', phoneNumber: '0937475787', isParent: true, addedOrder: 2 },
      { id: 'ls2019-mem-p1-2', familyId: 'ls2019-fam-1', fullName: 'Tade', phoneNumber: '0946135704', isParent: true, addedOrder: 3 },
    ],
  },
  {
    id: 'ls2019-fam-2',
    name: 'Group 2 (Lidu & Fira)',
    parents: [
      { id: 'ls2019-par-g2-1', familyId: 'ls2019-fam-2', memberId: 'ls2019-mem-p2-1', parentName: 'Lidu', role: 'mother', phoneNumber: '0965683100' },
      { id: 'ls2019-par-g2-2', familyId: 'ls2019-fam-2', memberId: 'ls2019-mem-p2-2', parentName: 'Fira', role: 'father', phoneNumber: '0704442433' },
    ],
    members: [
      { id: 'ls2019-mem-g2-01', familyId: 'ls2019-fam-2', fullName: 'Ashenafi (Batch 18)', phoneNumber: '0973155531' },
      { id: 'ls2019-mem-g2-02', familyId: 'ls2019-fam-2', fullName: 'Eyob (Batch 18)', phoneNumber: '0927144286' },
      { id: 'ls2019-mem-g2-03', familyId: 'ls2019-fam-2', fullName: 'Nohamin (Batch 18)', phoneNumber: '0967587610' },
      { id: 'ls2019-mem-g2-04', familyId: 'ls2019-fam-2', fullName: 'Thihon (Batch 18)', phoneNumber: '0941108950' },
      { id: 'ls2019-mem-g2-06', familyId: 'ls2019-fam-2', fullName: 'Pawlos (Batch 17)', phoneNumber: '0961496885' },
      { id: 'ls2019-mem-g2-07', familyId: 'ls2019-fam-2', fullName: 'Teshu (Batch 16)', phoneNumber: '0946608949' },
      { id: 'ls2019-mem-g2-08', familyId: 'ls2019-fam-2', fullName: 'Hawwi (Batch 15)', phoneNumber: '0916495144' },
      { id: 'ls2019-mem-g2-09', familyId: 'ls2019-fam-2', fullName: 'Clev', phoneNumber: '0967048145', addedOrder: 1 },
      { id: 'ls2019-mem-p2-1', familyId: 'ls2019-fam-2', fullName: 'Lidu', phoneNumber: '0965683100', isParent: true, addedOrder: 4 },
      { id: 'ls2019-mem-p2-2', familyId: 'ls2019-fam-2', fullName: 'Fira', phoneNumber: '0704442433', isParent: true, addedOrder: 5 },
      { id: 'ls2019-mem-g2-10', familyId: 'ls2019-fam-2', fullName: 'Fenu (Batch 17)', phoneNumber: '0941792058', addedOrder: 25 },
    ],
  },
  {
    id: 'ls2019-fam-3',
    name: 'Group 3 (Samri & Temu)',
    parents: [
      { id: 'ls2019-par-g3-1', familyId: 'ls2019-fam-3', memberId: 'ls2019-mem-p3-1', parentName: 'Samri', role: 'mother', phoneNumber: '0939964085' },
      { id: 'ls2019-par-g3-2', familyId: 'ls2019-fam-3', memberId: 'ls2019-mem-p3-2', parentName: 'Temu', role: 'father', phoneNumber: '0916856447' },
    ],
    members: [
      { id: 'ls2019-mem-g3-01', familyId: 'ls2019-fam-3', fullName: 'Emanuel (Batch 18)', phoneNumber: '0998834681' },
      { id: 'ls2019-mem-g3-02', familyId: 'ls2019-fam-3', fullName: 'Mihret (Batch 18)', phoneNumber: '0905118891' },
      { id: 'ls2019-mem-g3-03', familyId: 'ls2019-fam-3', fullName: 'Paul (Batch 18)', phoneNumber: '0976690770' },
      { id: 'ls2019-mem-g3-04', familyId: 'ls2019-fam-3', fullName: 'Tsigereda (Batch 18)', phoneNumber: '0947051918' },
      { id: 'ls2019-mem-g3-05', familyId: 'ls2019-fam-3', fullName: 'Misgana (Batch 17)', phoneNumber: '0962731353' },
      { id: 'ls2019-mem-g3-07', familyId: 'ls2019-fam-3', fullName: 'Kaleb (Batch 16)', phoneNumber: '0965925455' },
      { id: 'ls2019-mem-g3-08', familyId: 'ls2019-fam-3', fullName: 'Tereba (Batch 16)', phoneNumber: '0968895356' },
      { id: 'ls2019-mem-g3-09', familyId: 'ls2019-fam-3', fullName: 'Temu Civil (Batch 15)', phoneNumber: '0916876447' },
      { id: 'ls2019-mem-p3-1', familyId: 'ls2019-fam-3', fullName: 'Samri', phoneNumber: '0939964085', isParent: true, addedOrder: 6 },
      { id: 'ls2019-mem-p3-2', familyId: 'ls2019-fam-3', fullName: 'Temu', phoneNumber: '0916856447', isParent: true, addedOrder: 7 },
    ],
  },
  {
    id: 'ls2019-fam-4',
    name: 'Group 4 (Nati & Shalom)',
    parents: [
      { id: 'ls2019-par-g4-1', familyId: 'ls2019-fam-4', memberId: 'ls2019-mem-p4-1', parentName: 'Nati', role: 'father', phoneNumber: '0986346343' },
      { id: 'ls2019-par-g4-2', familyId: 'ls2019-fam-4', memberId: 'ls2019-mem-p4-2', parentName: 'Shalom', role: 'mother', phoneNumber: '0946736517' },
    ],
    members: [
      { id: 'ls2019-mem-g4-01', familyId: 'ls2019-fam-4', fullName: 'Eyuel (Batch 18)', phoneNumber: '0970907201' },
      { id: 'ls2019-mem-g4-02', familyId: 'ls2019-fam-4', fullName: 'Mery (Batch 18)', phoneNumber: '0980214145' },
      { id: 'ls2019-mem-g4-03', familyId: 'ls2019-fam-4', fullName: 'Radet (Batch 18)', phoneNumber: '0967356447' },
      { id: 'ls2019-mem-g4-04', familyId: 'ls2019-fam-4', fullName: 'Yohanis (Batch 18)', phoneNumber: '0972053358' },
      { id: 'ls2019-mem-g4-05', familyId: 'ls2019-fam-4', fullName: 'Dagim (Batch 17)', phoneNumber: '0945202453' },
      { id: 'ls2019-mem-g4-06', familyId: 'ls2019-fam-4', fullName: 'Nabiyu (Batch 17)', phoneNumber: '0964946244' },
      { id: 'ls2019-mem-g4-07', familyId: 'ls2019-fam-4', fullName: 'Abnet (Batch 17)', phoneNumber: '0991023163' },
      { id: 'ls2019-mem-g4-08', familyId: 'ls2019-fam-4', fullName: 'Kirubel (Batch 16)', phoneNumber: '0964807534' },
      { id: 'ls2019-mem-g4-09', familyId: 'ls2019-fam-4', fullName: 'Tontush (Batch 16)', phoneNumber: '0986246688' },
      { id: 'ls2019-mem-g4-10', familyId: 'ls2019-fam-4', fullName: 'Kanu (Batch 15)', phoneNumber: '0923216746' },
      { id: 'ls2019-mem-p4-1', familyId: 'ls2019-fam-4', fullName: 'Nati', phoneNumber: '0986346343', isParent: true, addedOrder: 8 },
      { id: 'ls2019-mem-p4-2', familyId: 'ls2019-fam-4', fullName: 'Shalom', phoneNumber: '0946736517', isParent: true, addedOrder: 9 },
    ],
  },
  {
    id: 'ls2019-fam-5',
    name: 'Group 5 (Asme & Nardi)',
    parents: [
      { id: 'ls2019-par-g5-1', familyId: 'ls2019-fam-5', memberId: 'ls2019-mem-p5-1', parentName: 'Asme', role: 'father', phoneNumber: '0910113474' },
      { id: 'ls2019-par-g5-2', familyId: 'ls2019-fam-5', memberId: 'ls2019-mem-p5-2', parentName: 'Nardi', role: 'mother', phoneNumber: '0923401600' },
    ],
    members: [
      { id: 'ls2019-mem-g5-01', familyId: 'ls2019-fam-5', fullName: 'Meron (Batch 18)', phoneNumber: '0966892167' },
      { id: 'ls2019-mem-g5-02', familyId: 'ls2019-fam-5', fullName: 'Raqiq (Batch 18)', phoneNumber: '0996964577' },
      { id: 'ls2019-mem-g5-03', familyId: 'ls2019-fam-5', fullName: 'Alemu (Batch 18)', phoneNumber: '0997412088' },
      { id: 'ls2019-mem-g5-04', familyId: 'ls2019-fam-5', fullName: 'Temu (Batch 17)', phoneNumber: null },
      { id: 'ls2019-mem-g5-05', familyId: 'ls2019-fam-5', fullName: 'Nahom (Batch 17)', phoneNumber: '0933817231' },
      { id: 'ls2019-mem-g5-06', familyId: 'ls2019-fam-5', fullName: 'Yosef (Yoset) (Batch 16)', phoneNumber: '0945184993' },
      { id: 'ls2019-mem-g5-07', familyId: 'ls2019-fam-5', fullName: 'Aman (Batch 16)', phoneNumber: '0952974733' },
      { id: 'ls2019-mem-g5-08', familyId: 'ls2019-fam-5', fullName: 'Iyasu (Batch 16)', phoneNumber: null },
      { id: 'ls2019-mem-g5-09', familyId: 'ls2019-fam-5', fullName: 'Ruhama', phoneNumber: '0972260409' },
      { id: 'ls2019-mem-p5-1', familyId: 'ls2019-fam-5', fullName: 'Asme', phoneNumber: '0910113474', isParent: true, addedOrder: 10 },
      { id: 'ls2019-mem-p5-2', familyId: 'ls2019-fam-5', fullName: 'Nardi', phoneNumber: '0923401600', isParent: true, addedOrder: 11 },
    ],
  },
  {
    id: 'ls2019-fam-6',
    name: 'Group 6 (Aman 16 & Flagot)',
    parents: [
      { id: 'ls2019-par-g6-1', familyId: 'ls2019-fam-6', memberId: 'ls2019-mem-g6-05', parentName: 'Aman 16', role: 'father', phoneNumber: '0956942465' },
      { id: 'ls2019-par-g6-2', familyId: 'ls2019-fam-6', memberId: 'ls2019-mem-p6-2', parentName: 'Flagot', role: 'mother', phoneNumber: '0945358011' },
    ],
    members: [
      { id: 'ls2019-mem-g6-01', familyId: 'ls2019-fam-6', fullName: 'Efrata (Etrata) (Batch 18)', phoneNumber: '0909818284' },
      { id: 'ls2019-mem-g6-02', familyId: 'ls2019-fam-6', fullName: 'Mikiyas (Batch 18)', phoneNumber: '0955823902' },
      { id: 'ls2019-mem-g6-03', familyId: 'ls2019-fam-6', fullName: 'Sami (Batch 18)', phoneNumber: '0917548906' },
      { id: 'ls2019-mem-g6-04', familyId: 'ls2019-fam-6', fullName: 'Dibo (Batch 17)', phoneNumber: '0922949430' },
      { id: 'ls2019-mem-g6-05', familyId: 'ls2019-fam-6', fullName: 'Aman 16', phoneNumber: '0956942465', isParent: true },
      { id: 'ls2019-mem-g6-06', familyId: 'ls2019-fam-6', fullName: 'Mahi (Batch 16)', phoneNumber: '0986522161' },
      { id: 'ls2019-mem-g6-07', familyId: 'ls2019-fam-6', fullName: 'Yosef CS (Batch 16)', phoneNumber: '0934316609' },
      { id: 'ls2019-mem-g6-08', familyId: 'ls2019-fam-6', fullName: 'Wongel', phoneNumber: '0921811015' },
      { id: 'ls2019-mem-p6-1', familyId: 'ls2019-fam-6', fullName: 'Kute', phoneNumber: '+251707197595 / 0908093897', addedOrder: 12 },
      { id: 'ls2019-mem-p6-2', familyId: 'ls2019-fam-6', fullName: 'Flagot', phoneNumber: '0945358011', isParent: true, addedOrder: 13 },
      { id: 'ls2019-mem-g6-09', familyId: 'ls2019-fam-6', fullName: 'Bety (Batch 17)', phoneNumber: '0929796359', addedOrder: 20 },
    ],
  },
  {
    id: 'ls2019-fam-7',
    name: 'Group 7 (Dave & Sisay)',
    parents: [
      { id: 'ls2019-par-g7-1', familyId: 'ls2019-fam-7', memberId: 'ls2019-mem-p7-1', parentName: 'Dave', role: 'father', phoneNumber: '0920635873' },
      { id: 'ls2019-par-g7-2', familyId: 'ls2019-fam-7', memberId: 'ls2019-mem-p7-2', parentName: 'Sisay', role: 'mother', phoneNumber: '0993750684' },
    ],
    members: [
      { id: 'ls2019-mem-g7-01', familyId: 'ls2019-fam-7', fullName: 'Iskindir (Batch 18)', phoneNumber: '0964753793' },
      { id: 'ls2019-mem-g7-02', familyId: 'ls2019-fam-7', fullName: 'Mintesnot (Batch 18)', phoneNumber: '0916202758' },
      { id: 'ls2019-mem-g7-03', familyId: 'ls2019-fam-7', fullName: 'Rut (Batch 18)', phoneNumber: '0972888992' },
      { id: 'ls2019-mem-g7-04', familyId: 'ls2019-fam-7', fullName: 'Grum (Batch 17)', phoneNumber: '0967554352' },
      { id: 'ls2019-mem-g7-05', familyId: 'ls2019-fam-7', fullName: 'Kaleb (Batch 17)', phoneNumber: '0961140805' },
      { id: 'ls2019-mem-g7-06', familyId: 'ls2019-fam-7', fullName: 'Abeni (Batch 16)', phoneNumber: '0937350481' },
      { id: 'ls2019-mem-g7-07', familyId: 'ls2019-fam-7', fullName: 'Naol (Batch 16)', phoneNumber: '0910122846' },
      { id: 'ls2019-mem-g7-08', familyId: 'ls2019-fam-7', fullName: 'Robera (Roben) (Batch 16)', phoneNumber: '0955701422' },
      { id: 'ls2019-mem-p7-1', familyId: 'ls2019-fam-7', fullName: 'Dave', phoneNumber: '0920635873', isParent: true, addedOrder: 14 },
      { id: 'ls2019-mem-p7-2', familyId: 'ls2019-fam-7', fullName: 'Sisay', phoneNumber: '0993750684', isParent: true, addedOrder: 15 },
    ],
  },
  {
    id: 'ls2019-fam-8',
    name: 'Group 8 (Abeni 17 & Mahi)',
    parents: [
      { id: 'ls2019-par-g8-1', familyId: 'ls2019-fam-8', memberId: 'ls2019-mem-p8-1', parentName: 'Abeni 17', role: 'father', phoneNumber: '0930486514' },
      { id: 'ls2019-par-g8-2', familyId: 'ls2019-fam-8', memberId: 'ls2019-mem-p8-2', parentName: 'Mahi', role: 'mother', phoneNumber: '0964520010' },
    ],
    members: [
      { id: 'ls2019-mem-g8-01', familyId: 'ls2019-fam-8', fullName: 'Hermela (Batch 18)', phoneNumber: '0997236574' },
      { id: 'ls2019-mem-g8-02', familyId: 'ls2019-fam-8', fullName: 'Minte (sani) (Batch 18)', phoneNumber: '0926509009' },
      { id: 'ls2019-mem-g8-03', familyId: 'ls2019-fam-8', fullName: 'Tamirat (Batch 18)', phoneNumber: '0945152942' },
      { id: 'ls2019-mem-g8-04', familyId: 'ls2019-fam-8', fullName: 'Abinet (Batch 17)', phoneNumber: '0977793834' },
      { id: 'ls2019-mem-g8-05', familyId: 'ls2019-fam-8', fullName: 'Idil (Batch 17)', phoneNumber: '0982410821' },
      { id: 'ls2019-mem-g8-06', familyId: 'ls2019-fam-8', fullName: 'Takeba (Batch 17)', phoneNumber: null },
      { id: 'ls2019-mem-g8-07', familyId: 'ls2019-fam-8', fullName: 'Dare (Batch 16)', phoneNumber: '0923377346' },
      { id: 'ls2019-mem-g8-08', familyId: 'ls2019-fam-8', fullName: 'Redison', phoneNumber: '0938046302' },
      { id: 'ls2019-mem-p8-1', familyId: 'ls2019-fam-8', fullName: 'Abeni 17', phoneNumber: '0930486514', isParent: true, addedOrder: 16 },
      { id: 'ls2019-mem-p8-2', familyId: 'ls2019-fam-8', fullName: 'Mahi', phoneNumber: '0964520010', isParent: true, addedOrder: 17 },
      { id: 'ls2019-mem-g8-09', familyId: 'ls2019-fam-8', fullName: 'Mihret Nagesa (Batch 18)', phoneNumber: '0916835568', addedOrder: 22 },
      { id: 'ls2019-mem-g8-10', familyId: 'ls2019-fam-8', fullName: 'Roben (Batch 16)', phoneNumber: '0953771374', addedOrder: 23 },
    ],
  },
  {
    id: 'ls2019-fam-9',
    name: 'Group 9 (Gize & Abigu)',
    parents: [
      { id: 'ls2019-par-g9-1', familyId: 'ls2019-fam-9', memberId: 'ls2019-mem-p9-1', parentName: 'Gize', role: 'father', phoneNumber: '0964953062 / 0994151598' },
      { id: 'ls2019-par-g9-2', familyId: 'ls2019-fam-9', memberId: 'ls2019-mem-p9-2', parentName: 'Abigu', role: 'mother', phoneNumber: '0913380801' },
    ],
    members: [
      { id: 'ls2019-mem-g9-02', familyId: 'ls2019-fam-9', fullName: 'Minte (Batch 18)', phoneNumber: null },
      { id: 'ls2019-mem-g9-04', familyId: 'ls2019-fam-9', fullName: 'Asere (Batch 17)', phoneNumber: '0973349398' },
      { id: 'ls2019-mem-g9-05', familyId: 'ls2019-fam-9', fullName: 'Kiyya (Batch 17)', phoneNumber: '0938889384' },
      { id: 'ls2019-mem-g9-06', familyId: 'ls2019-fam-9', fullName: 'Thion (Tinishua) (Batch 17)', phoneNumber: '0935954982' },
      { id: 'ls2019-mem-g9-07', familyId: 'ls2019-fam-9', fullName: 'Dina (Batch 16)', phoneNumber: '0916341615' },
      { id: 'ls2019-mem-g9-08', familyId: 'ls2019-fam-9', fullName: 'Moges (Batch 17)', phoneNumber: '0974598146' },
      { id: 'ls2019-mem-p9-1', familyId: 'ls2019-fam-9', fullName: 'Gize', phoneNumber: '0964953062 / 0994151598', isParent: true, addedOrder: 18 },
      { id: 'ls2019-mem-p9-2', familyId: 'ls2019-fam-9', fullName: 'Abigu', phoneNumber: '0913380801', isParent: true, addedOrder: 19 },
      { id: 'ls2019-mem-g9-09', familyId: 'ls2019-fam-9', fullName: 'Efrata (Batch 18)', phoneNumber: '0928397729', addedOrder: 24 },
    ],
  },
]

/**
 * Known previous directory spellings replaced by canonical names above.
 * Used by live Firestore auto-sync to apply one-time spelling/parent corrections
 * without overwriting any later manual edits made by leaders.
 */
export const LOVE_SHARE_2019_LEGACY_FAMILY_NAMES: Record<string, readonly string[]> = {
  'ls2019-fam-6': ['Group 6 (Kute & Flagot)'],
  'ls2019-fam-7': ['Group 7 (Dave & Sis)'],
}

export const LOVE_SHARE_2019_LEGACY_PARENT_NAMES: Record<string, readonly string[]> = {
  'ls2019-par-g6-1': ['Kute'],
  'ls2019-par-g7-2': ['Sis'],
}

export const LOVE_SHARE_2019_LEGACY_MEMBER_NAMES: Record<string, readonly string[]> = {
  'ls2019-mem-g3-04': ['Tsigereda (Tsisereda) (Batch 18)'],
  'ls2019-mem-g6-05': ['Aman (Batch 16)'],
  'ls2019-mem-g6-07': ['Yosef CS (Yoset CS) (Batch 16)'],
  'ls2019-mem-g7-02': ['Mintesnot (meb) (Batch 18)'],
  'ls2019-mem-g7-05': ['Caleb (Batch 17)'],
  'ls2019-mem-g8-06': ['Tereba (Batch 17)'],
  'ls2019-mem-g8-08': ['Redion (Redson)'],
  'ls2019-mem-g9-02': ['Minte (abis) (Batch 18)'],
  'ls2019-mem-g9-06': ['Thion Tinsae (Tiniso) (Batch 17)'],
}

/**
 * Confirmed duplicate canonical records retired from the directory.
 * Keeping their retired 3-digit code slots listed here guarantees every surviving member
 * retains their exact original 3-digit login code without shifting.
 */
export const LOVE_SHARE_2019_RETIRED_DUPLICATE_MAP: Record<
  string,
  { survivingMemberId: string | null; retiredCode: string; reason: string }
> = {
  'ls2019-mem-g1-01': {
    survivingMemberId: null,
    retiredCode: '101',
    reason: 'Duplicate of Thoone (Batch 18) (removed as not present)',
  },
  'ls2019-mem-g2-05': {
    survivingMemberId: 'ls2019-mem-p8-2',
    retiredCode: '115',
    reason: 'Duplicate of Group 8 Mother Mahi (0964520010)',
  },
  'ls2019-mem-g3-06': {
    survivingMemberId: null,
    retiredCode: '124',
    reason: 'Removed: Yalew Belete (Batch 17) is not present',
  },
  'ls2019-mem-g9-01': {
    survivingMemberId: 'ls2019-mem-g1-03',
    retiredCode: '171',
    reason: 'Duplicate of Etsub (Batch 18) in Group 1 (0904825253)',
  },
  'ls2019-mem-g9-03': {
    survivingMemberId: null,
    retiredCode: '173',
    reason: 'Removed: Thoone (Batch 18) is not present',
  },
  'ls2019-mem-g6-10': {
    survivingMemberId: 'ls2019-mem-g5-01',
    retiredCode: '199',
    reason: 'Duplicate of Meron (Batch 18) in Group 5 (0966892167)',
  },
}

/**
 * One-time phone corrections for canonical members who previously carried a copied
 * duplicate phone number. Live Firestore sync only applies a correction if the stored
 * phone still matches the legacy duplicate, preserving any later manual leader edits.
 */
export const LOVE_SHARE_2019_PHONE_CORRECTIONS: Record<
  string,
  { legacyDuplicatePhone: string; correctedPhone: string | null; reason: string }
> = {
  'ls2019-mem-g5-01': {
    legacyDuplicatePhone: '0980214145',
    correctedPhone: '0966892167',
    reason: 'Replaced Mery copied phone with Meron real phone (0966892167)',
  },
  'ls2019-mem-g9-02': {
    legacyDuplicatePhone: '0913380801',
    correctedPhone: null,
    reason: 'Cleared Group 9 Mother Abigu phone copied onto Minte (Batch 18)',
  },
  'ls2019-mem-g8-06': {
    legacyDuplicatePhone: '0968895356',
    correctedPhone: null,
    reason: 'Cleared Group 3 Tereba phone duplicated onto Takeba (Batch 17)',
  },
  'ls2019-mem-g5-08': {
    legacyDuplicatePhone: '0965925455',
    correctedPhone: null,
    reason: 'Cleared Group 3 Kaleb phone duplicated onto Iyasu (Batch 16)',
  },
  'ls2019-mem-g5-04': {
    legacyDuplicatePhone: '0941792058',
    correctedPhone: null,
    reason: 'Cleared Fenu phone (0941792058) previously attached to Temu (Batch 17)',
  },
}

export function isLegacyFamilyName(familyId: string, currentName: unknown): boolean {
  if (typeof currentName !== 'string') return false
  return Boolean(LOVE_SHARE_2019_LEGACY_FAMILY_NAMES[familyId]?.includes(currentName))
}

export function isLegacyParentName(parentId: string, currentName: unknown): boolean {
  if (typeof currentName !== 'string') return false
  return Boolean(LOVE_SHARE_2019_LEGACY_PARENT_NAMES[parentId]?.includes(currentName))
}

export function isLegacyMemberName(memberId: string, currentName: unknown): boolean {
  if (typeof currentName !== 'string') return false
  return Boolean(LOVE_SHARE_2019_LEGACY_MEMBER_NAMES[memberId]?.includes(currentName))
}

export function getLoveShare2019Summary() {
  const familyCount = LOVE_SHARE_2019_GROUPS.length
  const parentCount = LOVE_SHARE_2019_GROUPS.reduce((sum, g) => sum + g.parents.length, 0)
  const memberCount = LOVE_SHARE_2019_GROUPS.reduce((sum, g) => sum + g.members.length, 0)
  const phoneCount = LOVE_SHARE_2019_GROUPS.reduce(
    (sum, g) => sum + g.members.filter((m) => Boolean(m.phoneNumber)).length,
    0,
  )
  return { familyCount, parentCount, memberCount, phoneCount }
}
