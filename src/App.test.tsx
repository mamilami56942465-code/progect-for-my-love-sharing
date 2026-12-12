import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import App from './App'
import { demoMembers } from './data/memberModel'
import type { Member } from './data/memberModel'
import type { Family, FamilyParentAssignment } from './data/familyModel'

beforeEach(() => {
  window.localStorage.clear()
})

function memberRows() {
  return within(screen.getByRole('region', { name: /member directory results/i }))
    .getAllByRole('button')
}

describe('member management prototype', () => {
  it('opens the directory and searches partial names without case sensitivity', () => {
    render(<App />)

    expect(screen.getByRole('heading', { name: 'Members' })).toBeInTheDocument()
    expect(screen.getByText('Showing 120 of 120 members')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('searchbox', { name: /search members/i }), {
      target: { value: '  mEkOnNeN  ' },
    })

    expect(memberRows().length).toBeGreaterThan(0)
    expect(memberRows().every((row) => /Mekonnen/i.test(row.getAttribute('aria-label') ?? ''))).toBe(true)
    expect(screen.getByRole('button', { name: /clear search and filters/i })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /clear search and filters/i }))
    expect(screen.getByText('Showing 120 of 120 members')).toBeInTheDocument()
  })

  it('combines a surname search with the unassigned active filter', () => {
    render(<App />)

    fireEvent.change(screen.getByRole('searchbox', { name: /search members/i }), {
      target: { value: 'Abebe' },
    })
    fireEvent.change(screen.getByRole('combobox', { name: /filter members/i }), {
      target: { value: 'unassigned' },
    })

    expect(memberRows().length).toBeGreaterThan(0)
    expect(memberRows().every((row) => /active; unassigned/i.test(row.getAttribute('aria-label') ?? ''))).toBe(true)
    expect(memberRows().every((row) => /Abebe/i.test(row.getAttribute('aria-label') ?? ''))).toBe(true)
  })

  it('filters active and inactive records', () => {
    render(<App />)
    const filter = screen.getByRole('combobox', { name: /filter members/i })

    fireEvent.change(filter, { target: { value: 'active' } })
    expect(memberRows().length).toBe(108)
    expect(memberRows().every((row) => /; active;/i.test(row.getAttribute('aria-label') ?? ''))).toBe(true)

    fireEvent.change(filter, { target: { value: 'inactive' } })
    expect(memberRows().length).toBe(12)
    expect(memberRows().every((row) => /; inactive;/i.test(row.getAttribute('aria-label') ?? ''))).toBe(true)
  })

  it('shows distinct search and filter empty states with a clear action', () => {
    render(<App />)
    const search = screen.getByRole('searchbox', { name: /search members/i })
    const filter = screen.getByRole('combobox', { name: /filter members/i })

    fireEvent.change(search, { target: { value: 'No Such Person' } })
    expect(screen.getByRole('heading', { name: /no members match your search/i })).toBeInTheDocument()

    fireEvent.change(filter, { target: { value: 'inactive' } })
    expect(screen.getByText(/try a different name or clear the current filter/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /reset directory view/i }))
    expect(screen.getByText('Showing 120 of 120 members')).toBeInTheDocument()
  })

  it('opens focused member details and closes with Escape returning focus', () => {
    render(<App />)
    const row = screen.getByRole('button', { name: /view details for Eden Bekele/i })

    fireEvent.click(row)
    const dialog = screen.getByRole('dialog', { name: /member details/i })
    expect(within(dialog).getByText('Eden Bekele')).toBeInTheDocument()
    expect(within(dialog).getByText('Not provided')).toBeInTheDocument()
    expect(within(dialog).getByText('Unassigned')).toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(row).toHaveFocus()
  })

  it('keeps keyboard focus inside the member form dialog', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }))
    const dialog = screen.getByRole('dialog', { name: /add member/i })
    const first = within(dialog).getByRole('button', { name: 'Close member form' })
    const last = within(dialog).getByRole('button', { name: 'Add member' })

    first.focus()
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(last).toHaveFocus()

    fireEvent.keyDown(document, { key: 'Tab' })
    expect(first).toHaveFocus()
  })

  it('adds a trimmed active member with no phone or family assignment', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }))
    const dialog = screen.getByRole('dialog', { name: /add member/i })

    fireEvent.change(within(dialog).getByLabelText(/full name/i), {
      target: { value: '  New Demo Member  ' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add member' }))

    const newRow = screen.getByRole('button', {
      name: /view details for New Demo Member; active; unassigned/i,
    })
    expect(newRow).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/added to this demo roster/i)

    fireEvent.click(newRow)
    const details = screen.getByRole('dialog', { name: /member details/i })
    expect(within(details).getByText('Active')).toBeInTheDocument()
    expect(within(details).getByText('Unassigned')).toBeInTheDocument()
    expect(within(details).getByText('Not provided')).toBeInTheDocument()
  })

  it('rejects a whitespace-only name with an associated accessible error', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }))
    const dialog = screen.getByRole('dialog', { name: /add member/i })
    const nameInput = within(dialog).getByLabelText(/full name/i)

    fireEvent.change(nameInput, { target: { value: '   ' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add member' }))

    expect(screen.getByRole('alert')).toHaveTextContent(/enter a member name/i)
    expect(nameInput).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('dialog', { name: /add member/i })).toBeInTheDocument()
  })

  it('shows a non-blocking phone-format warning and preserves the entered value', () => {
    render(<App initialMembers={[]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add first member' }))
    const dialog = screen.getByRole('dialog', { name: /add member/i })
    fireEvent.change(within(dialog).getByLabelText(/full name/i), {
      target: { value: 'Phone Demo Member' },
    })
    fireEvent.change(within(dialog).getByLabelText(/phone number/i), {
      target: { value: 'call me' },
    })

    expect(within(dialog).getByRole('status')).toHaveTextContent(/saved as entered/i)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add member' }))
    fireEvent.click(screen.getByRole('button', {
      name: /view details for Phone Demo Member; active; unassigned/i,
    }))
    expect(
      within(screen.getByRole('dialog', { name: /member details/i })).getByText('call me'),
    ).toBeInTheDocument()
  })

  it('warns about likely duplicates but lets the leader continue', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }))
    const dialog = screen.getByRole('dialog', { name: /add member/i })
    fireEvent.change(within(dialog).getByLabelText(/full name/i), {
      target: { value: ' abebe alemu ' },
    })

    expect(screen.getByRole('status')).toHaveTextContent(/possible duplicate/i)
    fireEvent.click(within(dialog).getByRole('button', { name: /add anyway/i }))
    expect(memberRows().filter((row) =>
      row.getAttribute('aria-label') === 'View details for abebe alemu; active; unassigned',
    )).toHaveLength(1)
  })

  it('edits name, phone, and status while preserving other records', () => {
    const initialMembers: Member[] = [
      { id: 'eden-id', fullName: 'Eden Bekele', status: 'active', familyId: null },
      { id: 'hana-id', fullName: 'Hana Girma', status: 'active', familyId: null },
    ]
    render(<App initialMembers={initialMembers} />)

    fireEvent.click(screen.getByRole('button', { name: /view details for Eden Bekele/i }))
    let details = screen.getByRole('dialog', { name: /member details/i })
    fireEvent.click(within(details).getByRole('button', { name: 'Edit member' }))
    let editDialog = screen.getByRole('dialog', { name: /edit member/i })
    fireEvent.change(within(editDialog).getByLabelText(/full name/i), {
      target: { value: '  Eden Changed  ' },
    })
    fireEvent.change(within(editDialog).getByLabelText(/phone number/i), {
      target: { value: ' +251 911 123 456 ' },
    })
    fireEvent.change(within(editDialog).getByLabelText('Status'), { target: { value: 'inactive' } })
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Save changes' }))
    const confirmation = screen.getByRole('dialog', { name: /inactivate this member/i })
    expect(within(confirmation).getByText(/clear their family assignment/i)).toBeInTheDocument()
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Inactivate member' }))

    details = screen.getByRole('dialog', { name: /member details/i })
    expect(within(details).getByText('Eden Changed')).toBeInTheDocument()
    expect(within(details).getByText('+251 911 123 456')).toBeInTheDocument()
    expect(within(details).getByText('Inactive')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/member inactivated/i)

    fireEvent.click(screen.getByRole('button', { name: 'Close member details' }))
    fireEvent.click(screen.getByRole('button', { name: 'Overview' }))
    expect(screen.getByRole('button', { name: '1 inactive members' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '1 active members' })).toBeInTheDocument()
    expect(initialMembers[0]).toEqual({
      id: 'eden-id',
      fullName: 'Eden Bekele',
      status: 'active',
      familyId: null,
    })
    expect(initialMembers[1].fullName).toBe('Hana Girma')
  })

  it('allows a member phone number to be cleared', () => {
    const initialMembers: Member[] = [
      {
        id: 'eden-id',
        fullName: 'Eden Bekele',
        phoneNumber: '+251 911 123 456',
        status: 'active',
        familyId: null,
      },
    ]
    render(<App initialMembers={initialMembers} />)

    fireEvent.click(screen.getByRole('button', { name: /view details for Eden Bekele/i }))
    const details = screen.getByRole('dialog', { name: /member details/i })
    fireEvent.click(within(details).getByRole('button', { name: 'Edit member' }))
    const editDialog = screen.getByRole('dialog', { name: /edit member/i })
    fireEvent.change(within(editDialog).getByLabelText(/phone number/i), { target: { value: '' } })
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Save changes' }))

    expect(
      within(screen.getByRole('dialog', { name: /member details/i })).getByText('Not provided'),
    ).toBeInTheDocument()
  })

  it('shows a useful empty-directory state when no records exist', () => {
    render(<App initialMembers={[]} />)

    expect(screen.getByRole('heading', { name: /no members yet/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add first member' }))
    expect(screen.getByRole('dialog', { name: /add member/i })).toBeInTheDocument()
  })

  it('uses the same member collection for navigation and shows derived overview counts', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Overview' }))

    expect(screen.getByRole('heading', { name: 'Overview' })).toBeInTheDocument()
    expect(screen.getByText(/saved records remain in this browser's local storage/i)).toBeInTheDocument()
    expect(screen.getByText(/not shared with other people or devices/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '108 active members' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '12 inactive members' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '108 unassigned active' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '12 inactive members' }))
    expect(screen.getByRole('heading', { name: 'Members' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: /filter members/i })).toHaveValue('inactive')
  })

  it('shows active families needing parent review and opens the first family without assigning anyone', () => {
    render(<App
      initialMembers={[]}
      initialFamilies={[
        ...familyFixture,
        { id: 'archived-family', name: 'Archived House', status: 'archived' },
      ]}
    />)
    fireEvent.click(screen.getByRole('button', { name: 'Overview' }))

    const review = screen.getByRole('region', { name: 'Family parent review' })
    expect(within(review).getByText('2 active families need parent review')).toBeInTheDocument()
    fireEvent.click(within(review).getByRole('button', { name: 'Review families' }))

    expect(screen.getByRole('heading', { name: 'Olive Grove' })).toBeInTheDocument()
    expect(screen.getByText('Needs parent review')).toBeInTheDocument()
    const familyList = within(screen.getByRole('region', { name: 'Family list' }))
    expect(familyList.getByRole('button', { name: /Olive Grove/ }))
      .toHaveAttribute('aria-current', 'true')
    expect(familyList.getByRole('button', { name: /Cedar House/ }))
      .not.toHaveAttribute('aria-current', 'true')
  })

  it('previews a member profile, own points, and assigned-family names without exposing peer scores', () => {
    const previewMembers: Member[] = [
      { id: 'preview-one', fullName: 'Synthetic Member One', status: 'active', familyId: 'family-one' },
      { id: 'preview-friend', fullName: 'Synthetic Family Friend', status: 'active', familyId: 'family-one' },
      { id: 'preview-other', fullName: 'Synthetic Other Family Member', status: 'active', familyId: 'family-two' },
    ]
    render(<App initialMembers={previewMembers} initialFamilies={familyFixture} />)

    fireEvent.click(screen.getByRole('button', { name: 'My view' }))

    expect(screen.getByRole('heading', { name: 'My view' })).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent(/not sign-in or privacy protection/i)
    expect(screen.getByRole('heading', { name: 'Synthetic Member One' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Your profile' })).toHaveTextContent('50')

    const family = screen.getByRole('region', { name: 'Olive Grove' })
    expect(within(family).getByText('Olive Grove')).toBeInTheDocument()
    expect(within(family).getByText('Synthetic Family Friend')).toBeInTheDocument()
    expect(within(family).queryByText('Synthetic Other Family Member')).not.toBeInTheDocument()
    expect(within(family).queryByText('50')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'My points history' })).toHaveTextContent('Initial member points')

    fireEvent.change(screen.getByRole('combobox', { name: 'Preview as synthetic member' }), {
      target: { value: 'preview-friend' },
    })
    expect(screen.getByRole('heading', { name: 'Synthetic Family Friend' })).toBeInTheDocument()
  })

  it('does not use real phone numbers in the synthetic initial roster', () => {
    const records: Member[] = demoMembers
    expect(records).toHaveLength(120)
    expect(records.every((member) => !member.phoneNumber)).toBe(true)
    expect(records.every((member) => member.familyId === null)).toBe(true)
  })
})

describe('leader participation prototype', () => {
  it('creates an activity and lets a leader record and correct a member status', () => {
    const syntheticMember: Member = {
      id: 'participation-member',
      fullName: 'Synthetic Participation Member',
      status: 'active',
      familyId: null,
    }
    render(<App initialMembers={[syntheticMember]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Activities' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Start a semester' }), {
      target: { value: 'Synthetic semester' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Start semester' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create activity' }))

    const dialog = screen.getByRole('dialog', { name: /create activity/i })
    fireEvent.change(within(dialog).getByLabelText('Activity name'), {
      target: { value: 'Synthetic Sunday gathering' },
    })
    fireEvent.change(within(dialog).getByLabelText('Date'), {
      target: { value: '2026-10-25' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create activity' }))

    expect(screen.getByRole('heading', { name: 'Synthetic Sunday gathering' })).toBeInTheDocument()
    expect(screen.getByText(/0 of 1 marked.*remain unresolved/i)).toBeInTheDocument()
    const status = screen.getByRole('combobox', {
      name: 'Participation for Synthetic Participation Member',
    })
    fireEvent.change(status, { target: { value: 'absent' } })
    expect(status).toHaveValue('absent')
    expect(screen.getByText(/1 of 1 marked/)).toBeInTheDocument()

    fireEvent.change(status, { target: { value: 'present' } })
    expect(status).toHaveValue('present')
    expect(JSON.parse(
      window.localStorage.getItem('amuecsf-love-sharing-department-demo-v1') ?? 'null',
    )).toMatchObject({
      participation: {
        records: [{
          memberId: 'participation-member',
          activityId: expect.any(String),
          status: 'present',
        }],
      },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Members' }))
    fireEvent.click(screen.getByRole('button', {
      name: /view details for Synthetic Participation Member/i,
    }))
    const history = within(screen.getByRole('region', { name: 'Local history' }))
    expect(history.getByText(/changed from Absent to Present/)).toBeInTheDocument()
    expect(history.getByText(/Points -1: Explicitly recorded unexcused absence/)).toBeInTheDocument()
    expect(history.getByText(/Points \+1: Corrected absence status to present/)).toBeInTheDocument()
    expect(history.getByText(/recorded-by labels are not verified identities/i)).toBeInTheDocument()
  })
})

const familyFixture: Family[] = [
  { id: 'family-one', name: 'Olive Grove', status: 'active' },
  { id: 'family-two', name: 'Cedar House', status: 'active' },
]

const parentFixture: FamilyParentAssignment[] = [
  { id: 'parent-one', familyId: 'family-one', memberId: 'member-one', status: 'current', role: 'mother' },
  { id: 'parent-two', familyId: 'family-two', memberId: 'member-one', status: 'current', role: 'father' },
]

const memberFixture: Member[] = [
  { id: 'member-one', fullName: 'Aster Bekele', status: 'active', familyId: 'family-one' },
  { id: 'member-two', fullName: 'Biruk Alemu', status: 'active', familyId: null },
  { id: 'member-three', fullName: 'Chaltu Girma', status: 'inactive', familyId: null },
]

const unassignedFixture: Member[] = [
  { id: 'member-two', fullName: 'Biruk Alemu', status: 'active', familyId: null },
  { id: 'member-three', fullName: 'Chaltu Girma', status: 'inactive', familyId: null },
]

function openFamilies() {
  fireEvent.click(screen.getByRole('button', { name: 'Families' }))
  expect(screen.getByRole('heading', { name: 'Families' })).toBeInTheDocument()
}

describe('family management prototype', () => {
  it('integrates Families navigation while retaining Overview and Members', () => {
    render(<App initialMembers={[]} />)
    openFamilies()
    expect(screen.getByRole('button', { name: 'Overview' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Members' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Overview' }))
    expect(screen.getByRole('heading', { name: 'Overview' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Members' }))
    expect(screen.getByRole('heading', { name: 'Members' })).toBeInTheDocument()
  })

  it('keeps the final family average visible after closing a semester without offering adjustments', () => {
    render(<App initialMembers={memberFixture} initialFamilies={familyFixture} />)
    fireEvent.click(screen.getByRole('button', { name: 'Activities' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Start a semester' }), {
      target: { value: 'Synthetic semester' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Start semester' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close semester' }))
    const closeDialog = screen.getByRole('dialog', { name: /close this semester/i })
    fireEvent.click(within(closeDialog).getByRole('button', { name: 'Close semester' }))

    openFamilies()
    fireEvent.click(screen.getByRole('button', { name: /Olive Grove/i }))
    const score = screen.getByRole('region', { name: 'Family score' })
    expect(within(score).getByText('Final family average')).toBeInTheDocument()
    expect(within(score).getByText('50.0 points/member')).toBeInTheDocument()
    expect(within(score).getByText(/Final snapshot · Synthetic semester/)).toBeInTheDocument()
    expect(within(score).queryByRole('button', { name: 'Record team points' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Adjust points' })).not.toBeInTheDocument()
  })

  it('shows date and unverified actor metadata for family point transactions', () => {
    const assignedMember: Member = {
      id: 'family-point-member',
      fullName: 'Synthetic Family Point Member',
      status: 'active',
      familyId: 'family-one',
    }
    render(<App initialMembers={[assignedMember]} initialFamilies={[familyFixture[0]]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Activities' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Start a semester' }), {
      target: { value: 'Synthetic semester' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Start semester' }))

    openFamilies()
    fireEvent.click(screen.getByRole('button', { name: /Olive Grove/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Record team points' }))
    const dialog = screen.getByRole('dialog', { name: /record team points/i })
    fireEvent.change(within(dialog).getByLabelText('Points'), { target: { value: '3' } })
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Synthetic shared service' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save adjustment' }))

    const history = screen.getByRole('region', { name: 'Point history' })
    expect(within(history).getByText('Synthetic shared service')).toBeInTheDocument()
    expect(within(history).getByText('+3')).toBeInTheDocument()
    expect(within(history).getByText(/Recorded by \(unverified\): Leader \(local prototype; not authenticated\)/))
      .toBeInTheDocument()
    const metadata = within(history).getByText(/Recorded by \(unverified\)/)
    expect(metadata.textContent).not.toContain('Date not recorded')
  })

  it('creates and renames families, warning but allowing duplicate names', () => {
    render(<App initialMembers={[]} />)
    openFamilies()
    fireEvent.click(screen.getByRole('button', { name: 'Create family' }))
    let dialog = screen.getByRole('dialog', { name: /create family/i })
    fireEvent.change(within(dialog).getByLabelText(/family name/i), {
      target: { value: ' Olive Grove ' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create family' }))
    expect(screen.getByRole('heading', { name: 'Olive Grove' })).toBeInTheDocument()
    expect(screen.getByText('Needs parent review')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Create family' }))
    dialog = screen.getByRole('dialog', { name: /create family/i })
    fireEvent.change(within(dialog).getByLabelText(/family name/i), {
      target: { value: 'olive grove' },
    })
    expect(within(dialog).getByRole('status')).toHaveTextContent(/similar name/i)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create family' }))
    expect(screen.getAllByRole('button', { name: /olive grove/i })).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Rename' }))
    dialog = screen.getByRole('dialog', { name: /rename family/i })
    fireEvent.change(within(dialog).getByLabelText(/family name/i), {
      target: { value: 'Olive Circle' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save name' }))
    expect(screen.getByRole('heading', { name: 'Olive Circle' })).toBeInTheDocument()
  })

  it('assigns only active members and updates the family from shared member state', () => {
    render(<App initialMembers={unassignedFixture} initialFamilies={[familyFixture[0]]} />)
    openFamilies()
    fireEvent.click(screen.getByRole('button', { name: /Olive Grove/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Assign member' }))
    const dialog = screen.getByRole('dialog', { name: /assign a member/i })
    const memberSelect = within(dialog).getByLabelText('Member')
    expect(within(memberSelect).queryByRole('option', { name: /Chaltu Girma/i })).not.toBeInTheDocument()
    fireEvent.change(memberSelect, { target: { value: 'member-two' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }))

    expect(screen.getByRole('button', { name: /Biruk Alemu/i })).toBeInTheDocument()
    expect(screen.getAllByText(/1\s+members\s+·\s+0\s+parents/)).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Members' }))
    expect(screen.getByRole('button', {
      name: /view details for Biruk Alemu; active; assigned/i,
    })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {
      name: /view details for Biruk Alemu; active; assigned/i,
    }))
    expect(within(screen.getByRole('region', { name: 'Local history' }))
      .getByText('Assigned to Olive Grove')).toBeInTheDocument()
  })

  it('requires explicit confirmation to reassign and leaves state unchanged on cancel', () => {
    render(<App
      initialMembers={memberFixture}
      initialFamilies={familyFixture}
      initialParentAssignments={parentFixture}
    />)
    openFamilies()
    fireEvent.click(screen.getByRole('button', { name: /Cedar House/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Assign member' }))
    let dialog = screen.getByRole('dialog', { name: /assign a member/i })
    fireEvent.change(within(dialog).getByLabelText('Member'), { target: { value: 'member-one' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }))
    dialog = screen.getByRole('dialog', { name: /confirm family reassignment/i })
    expect(dialog).toHaveTextContent(/Olive Grove to Cedar House/i)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(within(screen.getByRole('button', { name: /Cedar House/i }).closest('section') ?? document.body)
      .getByText(/0\s+members\s+·\s+1\s+parents/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Assign member' }))
    dialog = screen.getByRole('dialog', { name: /assign a member/i })
    fireEvent.change(within(dialog).getByLabelText('Member'), { target: { value: 'member-one' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: /confirm family reassignment/i }))
      .getByRole('button', { name: 'Move member' }))
    expect(screen.getByRole('button', { name: /Aster Bekele/i })).toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: /Cedar House/i }).closest('section') ?? document.body)
      .getByText(/1\s+members\s+·\s+1\s+parents/)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/family assignment was changed/i)
  })

  it('confirms unassignment and retains the member record', () => {
    render(<App initialMembers={memberFixture} initialFamilies={[familyFixture[0]]} />)
    openFamilies()
    fireEvent.click(screen.getByRole('button', { name: /Olive Grove/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Unassign' }))
    const dialog = screen.getByRole('dialog', { name: /unassign this member/i })
    expect(dialog).toHaveTextContent(/remain in the department directory/i)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Unassign member' }))
    expect(screen.getByText(/no members are currently assigned/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Members' }))
    expect(screen.getByRole('button', {
      name: /view details for Aster Bekele; active; unassigned/i,
    })).toBeInTheDocument()
  })

  it('adds and removes parent responsibility without changing ordinary membership', () => {
    render(<App
      initialMembers={memberFixture}
      initialFamilies={familyFixture}
    />)
    openFamilies()
    fireEvent.click(screen.getByRole('button', { name: /Olive Grove/i }))
    fireEvent.change(screen.getByLabelText('Select an active member'), {
      target: { value: 'member-two' },
    })
    fireEvent.change(screen.getByLabelText('Parent responsibility'), {
      target: { value: 'father' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add parent' }))
    expect(screen.getByText('Biruk Alemu · Father')).toBeInTheDocument()
    expect(screen.queryByText('Needs parent review')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'End responsibility' }))
    const dialog = screen.getByRole('dialog', { name: /end this parent responsibility/i })
    expect(dialog).toHaveTextContent(/ordinary family assignment.*unchanged/i)
    fireEvent.click(within(dialog).getByRole('button', { name: 'End responsibility' }))
    expect(screen.getByText('Needs parent review')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Members' }))
    expect(screen.getByRole('button', {
      name: /view details for Biruk Alemu; active; unassigned/i,
    })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {
      name: /view details for Biruk Alemu; active; unassigned/i,
    }))
    const history = within(screen.getByRole('region', { name: 'Local history' }))
    expect(history.getByText(/Father responsibility assigned for Olive Grove/)).toBeInTheDocument()
    expect(history.getByText(/Parent responsibility ended for Olive Grove/)).toBeInTheDocument()
  })

  it('inactivates only after leader confirmation and ends all responsibilities atomically', () => {
    render(<App
      initialMembers={memberFixture}
      initialFamilies={familyFixture}
      initialParentAssignments={parentFixture}
    />)
    fireEvent.click(screen.getByRole('button', { name: /view details for Aster Bekele/i }))
    let dialog = screen.getByRole('dialog', { name: /member details/i })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Edit member' }))
    dialog = screen.getByRole('dialog', { name: /edit member/i })
    fireEvent.change(within(dialog).getByLabelText('Status'), { target: { value: 'inactive' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    dialog = screen.getByRole('dialog', { name: /inactivate this member/i })
    expect(dialog).toHaveTextContent(/end all current parent responsibilities/i)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Inactivate member' }))
    expect(screen.getByRole('dialog', { name: /member details/i })).toHaveTextContent('Inactive')

    fireEvent.click(screen.getByRole('button', { name: 'Close member details' }))
    openFamilies()
    fireEvent.click(screen.getByRole('button', { name: /Olive Grove/i }))
    expect(within(screen.getByRole('heading', { name: 'Olive Grove' }).closest('section') ?? document.body)
      .getByText(/0\s+members\s+·\s+0\s+parents/)).toBeInTheDocument()
    expect(screen.getByText('Needs parent review')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Cedar House/i }))
    expect(within(screen.getByRole('heading', { name: 'Cedar House' }).closest('section') ?? document.body)
      .getByText('0 members · 0 parents')).toBeInTheDocument()
    expect(screen.getByText('Needs parent review')).toBeInTheDocument()
  })

  it('blocks archive with unresolved relationships and archives an empty family non-destructively', () => {
    render(<App initialMembers={memberFixture} initialFamilies={[familyFixture[0]]} />)
    openFamilies()
    fireEvent.click(screen.getByRole('button', { name: /Olive Grove/i }))
    expect(screen.getByRole('button', { name: 'Archive' })).toBeDisabled()
    expect(screen.getByText(/resolve member and parent relationships/i)).toBeInTheDocument()
  })

  it('archives an empty family while retaining it in the archived view', () => {
    render(<App initialMembers={[]} initialFamilies={[familyFixture[0]]} />)
    openFamilies()
    fireEvent.click(screen.getByRole('button', { name: /Olive Grove/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }))
    const dialog = screen.getByRole('dialog', { name: /archive this family/i })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Archive family' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show archived' }))
    expect(screen.getByRole('button', { name: /Olive Grove/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Olive Grove/i }))
    expect(screen.getByText('Archived family')).toBeInTheDocument()
  })

  it('requires confirmation before marking the entire activity roster present', () => {
    const syntheticMember: Member = {
      id: 'bulk-member',
      fullName: 'Synthetic Bulk Member',
      status: 'active',
      familyId: null,
    }
    render(<App initialMembers={[syntheticMember]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Activities' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Start a semester' }), {
      target: { value: 'Synthetic semester' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Start semester' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create activity' }))

    const activityDialog = screen.getByRole('dialog', { name: /create activity/i })
    fireEvent.change(within(activityDialog).getByLabelText('Activity name'), {
      target: { value: 'Synthetic group activity' },
    })
    fireEvent.change(within(activityDialog).getByLabelText('Date'), {
      target: { value: '2026-10-25' },
    })
    fireEvent.click(within(activityDialog).getByRole('button', { name: 'Create activity' }))

    fireEvent.click(screen.getByRole('button', { name: 'Mark all present' }))
    let confirmation = screen.getByRole('dialog', { name: 'Mark everyone present?' })
    expect(confirmation).toHaveTextContent(/all 1 current roster members as present/i)
    expect(screen.getByRole('combobox', {
      name: 'Participation for Synthetic Bulk Member',
    })).toHaveValue('not-recorded')
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog', { name: 'Mark everyone present?' })).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', {
      name: 'Participation for Synthetic Bulk Member',
    })).toHaveValue('not-recorded')

    fireEvent.click(screen.getByRole('button', { name: 'Mark all present' }))
    confirmation = screen.getByRole('dialog', { name: 'Mark everyone present?' })
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Mark all present' }))
    expect(screen.getByRole('combobox', {
      name: 'Participation for Synthetic Bulk Member',
    })).toHaveValue('present')
  })
})
