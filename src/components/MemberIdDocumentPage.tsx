import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, Copy, FileDown, FileText, Printer, Search, Send, X } from 'lucide-react'
import editorialBannerUrl from '../assets/images/editorial_fellowship_banner_1797263273732.jpg'
import { formatAddisIssuedDateTime } from '../data/dateUtils'
import {
  buildMemberIdExportFilename,
  buildMemberIdWordDocHtml,
  buildTelegramDirectoryMessages,
  countDirectoryStats,
  filterMemberIdGroups,
  formatShortFamilyTabLabel,
  type MemberIdDocGroup,
} from '../data/memberIdDocument'
import { renderDirectoryPdfBlob, triggerFileDownload } from '../data/memberIdPosterCanvas'

type MemberIdDocumentPageProps = {
  groups: MemberIdDocGroup[]
  semesterLabel?: string
  backLabel?: string
  onBack?: () => void
  onFetchLatestDirectory?: () => Promise<{
    groups: MemberIdDocGroup[]
    semesterLabel?: string
  } | null>
}

function getShareableAppUrl(): string {
  if (typeof window === 'undefined') return ''
  return `${window.location.origin}/`
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(textarea)
    return ok
  } catch {
    return false
  }
}

export function MemberIdDocumentPage({
  groups,
  semesterLabel = 'Love Share 2019',
  backLabel = 'Back to Members',
  onBack,
  onFetchLatestDirectory,
}: MemberIdDocumentPageProps) {
  const [search, setSearch] = useState('')
  const [selectedFamilyId, setSelectedFamilyId] = useState<string>('all')
  const [showTelegramPreview, setShowTelegramPreview] = useState(false)
  const [statusNotice, setStatusNotice] = useState('')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [bannerFailed, setBannerFailed] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [wordBusy, setWordBusy] = useState(false)
  const [freshSnapshot, setFreshSnapshot] = useState<{
    groups: MemberIdDocGroup[]
    semesterLabel: string
  } | null>(null)
  const [issuedAtLabel, setIssuedAtLabel] = useState(() => formatAddisIssuedDateTime())

  const noticeTimerRef = useRef<number | null>(null)
  const copyTimerRef = useRef<number | null>(null)
  const fetchLatestRef = useRef(onFetchLatestDirectory)

  useEffect(() => {
    fetchLatestRef.current = onFetchLatestDirectory
  }, [onFetchLatestDirectory])

  // Whenever live workspace props change (e.g., onSnapshot edit), immediately adopt them
  // and update the visible timestamp so the sheet never holds stale data.
  const [prevGroups, setPrevGroups] = useState(groups)
  const [prevSemesterLabel, setPrevSemesterLabel] = useState(semesterLabel)
  if (groups !== prevGroups || semesterLabel !== prevSemesterLabel) {
    setPrevGroups(groups)
    setPrevSemesterLabel(semesterLabel)
    setFreshSnapshot(null)
    setIssuedAtLabel(formatAddisIssuedDateTime())
  }

  // Also pull a fresh live snapshot from Firestore as soon as the ID Document opens
  useEffect(() => {
    const fetcher = fetchLatestRef.current
    if (!fetcher) return
    let cancelled = false
    void fetcher()
      .then((latest) => {
        if (cancelled || !latest) return
        setFreshSnapshot({
          groups: latest.groups,
          semesterLabel: latest.semesterLabel?.trim() || semesterLabel,
        })
        setIssuedAtLabel(formatAddisIssuedDateTime())
      })
      .catch(() => {
        // Offline or transient read failure: keep live in-memory groups seamlessly
      })
    return () => {
      cancelled = true
    }
  }, [semesterLabel])

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current)
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    }
  }, [])

  const activeGroups = freshSnapshot?.groups ?? groups
  const activeSemesterLabel = freshSnapshot?.semesterLabel ?? semesterLabel
  const effectiveSelectedFamilyId =
    selectedFamilyId !== 'all' && activeGroups.some((g) => g.id === selectedFamilyId)
      ? selectedFamilyId
      : 'all'

  const appUrl = getShareableAppUrl()
  const stats = useMemo(() => countDirectoryStats(activeGroups), [activeGroups])

  const notify = (msg: string, key?: string) => {
    setStatusNotice(msg)
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current)
    noticeTimerRef.current = window.setTimeout(() => {
      setStatusNotice('')
      noticeTimerRef.current = null
    }, 4500)

    if (key) {
      setCopiedKey(key)
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedKey(null)
        copyTimerRef.current = null
      }, 2200)
    }
  }

  const filteredGroups = useMemo(
    () => filterMemberIdGroups(activeGroups, effectiveSelectedFamilyId, search),
    [activeGroups, effectiveSelectedFamilyId, search],
  )

  const visibleMemberCount = useMemo(
    () => filteredGroups.reduce((sum, g) => sum + g.members.length, 0),
    [filteredGroups],
  )

  const hasExportableRows = filteredGroups.length > 0

  const telegramBundle = useMemo(
    () =>
      buildTelegramDirectoryMessages({
        groups: filteredGroups,
        appUrl,
        semesterLabel: activeSemesterLabel,
      }),
    [filteredGroups, appUrl, activeSemesterLabel],
  )

  /**
   * Fetches the guaranteed latest live directory from Firestore right before generating
   * any PDF, Word (.doc), or Telegram export (falling back seamlessly to current live
   * React state when offline or in preview mode).
   */
  const resolveFreshExportData = useCallback(async () => {
    let latestGroups = activeGroups
    let latestSemester = activeSemesterLabel

    const fetcher = fetchLatestRef.current
    if (fetcher) {
      try {
        const fetched = await fetcher()
        if (fetched) {
          latestGroups = fetched.groups
          latestSemester = fetched.semesterLabel?.trim() || latestSemester
          setFreshSnapshot({ groups: latestGroups, semesterLabel: latestSemester })
        }
      } catch {
        // Offline or transient read failure: continue with current live state
      }
    }

    const now = new Date()
    const generatedAt = formatAddisIssuedDateTime(now)
    setIssuedAtLabel(generatedAt)

    const nextSelectedFamilyId =
      effectiveSelectedFamilyId !== 'all' &&
      latestGroups.some((g) => g.id === effectiveSelectedFamilyId)
        ? effectiveSelectedFamilyId
        : 'all'

    const exportGroups = filterMemberIdGroups(latestGroups, nextSelectedFamilyId, search)

    return {
      now,
      generatedAt,
      latestGroups,
      exportGroups,
      semesterLabel: latestSemester,
      selectedFamilyId: nextSelectedFamilyId,
    }
  }, [activeGroups, activeSemesterLabel, effectiveSelectedFamilyId, search])

  const handleDownloadPdf = async () => {
    if (!hasExportableRows || pdfBusy) return
    setPdfBusy(true)
    try {
      const fresh = await resolveFreshExportData()
      if (fresh.exportGroups.length === 0) {
        notify('No matching members to export.')
        return
      }
      const targetStats = countDirectoryStats(fresh.exportGroups)
      const pdfBlob = await renderDirectoryPdfBlob({
        groups: fresh.exportGroups,
        semesterLabel: fresh.semesterLabel,
        totalMembers: targetStats.totalMembers,
        codeRangeLabel: targetStats.codeRangeLabel,
        generatedAtLabel: fresh.generatedAt,
      })
      const filename = buildMemberIdExportFilename({
        groups: fresh.latestGroups,
        selectedFamilyId: fresh.selectedFamilyId,
        ext: 'pdf',
        now: fresh.now,
      })
      triggerFileDownload(pdfBlob, filename)
      notify(`Updated PDF downloaded (${targetStats.totalMembers} members · ${fresh.generatedAt}).`)
    } catch {
      notify('Could not generate the PDF. Please try Word (.doc) or Print instead.')
    } finally {
      setPdfBusy(false)
    }
  }

  const handleDownloadWordDoc = async () => {
    if (!hasExportableRows || wordBusy) return
    setWordBusy(true)
    try {
      const fresh = await resolveFreshExportData()
      if (fresh.exportGroups.length === 0) {
        notify('No matching members to export.')
        return
      }
      const targetStats = countDirectoryStats(fresh.exportGroups)
      const html = buildMemberIdWordDocHtml({
        title: 'Love Sharing — Official Member ID Directory',
        semesterLabel: fresh.semesterLabel,
        generatedDate: fresh.generatedAt,
        appUrl,
        groups: fresh.exportGroups,
      })
      const blob = new Blob([html], { type: 'application/msword;charset=utf-8' })
      const filename = buildMemberIdExportFilename({
        groups: fresh.latestGroups,
        selectedFamilyId: fresh.selectedFamilyId,
        ext: 'doc',
        now: fresh.now,
      })
      triggerFileDownload(blob, filename)
      notify(
        `Updated Word document (.doc) downloaded (${targetStats.totalMembers} members · ${fresh.generatedAt}).`,
      )
    } finally {
      setWordBusy(false)
    }
  }

  const handleCopyTelegramFull = async () => {
    if (!hasExportableRows) return
    const fresh = await resolveFreshExportData()
    if (fresh.exportGroups.length === 0) return
    const freshBundle = buildTelegramDirectoryMessages({
      groups: fresh.exportGroups,
      appUrl,
      semesterLabel: fresh.semesterLabel,
    })
    const ok = await copyTextSafe(freshBundle.fullText)
    if (ok) {
      notify('Updated Telegram post copied — paste directly into your channel.', 'telegram-all')
    } else {
      setShowTelegramPreview(true)
      notify('Clipboard blocked — copy from the Telegram preview box below.')
    }
  }

  const handleCopyFamilyTelegram = async (group: MemberIdDocGroup) => {
    const msg = buildTelegramDirectoryMessages({
      groups: [group],
      appUrl,
      semesterLabel: activeSemesterLabel,
    })
    const ok = await copyTextSafe(msg.fullText)
    if (ok) {
      notify(`Copied ${group.familyName} for Telegram.`, `tg-${group.id}`)
    }
  }

  const handleCopyMemberCode = async (code: string, name: string) => {
    const ok = await copyTextSafe(code)
    if (ok) {
      notify(`Copied ID #${code} (${name})`, `code-${code}`)
    }
  }

  return (
    <div className="ls-doc-page" data-testid="member-id-directory-page">
      {/* Single Clean Action Bar (hidden on print) */}
      <header className="ls-doc-topbar ls-doc-no-print">
        <div className="ls-doc-topbar-left">
          {onBack ? (
            <button type="button" className="ls-doc-back-btn" onClick={onBack}>
              <ArrowLeft size={16} aria-hidden="true" />
              <span>{backLabel}</span>
            </button>
          ) : (
            <span className="ls-doc-wordmark">Love Sharing</span>
          )}
        </div>

        <nav className="ls-doc-topbar-nav" aria-label="Export actions">
          <button
            type="button"
            className="ls-doc-nav-link"
            onClick={() => void handleDownloadWordDoc()}
            disabled={!hasExportableRows || wordBusy}
            data-testid="doc-download-word-btn"
          >
            <FileText size={14} aria-hidden="true" />
            <span>{wordBusy ? 'Building…' : 'Word (.doc)'}</span>
          </button>
          <button
            type="button"
            className={`ls-doc-nav-link ${copiedKey === 'telegram-all' ? 'ls-doc-nav-link-active' : ''}`}
            onClick={() => void handleCopyTelegramFull()}
            disabled={!hasExportableRows}
            data-testid="doc-copy-telegram-btn"
          >
            {copiedKey === 'telegram-all' ? (
              <Check size={14} aria-hidden="true" />
            ) : (
              <Send size={14} aria-hidden="true" />
            )}
            <span>{copiedKey === 'telegram-all' ? 'Copied' : 'Copy Telegram'}</span>
          </button>
          <button
            type="button"
            className="ls-doc-nav-link"
            onClick={() => window.print()}
            disabled={!hasExportableRows}
          >
            <Printer size={14} aria-hidden="true" />
            <span>Print</span>
          </button>
        </nav>

        <div className="ls-doc-topbar-right">
          <button
            type="button"
            className="ls-doc-primary-cta"
            onClick={() => void handleDownloadPdf()}
            disabled={!hasExportableRows || pdfBusy}
            data-testid="doc-download-pdf-btn"
          >
            <FileDown size={15} aria-hidden="true" />
            <span>{pdfBusy ? 'Building PDF…' : 'Download PDF'}</span>
          </button>
        </div>
      </header>

      {/* Main Publication Sheet */}
      <main className="ls-doc-canvas">
        <article className="ls-doc-sheet">
          {/* Editorial Masthead */}
          <header className="ls-doc-masthead">
            {!bannerFailed ? (
              <img
                src={editorialBannerUrl}
                alt=""
                aria-hidden="true"
                className="ls-doc-masthead-art"
                referrerPolicy="no-referrer"
                onError={() => setBannerFailed(true)}
              />
            ) : null}
            <div className="ls-doc-masthead-scrim" aria-hidden="true" />

            <div className="ls-doc-masthead-inner">
              <p className="ls-doc-kicker">
                AMUECSF · Arba Minch University Evangelical Christian Students Fellowship
              </p>
              <h1 className="ls-doc-title">Official Member ID Directory</h1>
              <p className="ls-doc-amharic-sub">
                የፍቅር መካፈያ ቤተሰብ 3-አሃዝ መለያ ቁጥሮች · {activeSemesterLabel}
              </p>

              <div className="ls-doc-meta-line" aria-label="Directory summary">
                <span>{stats.totalMembers} Members</span>
                <span aria-hidden="true">·</span>
                <span>{stats.totalFamilies} Families</span>
                <span aria-hidden="true">·</span>
                <span className="ls-mono">Codes {stats.codeRangeLabel}</span>
                <span aria-hidden="true">·</span>
                <span>Issued {issuedAtLabel}</span>
              </div>

              <p className="ls-doc-lead">
                Arranged by family group with parents listed first and members ordered by{' '}
                <strong>3-Digit ID</strong>. Personal phone numbers are strictly omitted.
              </p>
            </div>
          </header>

          {/* Status Feedback Banner */}
          {statusNotice ? (
            <div className="ls-doc-status ls-doc-no-print" role="status">
              <span>{statusNotice}</span>
              <button
                type="button"
                className="ls-doc-status-close"
                aria-label="Dismiss notification"
                onClick={() => setStatusNotice('')}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          ) : null}

          {/* Fallback Telegram Preview Box (only shown if clipboard copy is blocked) */}
          {showTelegramPreview ? (
            <section
              className="ls-doc-telegram-preview ls-doc-no-print"
              aria-label="Telegram post preview"
            >
              <div className="ls-doc-telegram-preview-head">
                <div>
                  <h3 className="ls-doc-preview-title">Telegram Channel Post</h3>
                  <p className="ls-doc-preview-sub">
                    Select and copy below ({telegramBundle.fullText.length} characters).
                  </p>
                </div>
                <div className="ls-doc-preview-btns">
                  <button
                    type="button"
                    className="ls-doc-tool-btn"
                    onClick={() => setShowTelegramPreview(false)}
                  >
                    <X size={14} aria-hidden="true" />
                    <span>Close</span>
                  </button>
                </div>
              </div>
              <pre className="ls-doc-telegram-code">{telegramBundle.fullText}</pre>
            </section>
          ) : null}

          {/* Search & Family Filter Rail */}
          <section className="ls-doc-finder ls-doc-no-print" aria-label="Search and filter members">
            <div className="ls-doc-search-row">
              <div className="ls-doc-search-wrap">
                <Search size={16} className="ls-doc-search-icon" aria-hidden="true" />
                <input
                  type="search"
                  className="ls-doc-search-input"
                  placeholder="Filter by member name, 3-digit ID (e.g. 102), or family…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search member directory"
                />
                {search ? (
                  <button
                    type="button"
                    className="ls-doc-search-clear"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              <p className="ls-doc-finder-count">
                Showing <strong>{visibleMemberCount}</strong> of {stats.totalMembers} members
              </p>
            </div>

            <div className="ls-doc-chapter-rail" role="tablist" aria-label="Filter by family group">
              <button
                type="button"
                role="tab"
                aria-selected={effectiveSelectedFamilyId === 'all'}
                className={`ls-doc-chapter-btn ${effectiveSelectedFamilyId === 'all' ? 'ls-doc-chapter-active' : ''}`}
                onClick={() => setSelectedFamilyId('all')}
              >
                All ({stats.totalMembers})
              </button>
              {activeGroups.map((group) => {
                const shortLabel = formatShortFamilyTabLabel(group.familyName)
                return (
                  <button
                    key={group.id}
                    type="button"
                    role="tab"
                    aria-selected={effectiveSelectedFamilyId === group.id}
                    className={`ls-doc-chapter-btn ${effectiveSelectedFamilyId === group.id ? 'ls-doc-chapter-active' : ''}`}
                    onClick={() => setSelectedFamilyId(group.id)}
                    title={group.familyName}
                  >
                    {shortLabel}
                  </button>
                )
              })}
            </div>
          </section>

          {/* Arranged Family Roster */}
          <section id="directory-roster" className="ls-doc-families" aria-label="Member IDs by family">
            {filteredGroups.length === 0 ? (
              <div className="ls-doc-empty">
                <p>No members matched “{search}”.</p>
                <button
                  type="button"
                  className="ls-doc-tool-btn"
                  onClick={() => {
                    setSearch('')
                    setSelectedFamilyId('all')
                  }}
                >
                  Reset filter
                </button>
              </div>
            ) : (
              filteredGroups.map((group) => {
                const indexLabel = group.groupNumber
                  ? String(group.groupNumber).padStart(2, '0')
                  : 'NEW'
                const isCopiedTg = copiedKey === `tg-${group.id}`

                return (
                  <section key={group.id} className="ls-doc-family-card">
                    <div className="ls-doc-family-head">
                      <div className="ls-doc-family-heading-group">
                        <span className="ls-doc-family-index">{indexLabel}</span>
                        <div>
                          <h2 className="ls-doc-family-title">{group.familyName}</h2>
                          <p className="ls-doc-family-meta">
                            {group.parentsLabel ? (
                              <>
                                <span>Parents: {group.parentsLabel}</span>
                                <span aria-hidden="true">·</span>
                              </>
                            ) : null}
                            <span>{group.members.length} Members</span>
                          </p>
                        </div>
                      </div>

                      <div className="ls-doc-family-tools ls-doc-no-print">
                        <button
                          type="button"
                          className="ls-doc-head-btn"
                          onClick={() => void handleCopyFamilyTelegram(group)}
                          title={`Copy ${group.familyName} for Telegram`}
                        >
                          {isCopiedTg ? (
                            <Check size={13} aria-hidden="true" />
                          ) : (
                            <Copy size={13} aria-hidden="true" />
                          )}
                          <span>{isCopiedTg ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>

                    <ul className="ls-doc-ledger">
                      {group.members.map((member) => {
                        const isCodeCopied = copiedKey === `code-${member.code}`
                        const roleText = member.isParent
                          ? member.parentRole === 'father'
                            ? 'Father'
                            : 'Mother'
                          : null

                        return (
                          <li
                            key={`${group.id}-${member.code}-${member.fullName}`}
                            className="ls-doc-entry"
                          >
                            <button
                              type="button"
                              className={`ls-doc-code-plate ${isCodeCopied ? 'ls-doc-code-copied' : ''}`}
                              onClick={() => void handleCopyMemberCode(member.code, member.fullName)}
                              title={`Copy 3-digit ID #${member.code}`}
                            >
                              {isCodeCopied ? (
                                <Check size={13} aria-hidden="true" />
                              ) : (
                                <span>{member.code}</span>
                              )}
                            </button>

                            <div className="ls-doc-entry-info">
                              <span className="ls-doc-member-name">{member.fullName}</span>
                              {roleText ? (
                                <span className="ls-doc-parent-role"> · {roleText}</span>
                              ) : null}
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                )
              })
            )}
          </section>

          {/* Colophon Footer */}
          <footer className="ls-doc-footer">
            <span>
              AMUECSF Love Sharing Department · Official Member ID Directory · Phone numbers
              excluded for privacy.
            </span>
            <span className="ls-mono">
              {stats.totalMembers} Members · {issuedAtLabel}
            </span>
          </footer>
        </article>
      </main>
    </div>
  )
}
