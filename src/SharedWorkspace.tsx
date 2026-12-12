import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import App from './App'
import type { DemoAppState } from './data/demoStorage'
import type { Member } from './data/memberModel'
import './SharedWorkspace.css'

type Account = { id: string; email: string; role: 'leader' | 'member' }
type AdminData = DemoAppState & { version: number }
type MemberView = {
  version: number
  profile: { id: string; fullName: string; status: string }
  family: null | {
    id: string
    name: string
    members: Array<{ id: string; fullName: string }>
    parents: Array<{ memberId: string; fullName: string; role: string | null }>
  }
  parentFamilies: Array<{
    family: { id: string; name: string }
    members: Array<{ id: string; fullName: string }>
    coParents: Array<{ memberId: string; fullName: string; role: string | null }>
  }>
  activities: Array<{
    id: string
    name: string
    type: string
    date: string
    familyId: string | null
    participation: string
  }>
  points: {
    semesterName: string | null
    balance: number
    history: Array<{ id: string; amount: number; reason: string; recordedAt: string; source: string }>
  }
}

type AccountRow = {
  id: string
  email: string
  role: 'leader' | 'member'
  memberName: string | null
  active: boolean
  createdAt: string
}
type AuditRow = { id: string; actor: string; action: string; summary: Record<string, unknown>; createdAt: string }

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const response = await fetch(path, { ...init, headers, credentials: 'same-origin' })
  const payload = await response.json() as { error?: string } & T
  if (!response.ok) throw new Error(payload.error ?? `Request failed (${response.status}).`)
  return payload
}

function asState(data: AdminData): DemoAppState {
  return { department: data.department, participation: data.participation }
}

export default function SharedWorkspace() {
  const [account, setAccount] = useState<Account | null>(null)
  const [adminData, setAdminData] = useState<AdminData | null>(null)
  const [memberView, setMemberView] = useState<MemberView | null>(null)
  const [bootstrapRequired, setBootstrapRequired] = useState(false)
  const [bootstrapUnavailable, setBootstrapUnavailable] = useState(false)
  const [checking, setChecking] = useState(true)
  const [error, setError] = useState('')
  const versionRef = useRef(0)
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve())
  const saveBlockedRef = useRef(false)

  const openAccount = useCallback(async (nextAccount: Account) => {
    setChecking(true)
    setError('')
    try {
      if (nextAccount.role === 'leader') {
        const data = await api<AdminData>('/api/app-data')
        versionRef.current = data.version
        saveBlockedRef.current = false
        saveQueueRef.current = Promise.resolve()
        setAdminData(data)
      } else {
        setMemberView(await api<MemberView>('/api/my-view'))
      }
      setAccount(nextAccount)
    } catch (reason) {
      setAccount(null)
      setAdminData(null)
      setMemberView(null)
      setError(reason instanceof Error ? reason.message : 'Could not load the Love Sharing workspace.')
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    void (async () => {
      try {
        const [session, bootstrap] = await Promise.all([
          api<{ account: Account | null }>('/api/auth/session'),
          api<{ required: boolean; unavailable: boolean }>('/api/bootstrap/status'),
        ])
        setBootstrapRequired(bootstrap.required)
        setBootstrapUnavailable(bootstrap.unavailable)
        if (session.account) await openAccount(session.account)
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'The shared service is unavailable.')
      } finally {
        setChecking(false)
      }
    })()
  }, [openAccount])

  const persistState = useCallback((next: DemoAppState): Promise<string | null> => {
    let result: string | null = null
    saveQueueRef.current = saveQueueRef.current.then(async () => {
      if (saveBlockedRef.current) {
        result = 'The shared save stopped after a conflict. Reload the current server data before editing again.'
        return
      }
      try {
        const saved = await api<{ version: number }>('/api/app-data', {
          method: 'PUT',
          body: JSON.stringify({ ...next, expectedVersion: versionRef.current }),
        })
        versionRef.current = saved.version
      } catch (reason) {
        saveBlockedRef.current = true
        result = reason instanceof Error ? reason.message : 'The shared save failed.'
      }
    })
    return saveQueueRef.current.then(() => result)
  }, [])

  const signOut = async () => {
    try { await api('/api/auth/logout', { method: 'POST', body: '{}' }) }
    finally {
      setAccount(null)
      setAdminData(null)
      setMemberView(null)
      setError('')
    }
  }

  if (checking && !account) return <main className="secure-page"><p role="status">Connecting to Love Sharing…</p></main>
  if (!account) return (
    <AuthenticationScreen
      bootstrapRequired={bootstrapRequired}
      bootstrapUnavailable={bootstrapUnavailable}
      error={error}
      onAccount={openAccount}
      onError={setError}
    />
  )
  if (account.role === 'leader' && adminData) return (
    <LeaderWorkspace
      account={account}
      data={adminData}
      error={error}
      onError={setError}
      onPersist={persistState}
      onReload={() => void openAccount(account)}
      onSignOut={() => void signOut()}
    />
  )
  if (account.role === 'member' && memberView) return (
    <MemberWorkspace view={memberView} onSignOut={() => void signOut()} />
  )
  return <main className="secure-page"><p role="alert">{error || 'Your account has no active Love Sharing access.'}</p><button className="button button-secondary" onClick={() => void signOut()}>Sign out</button></main>
}

function AuthenticationScreen({
  bootstrapRequired,
  bootstrapUnavailable,
  error,
  onAccount,
  onError,
}: {
  bootstrapRequired: boolean
  bootstrapUnavailable: boolean
  error: string
  onAccount: (account: Account) => Promise<void>
  onError: (error: string) => void
}) {
  const [mode, setMode] = useState<'login' | 'bootstrap' | 'invite'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [doneMessage, setDoneMessage] = useState('')

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    onError('')
    setDoneMessage('')
    try {
      if (mode === 'login') {
        const result = await api<{ account: Account }>('/api/auth/login', {
          method: 'POST', body: JSON.stringify({ email, password }),
        })
        await onAccount(result.account)
      } else if (mode === 'bootstrap') {
        const result = await api<{ account: Account }>('/api/bootstrap/admin', {
          method: 'POST', body: JSON.stringify({ email, password, bootstrapToken: code }),
        })
        await onAccount(result.account)
      } else {
        const result = await api<{ account: Account }>('/api/auth/claim', {
          method: 'POST', body: JSON.stringify({ email, password, invitation: code }),
        })
        await onAccount(result.account)
      }
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : 'The request could not be completed.')
    } finally { setBusy(false) }
  }

  return (
    <main className="secure-page auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <p className="eyebrow">AMUECSF · Arba Minch</p>
        <h1 id="auth-title">Love Sharing</h1>
        <p className="section-intro">Sign in to see the information assigned to your account.</p>
        <div className="auth-tabs" aria-label="Account options">
          <button className={mode === 'login' ? 'selected' : ''} onClick={() => setMode('login')}>Sign in</button>
          {bootstrapRequired && <button className={mode === 'bootstrap' ? 'selected' : ''} onClick={() => setMode('bootstrap')}>First leader</button>}
          <button className={mode === 'invite' ? 'selected' : ''} onClick={() => setMode('invite')}>Use invitation</button>
        </div>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {bootstrapUnavailable && <p className="auth-error" role="note">No leader account exists yet. The site operator must configure the one-time first leader setup code before the first leader can sign in.</p>}
        {doneMessage && <p className="auth-success" role="status">{doneMessage}</p>}
        <form onSubmit={(event) => void submit(event)}>
          {mode !== 'login' && <label>
            {mode === 'bootstrap' ? 'One-time first leader setup code' : 'One-time invitation code'}
            <input autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} required />
          </label>}
          <label>Email address
            <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </label>
          <label>Password {mode !== 'login' && <span className="field-hint">(at least 12 characters)</span>}
            <input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'login' ? undefined : 12} value={password} onChange={(event) => setPassword(event.target.value)} required />
          </label>
          <button className="button button-primary auth-submit" type="submit" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : mode === 'bootstrap' ? 'Create first leader account' : 'Accept invitation'}
          </button>
        </form>
        <p className="auth-footnote">Your role and member record are assigned by a Love Sharing leader. Do not share your password or a one-time invitation code.</p>
      </section>
    </main>
  )
}

function LeaderWorkspace({
  account,
  data,
  error,
  onError,
  onPersist,
  onReload,
  onSignOut,
}: {
  account: Account
  data: AdminData
  error: string
  onError: (error: string) => void
  onPersist: (state: DemoAppState) => Promise<string | null>
  onReload: () => void
  onSignOut: () => void
}) {
  const [page, setPage] = useState<'department' | 'accounts'>('department')
  return (
    <div className="shared-admin-shell">
      <header className="shared-topbar">
        <div><span className="eyebrow">Love Sharing · Leader</span><strong>{account.email}</strong></div>
        <nav aria-label="Leader workspace">
          <button className={page === 'department' ? 'active' : ''} onClick={() => setPage('department')}>Department</button>
          <button className={page === 'accounts' ? 'active' : ''} onClick={() => setPage('accounts')}>Accounts & access</button>
        </nav>
        <button className="button button-secondary" onClick={onSignOut}>Sign out</button>
      </header>
      {error && <div className="shared-alert" role="alert"><span>{error}</span><button onClick={onReload}>Reload server data</button><button aria-label="Dismiss" onClick={() => onError('')}>×</button></div>}
      {page === 'department'
        ? <App initialAppState={asState(data)} onPersist={onPersist} />
        : <AccountAccessPanel data={data} onError={onError} />}
    </div>
  )
}

function AccountAccessPanel({ data, onError }: { data: AdminData; onError: (error: string) => void }) {
  const [role, setRole] = useState<'member' | 'leader'>('member')
  const [memberId, setMemberId] = useState('')
  const [invitation, setInvitation] = useState('')
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [events, setEvents] = useState<AuditRow[]>([])
  const [busy, setBusy] = useState(false)
  const activeMembers = data.department.members.filter((member) => member.status === 'active')

  const refresh = useCallback(async () => {
    try {
      const [accountResult, auditResult] = await Promise.all([
        api<{ accounts: AccountRow[] }>('/api/admin/accounts'),
        api<{ events: AuditRow[] }>('/api/admin/audit'),
      ])
      setAccounts(accountResult.accounts)
      setEvents(auditResult.events)
    } catch (reason) { onError(reason instanceof Error ? reason.message : 'Could not load account records.') }
  }, [onError])
  useEffect(() => { void refresh() }, [refresh])

  const createInvitation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setInvitation('')
    try {
      const result = await api<{ invitation: string }>('/api/admin/invitations', {
        method: 'POST', body: JSON.stringify({ role, memberId: role === 'member' ? memberId : undefined }),
      })
      setInvitation(result.invitation)
      setMemberId('')
      await refresh()
    } catch (reason) { onError(reason instanceof Error ? reason.message : 'Could not create the invitation.') }
    finally { setBusy(false) }
  }

  const revoke = async (id: string) => {
    if (!window.confirm('Revoke this account and end its active sessions?')) return
    try {
      await api(`/api/admin/accounts/${id}/revoke`, { method: 'POST', body: '{}' })
      await refresh()
    } catch (reason) { onError(reason instanceof Error ? reason.message : 'Could not revoke the account.') }
  }

  return (
    <main className="access-page">
      <header className="access-heading"><p className="eyebrow">SECURE ACCOUNT PROVISIONING</p><h1>Accounts & access</h1><p>Invite one named member or another department leader. Access is enforced by the server.</p></header>
      <section className="access-card">
        <h2>Create a one-time invitation</h2>
        <p>Codes expire after 24 hours and can only be used once. Give the code directly to the person after verifying their identity.</p>
        <form className="invite-form" onSubmit={(event) => void createInvitation(event)}>
          <label>Account role
            <select value={role} onChange={(event) => setRole(event.target.value as 'member' | 'leader')}>
              <option value="member">Member</option><option value="leader">Department leader</option>
            </select>
          </label>
          {role === 'member' && <label>Verified member record
            <select value={memberId} onChange={(event) => setMemberId(event.target.value)} required>
              <option value="">Choose an active member</option>
              {activeMembers.map((member: Member) => <option key={member.id} value={member.id}>{member.fullName}</option>)}
            </select>
          </label>}
          <button className="button button-primary" disabled={busy || (role === 'member' && !memberId)}>{busy ? 'Creating…' : 'Create invitation'}</button>
        </form>
        {invitation && <div className="invitation-result" role="status"><strong>One-time invitation code</strong><code>{invitation}</code><small>Copy it now. It will not be shown again. Do not send it in a public chat or post.</small><button className="button button-secondary" onClick={() => void navigator.clipboard?.writeText(invitation)}>Copy code</button></div>}
      </section>
      <section className="access-card">
        <h2>Accounts</h2>
        {accounts.length ? <div className="account-list">{accounts.map((row) => <article className="account-row" key={row.id}>
          <div><strong>{row.memberName ?? row.email}</strong><span>{row.memberName ? row.email : 'Department leader'} · {row.active ? 'Active' : 'Revoked'}</span></div>
          {row.active && <button className="button button-secondary" onClick={() => void revoke(row.id)}>Revoke access</button>}
        </article>)}</div> : <p>No accounts have been created.</p>}
      </section>
      <section className="access-card">
        <h2>Recent administrative history</h2>
        {events.length ? <ol className="audit-list">{events.map((event) => <li key={event.id}><strong>{event.action.replaceAll('.', ' ')}</strong><span>{event.actor} · {formatDate(event.createdAt)}</span><small>{formatAuditSummary(event.summary)}</small></li>)}</ol> : <p>No administrative changes recorded.</p>}
      </section>
    </main>
  )
}

function MemberWorkspace({ view, onSignOut }: { view: MemberView; onSignOut: () => void }) {
  const [activitiesOpen, setActivitiesOpen] = useState(false)
  return (
    <div className="member-workspace">
      <header className="shared-topbar member-topbar">
        <div><span className="eyebrow">AMUECSF · Love Sharing</span><strong>Welcome, {view.profile.fullName}</strong></div>
        <button className="button button-secondary" onClick={onSignOut}>Sign out</button>
      </header>
      <main className="member-page">
        <section className="member-welcome"><p className="eyebrow">YOUR MEMBER HOME</p><h1>{view.profile.fullName}</h1><p>Your fellowship information and records for the current period.</p></section>
        <section className="member-card member-family-card">
          <div><p className="eyebrow">YOUR FAMILY</p><h2>{view.family?.name ?? 'No family assigned yet'}</h2></div>
          {!view.family && <p>Ask a department leader about your family assignment.</p>}
          {view.family && <>
            <div><h3>Family parents</h3>{view.family.parents.length
              ? <ul>{view.family.parents.map((parent) => <li key={parent.memberId}>{parent.fullName}{parent.role ? ` · ${parent.role}` : ''}</li>)}</ul>
              : <p>No parent is currently assigned.</p>}</div>
            <div><h3>Fellow members</h3>{view.family.members.length
              ? <ul>{view.family.members.map((peer) => <li key={peer.id}>{peer.fullName}</li>)}</ul>
              : <p>No other active members are assigned to this family yet.</p>}</div>
          </>}
        </section>
        {view.parentFamilies.length > 0 && <section className="member-card"><p className="eyebrow">FAMILY-PARENT RESPONSIBILITIES</p><h2>Families you help care for</h2><div className="parent-family-grid">{view.parentFamilies.map((item) => <article key={item.family.id}><h3>{item.family.name}</h3><p>Family members</p><ul>{item.members.map((person) => <li key={person.id}>{person.fullName}</li>)}</ul><p>Co-parent(s)</p>{item.coParents.length ? <ul>{item.coParents.map((parent) => <li key={parent.memberId}>{parent.fullName}{parent.role ? ` · ${parent.role}` : ''}</li>)}</ul> : <p>No co-parent currently assigned.</p>}</article>)}</div></section>}
        <section className="member-card points-card"><div><p className="eyebrow">YOUR PARTICIPATION RECORD</p><h2>{view.points.semesterName ?? 'Points'}</h2></div><strong>{view.points.balance}</strong><p>Points record participation and teamwork. They are not a measure of spiritual maturity.</p><button className="member-text-button" onClick={() => setActivitiesOpen(!activitiesOpen)}>{activitiesOpen ? 'Hide' : 'Show'} your activity history</button>
          {activitiesOpen && <div className="member-activity-list">{view.activities.length ? view.activities.map((activity) => <article key={activity.id}><div><strong>{activity.name}</strong><span>{formatDate(activity.date)} · {activity.participation.replaceAll('-', ' ')}</span></div></article>) : <p>No activity records yet.</p>}</div>}
        </section>
        <section className="member-card"><p className="eyebrow">YOUR POINT HISTORY</p><h2>Recorded changes</h2>{view.points.history.length ? <ol className="member-history">{view.points.history.map((entry) => <li key={entry.id}><strong>{entry.amount > 0 ? '+' : ''}{entry.amount}</strong><span>{entry.reason}</span><small>{formatDate(entry.recordedAt)}</small></li>)}</ol> : <p>No point changes have been recorded yet.</p>}</section>
        <p className="member-privacy-note">This account can see only your member record and the family information assigned to your account. If something looks incorrect, contact a department leader.</p>
      </main>
    </div>
  )
}

function formatDate(value: string): string {
  const date = new Date(value)
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'Africa/Addis_Ababa' }).format(date)
    : 'Date not recorded'
}

function formatAuditSummary(summary: Record<string, unknown>): string {
  const changed = summary.changedIds as Record<string, unknown> | undefined
  if (!changed) return 'Account access updated.'
  const names = Object.entries(changed).flatMap(([name, value]) => {
    if (!Array.isArray(value) || value.length === 0) return []
    return [`${value.length} ${name.replace(/([A-Z])/g, ' $1').toLowerCase()}`]
  })
  return names.length ? names.join(' · ') : 'No record changes.'
}
