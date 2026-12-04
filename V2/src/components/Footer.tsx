import { Link } from 'react-router-dom'
import { ThemeToggle } from '../features/theme/ThemeToggle'
import { appBuildDate, appVersion, formatAppVersion } from '../lib/appVersion'

export function Footer() {
  return (
    <footer
      className="shrink-0 border-t border-line-soft px-4 py-6 text-center text-sm text-ink-subtle"
      style={{
        paddingLeft: 'max(1rem, env(safe-area-inset-left))',
        paddingRight: 'max(1rem, env(safe-area-inset-right))',
        paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))',
      }}
    >
      <ThemeToggle className="mx-auto mb-5 max-w-xs" />
      <p>© {new Date().getFullYear()} Naturklubben</p>
      <Link to="/datapolitik" className="mt-1 inline-block underline">
        Politik for dataopbevaring
      </Link>
      <p className="mt-3 text-xs text-ink-subtle">
        Version{' '}
        <span translate="no">{formatAppVersion(appVersion, appBuildDate)}</span>
      </p>
    </footer>
  )
}
