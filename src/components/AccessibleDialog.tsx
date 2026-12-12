import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

type AccessibleDialogProps = {
  open: boolean
  title: string
  description?: string
  onClose: () => void
  children: ReactNode
  size?: 'default' | 'wide'
}

export function AccessibleDialog({
  open,
  title,
  description,
  onClose,
  children,
  size = 'default',
}: AccessibleDialogProps) {
  const titleId = useId()
  const descId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return
    openerRef.current = document.activeElement as HTMLElement | null
    const container = dialogRef.current
    const focusables = container?.querySelectorAll<HTMLElement>(
      'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )
    focusables?.[0]?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab' || !container) return
      const nodes = Array.from(
        container.querySelectorAll<HTMLElement>(
          'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (nodes.length === 0) return
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      openerRef.current?.focus()
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="ls-dialog-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className={`ls-dialog ${size === 'wide' ? 'ls-dialog-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
      >
        <div className="ls-dialog-header">
          <div>
            <h2 id={titleId} className="ls-dialog-title">
              {title}
            </h2>
            {description ? (
              <p id={descId} className="ls-muted ls-dialog-desc">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className="ls-icon-btn"
            onClick={onClose}
            aria-label={`Close ${title}`}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="ls-dialog-body">{children}</div>
      </div>
    </div>
  )
}
