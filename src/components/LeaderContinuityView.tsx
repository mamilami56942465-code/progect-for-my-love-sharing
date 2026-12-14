import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Copy, Download, KeyRound, ShieldCheck, Upload, UserCheck } from 'lucide-react'
import type { LeaderWorkspaceData, UserProfileDoc } from '../firebase/types'
import {
  decryptBackupPayload,
  encryptBackupPayload,
  verifyBackupIntegrity,
  type BackupVerificationReport,
  type DepartmentBackupPayload,
  type EncryptedBackupEnvelope,
} from '../data/backupCrypto'
import { formatAddisDateTime } from '../data/dateUtils'
import { AccessibleDialog } from './AccessibleDialog'

type LeaderContinuityViewProps = {
  workspace: LeaderWorkspaceData
  currentUid: string
  onCreateInvitation: (input: {
    targetEmail: string
    role: 'leader' | 'member'
    memberId: string | null
  }) => Promise<{ rawCode: string; codeHash: string; expiresAt: string }>
  onUpdateUserAccess: (input: {
    targetUser: UserProfileDoc
    status: UserProfileDoc['status']
    isLeader: boolean
    memberId: string | null
  }) => Promise<void>
  onBuildBackupPayload: () => DepartmentBackupPayload | Promise<DepartmentBackupPayload>
}

export function LeaderContinuityView({
  workspace,
  currentUid,
  onCreateInvitation,
  onUpdateUserAccess,
  onBuildBackupPayload,
}: LeaderContinuityViewProps) {
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'member' | 'leader'>('leader')
  const [inviteMemberId, setInviteMemberId] = useState('')
  const [generatedCode, setGeneratedCode] = useState<{
    rawCode: string
    email: string
    expiresAt: string
  } | null>(null)

  const [editUser, setEditUser] = useState<UserProfileDoc | null>(null)
  const [editStatus, setEditStatus] = useState<UserProfileDoc['status']>('active')
  const [editIsLeader, setEditIsLeader] = useState(false)
  const [editMemberId, setEditMemberId] = useState('')

  const [backupPassphrase, setBackupPassphrase] = useState('')
  const [backupMessage, setBackupMessage] = useState('')
  const [verifyPassphrase, setVerifyPassphrase] = useState('')
  const [verifyReport, setVerifyReport] = useState<BackupVerificationReport | null>(null)
  const [verifyError, setVerifyError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  const activeMembers = workspace.members.filter((m) => m.status === 'active')
  const pendingUsers = workspace.users.filter((u) => u.status === 'pending')
  const otherUsers = workspace.users.filter((u) => u.status !== 'pending')

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const res = await onCreateInvitation({
        targetEmail: inviteEmail,
        role: inviteRole,
        memberId: inviteMemberId || null,
      })
      setGeneratedCode({
        rawCode: res.rawCode,
        email: inviteEmail.trim().toLowerCase(),
        expiresAt: res.expiresAt,
      })
      setInviteEmail('')
      setInviteMemberId('')
      setCopied(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed.')
    } finally {
      setBusy(false)
    }
  }

  const openManageUser = (user: UserProfileDoc) => {
    setEditUser(user)
    setEditStatus(user.status === 'pending' ? 'active' : user.status)
    setEditIsLeader(user.isLeader)
    setEditMemberId(user.memberId ?? '')
    setError('')
  }

  const handleSaveUser = async (e: FormEvent) => {
    e.preventDefault()
    if (!editUser) return
    setError('')
    setBusy(true)
    try {
      await onUpdateUserAccess({
        targetUser: editUser,
        status: editStatus,
        isLeader: editIsLeader,
        memberId: editMemberId || null,
      })
      setEditUser(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleExportEncryptedBackup = async (e: FormEvent) => {
    e.preventDefault()
    setBackupMessage('')
    setError('')
    setBusy(true)
    try {
      const payload = await onBuildBackupPayload()
      const envelope = await encryptBackupPayload(payload, backupPassphrase)
      const blob = new Blob([JSON.stringify(envelope, null, 2)], {
        type: 'application/json',
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `love-sharing-${new Date().toISOString().slice(0, 10)}.lsbackup.enc`
      a.click()
      URL.revokeObjectURL(url)
      setBackupPassphrase('')
      setBackupMessage('Backup exported.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleVerifyBackupFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setVerifyError('')
    setVerifyReport(null)

    if (!verifyPassphrase.trim()) {
      setVerifyError('Enter passphrase first.')
      e.target.value = ''
      return
    }

    try {
      const text = await file.text()
      const envelope = JSON.parse(text) as EncryptedBackupEnvelope
      const payload = await decryptBackupPayload(envelope, verifyPassphrase)
      const report = verifyBackupIntegrity(payload)
      setVerifyReport(report)
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Invalid backup.')
    } finally {
      e.target.value = ''
    }
  }

  return (
    <div className="ls-view-stack">
      <section className="ls-sheet" aria-label="Accounts">
        <div className="ls-sheet-head">
          <h2 className="ls-sheet-title">Admin Accounts</h2>
          <button
            type="button"
            className="ls-btn ls-btn-primary ls-btn-sm"
            onClick={() => {
              setGeneratedCode(null)
              setError('')
              setInviteOpen(true)
            }}
          >
            <KeyRound size={15} aria-hidden="true" />
            <span>Invite</span>
          </button>
        </div>

        {pendingUsers.length > 0 ? (
          <div className="ls-subblock">
            <h3 className="ls-sublabel">Pending ({pendingUsers.length})</h3>
            <ul className="ls-clean-list">
              {pendingUsers.map((user) => (
                <li key={user.uid} className="ls-list-row">
                  <div>
                    <p className="ls-row-title">{user.displayName}</p>
                    <p className="ls-muted-sm">{user.email}</p>
                  </div>
                  <button
                    type="button"
                    className="ls-btn ls-btn-primary ls-btn-sm"
                    onClick={() => openManageUser(user)}
                  >
                    <UserCheck size={14} aria-hidden="true" />
                    <span>Approve</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="ls-subblock">
          <h3 className="ls-sublabel">Active ({otherUsers.length})</h3>
          {otherUsers.length === 0 ? (
            <p className="ls-muted-sm">None</p>
          ) : (
            <ul className="ls-clean-list">
              {otherUsers.map((user) => (
                <li key={user.uid} className="ls-list-row">
                  <div>
                    <p className="ls-row-title">
                      {user.displayName}
                      {user.uid === currentUid ? ' (You)' : ''}
                    </p>
                    <p className="ls-muted-sm">
                      {user.email} · {user.isLeader ? 'Admin' : 'Member'} · {user.status}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="ls-text-btn"
                    onClick={() => openManageUser(user)}
                  >
                    Edit
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <div className="ls-two-col">
        <section className="ls-sheet" aria-label="Backup export">
          <h3 className="ls-sheet-title">Backup</h3>
          <form className="ls-form ls-mt-sm" onSubmit={handleExportEncryptedBackup}>
            <div className="ls-field">
              <label htmlFor="backup-pass">Passphrase (12+ chars)</label>
              <input
                id="backup-pass"
                type="password"
                minLength={12}
                value={backupPassphrase}
                onChange={(e) => setBackupPassphrase(e.target.value)}
                required
              />
            </div>
            {error ? <p className="ls-error-line">{error}</p> : null}
            {backupMessage ? <p className="ls-muted-sm">{backupMessage}</p> : null}
            <button type="submit" className="ls-btn ls-btn-primary ls-btn-sm" disabled={busy}>
              <Download size={15} aria-hidden="true" />
              <span>{busy ? 'Exporting…' : 'Export'}</span>
            </button>
          </form>
        </section>

        <section className="ls-sheet" aria-label="Verify backup">
          <h3 className="ls-sheet-title">Verify</h3>
          <div className="ls-form ls-mt-sm">
            <div className="ls-field">
              <label htmlFor="verify-pass">Passphrase</label>
              <input
                id="verify-pass"
                type="password"
                value={verifyPassphrase}
                onChange={(e) => setVerifyPassphrase(e.target.value)}
              />
            </div>
            <label className="ls-btn ls-btn-ghost ls-btn-sm ls-file-btn">
              <Upload size={15} aria-hidden="true" />
              <span>Select file</span>
              <input
                type="file"
                accept=".enc,.json"
                className="ls-sr-only"
                onChange={handleVerifyBackupFile}
              />
            </label>
            {verifyError ? <p className="ls-error-line">{verifyError}</p> : null}
            {verifyReport ? (
              <p className="ls-row-title">
                <ShieldCheck size={14} aria-hidden="true" className="ls-inline-icon" />{' '}
                {verifyReport.valid ? 'Valid' : 'Failed'} ({verifyReport.counts.members} members)
              </p>
            ) : null}
          </div>
        </section>
      </div>

      <section className="ls-sheet" aria-label="Audit log">
        <h3 className="ls-sheet-title">Log</h3>
        {workspace.auditLogs.length === 0 ? (
          <p className="ls-muted-sm">No entries</p>
        ) : (
          <ul className="ls-clean-list ls-mt-sm">
            {workspace.auditLogs.slice(0, 20).map((log) => (
              <li key={log.id} className="ls-audit-row">
                <p className="ls-row-title">{log.summary}</p>
                <p className="ls-muted-sm ls-mono">{formatAddisDateTime(log.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <AccessibleDialog open={inviteOpen} title="Invite" onClose={() => setInviteOpen(false)}>
        {generatedCode ? (
          <div className="ls-form">
            <p className="ls-muted-sm">{generatedCode.email}</p>
            <p className="ls-code-display ls-mono">{generatedCode.rawCode}</p>
            <div className="ls-actions-end">
              <button
                type="button"
                className="ls-btn ls-btn-ghost"
                onClick={async () => {
                  await navigator.clipboard?.writeText(generatedCode.rawCode)
                  setCopied(true)
                }}
              >
                <Copy size={14} aria-hidden="true" />
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                className="ls-btn ls-btn-primary"
                onClick={() => setInviteOpen(false)}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form className="ls-form" onSubmit={handleCreateInvite}>
            <div className="ls-field">
              <label htmlFor="inv-email">Email</label>
              <input
                id="inv-email"
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                required
              />
            </div>
            <div className="ls-field">
              <label htmlFor="inv-role">Role</label>
              <select
                id="inv-role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as 'member' | 'leader')}
              >
                <option value="leader">Admin</option>
                <option value="member">Member</option>
              </select>
            </div>
            <div className="ls-field">
              <label htmlFor="inv-member">Member (optional)</label>
              <select
                id="inv-member"
                value={inviteMemberId}
                onChange={(e) => setInviteMemberId(e.target.value)}
              >
                <option value="">None</option>
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>
            {error ? <p className="ls-error-line">{error}</p> : null}
            <div className="ls-actions-end">
              <button type="button" className="ls-btn ls-btn-ghost" onClick={() => setInviteOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="ls-btn ls-btn-primary" disabled={busy}>
                Generate
              </button>
            </div>
          </form>
        )}
      </AccessibleDialog>

      <AccessibleDialog
        open={editUser !== null}
        title={editUser?.displayName ?? 'Access'}
        onClose={() => setEditUser(null)}
      >
        <form className="ls-form" onSubmit={handleSaveUser}>
          <p className="ls-muted-sm">{editUser?.email}</p>
          <div className="ls-field">
            <label htmlFor="user-status">Status</label>
            <select
              id="user-status"
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as UserProfileDoc['status'])}
            >
              <option value="active">Active</option>
              <option value="pending">Pending</option>
              <option value="suspended">Suspended</option>
              <option value="revoked">Revoked</option>
            </select>
          </div>
          <div className="ls-field">
            <label htmlFor="user-member">Member</label>
            <select
              id="user-member"
              value={editMemberId}
              onChange={(e) => setEditMemberId(e.target.value)}
            >
              <option value="">None</option>
              {workspace.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </select>
          </div>
          <label className="ls-checkbox-row">
            <input
              type="checkbox"
              checked={editIsLeader}
              onChange={(e) => setEditIsLeader(e.target.checked)}
            />
            <span>Admin access</span>
          </label>
          {error ? <p className="ls-error-line">{error}</p> : null}
          <div className="ls-actions-end">
            <button type="button" className="ls-btn ls-btn-ghost" onClick={() => setEditUser(null)}>
              Cancel
            </button>
            <button type="submit" className="ls-btn ls-btn-primary" disabled={busy}>
              Save
            </button>
          </div>
        </form>
      </AccessibleDialog>
    </div>
  )
}
