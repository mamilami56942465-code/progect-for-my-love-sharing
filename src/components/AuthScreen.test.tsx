import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthScreen } from './AuthScreen'
import { extractUserFacingError } from '../firebase/errorHandler'

const originalUserAgent = navigator.userAgent
const originalMatchMedia = window.matchMedia

function mockUserAgent(ua: string) {
  Object.defineProperty(window.navigator, 'userAgent', {
    value: ua,
    configurable: true,
  })
}

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
})

afterEach(() => {
  mockUserAgent(originalUserAgent)
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: originalMatchMedia,
  })
})

describe('AuthScreen Admin Google sign-in flow', () => {
  it('calls onGoogleSignIn without select_account by default and passes promptSelectAccount when switching accounts', async () => {
    const onGoogleSignIn = vi.fn(async () => undefined)
    render(
      <AuthScreen
        authError=""
        onMemberCodeSubmit={vi.fn(async () => undefined)}
        onGoogleSignIn={onGoogleSignIn}
      />,
    )

    fireEvent.click(screen.getByRole('tab', { name: 'Admin' }))
    fireEvent.click(screen.getByRole('button', { name: /continue with google/i }))
    await waitFor(() => expect(onGoogleSignIn).toHaveBeenCalledWith(undefined))

    const switchBtn = screen.getByRole('button', { name: /use a different google account/i })
    await waitFor(() => expect(switchBtn).toBeEnabled())
    fireEvent.click(switchBtn)
    await waitFor(() =>
      expect(onGoogleSignIn).toHaveBeenCalledWith({ promptSelectAccount: true }),
    )
  })

  it('shows Telegram open-in-Chrome guidance and hides broken full-page redirect inside Telegram WebView on Android', () => {
    mockUserAgent(
      'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 Telegram-Android/10.5.0',
    )

    render(
      <AuthScreen
        authError=""
        onMemberCodeSubmit={vi.fn(async () => undefined)}
        onGoogleSignIn={vi.fn(async () => undefined)}
        onGoogleRedirectSignIn={vi.fn(async () => undefined)}
      />,
    )

    // Member tab remains clean and uncluttered
    expect(screen.queryByText(/Telegram/i)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Admin' }))
    expect(screen.getByText(/Telegram/i)).toBeInTheDocument()
    const chromeLink = screen.getByRole('link', { name: /open in chrome/i })
    expect(chromeLink).toHaveAttribute('href', expect.stringContaining('intent://'))
    expect(screen.getByRole('button', { name: /copy link/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /full-page google sign-in/i })).not.toBeInTheDocument()
  })

  it('shows Android standalone Open in Chrome notice and passes normalized loginHint from phone troubleshooting', async () => {
    mockUserAgent(
      'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36',
    )
    Object.defineProperty(window.navigator, 'standalone', {
      value: true,
      configurable: true,
    })

    const onGoogleSignIn = vi.fn(async () => undefined)
    render(
      <AuthScreen
        authError=""
        onMemberCodeSubmit={vi.fn(async () => undefined)}
        onGoogleSignIn={onGoogleSignIn}
      />,
    )

    fireEvent.click(screen.getByRole('tab', { name: 'Admin' }))
    expect(screen.getByRole('link', { name: /open in chrome/i })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /says “account already exists” on phone/i }))
    fireEvent.change(screen.getByLabelText(/admin gmail hint/i), {
      target: { value: '  Leader@Gmail.com ' },
    })
    fireEvent.click(screen.getByRole('button', { name: /sign in directly with this gmail/i }))

    await waitFor(() => expect(onGoogleSignIn).toHaveBeenCalledWith({ loginHint: 'leader@gmail.com' }))
    Object.defineProperty(window.navigator, 'standalone', {
      value: false,
      configurable: true,
    })
  })

  it('supports keyboard Arrow/Home/End navigation and links tabs to tabpanels', () => {
    render(
      <AuthScreen
        authError=""
        onMemberCodeSubmit={vi.fn(async () => undefined)}
        onGoogleSignIn={vi.fn(async () => undefined)}
      />,
    )

    const memberTab = screen.getByRole('tab', { name: 'Member' })
    const adminTab = screen.getByRole('tab', { name: 'Admin' })

    expect(memberTab).toHaveAttribute('aria-selected', 'true')
    expect(memberTab).toHaveAttribute('tabindex', '0')
    expect(adminTab).toHaveAttribute('tabindex', '-1')
    expect(screen.getByRole('tabpanel', { name: 'Member' })).toBeInTheDocument()

    fireEvent.keyDown(memberTab, { key: 'ArrowRight' })
    expect(adminTab).toHaveAttribute('aria-selected', 'true')
    expect(adminTab).toHaveFocus()
    expect(screen.getByRole('tabpanel', { name: 'Admin' })).toBeInTheDocument()

    fireEvent.keyDown(adminTab, { key: 'Home' })
    expect(memberTab).toHaveAttribute('aria-selected', 'true')
    expect(memberTab).toHaveFocus()
  })
})

describe('extractUserFacingError Google mobile error messages', () => {
  it('translates account-exists-with-different-credential and disallowed-useragent cleanly', () => {
    const existsErr = Object.assign(new Error('auth/account-exists-with-different-credential'), {
      code: 'auth/account-exists-with-different-credential',
    })
    expect(extractUserFacingError(existsErr)).toMatch(/continue with google/i)

    const uaErr = Object.assign(new Error('disallowed_useragent'), {
      code: 'auth/disallowed-useragent',
    })
    expect(extractUserFacingError(uaErr)).toMatch(/chrome or safari/i)
  })
})
