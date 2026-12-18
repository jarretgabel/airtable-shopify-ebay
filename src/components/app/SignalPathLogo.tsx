import type { ReactNode } from 'react';

/** The Signal Path "Bars" mark: four rising bars, gear moving along the path from intake to sale. */
export function SignalPathMark({ className, accent = '#e2b98a', base = '#c89464' }: { className?: string; accent?: string; base?: string }): ReactNode {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true" focusable="false">
      <rect x="7" y="29" width="6.5" height="11" rx="3.25" fill={base} opacity=".38" />
      <rect x="16.5" y="22" width="6.5" height="18" rx="3.25" fill={base} opacity=".58" />
      <rect x="26" y="15" width="6.5" height="25" rx="3.25" fill={base} opacity=".8" />
      <rect x="35.5" y="8" width="6.5" height="32" rx="3.25" fill={accent} />
    </svg>
  );
}

/** Mark + "Signal Path" wordmark + "Resolution AV" byline. */
/** tone "sidebar" sits on the walnut sidebar; "page" follows the page's own ink color (light or dark). */
export function SignalPathLockup({ size = 'md', byline = true, tone = 'sidebar', className }: { size?: 'sm' | 'md' | 'lg'; byline?: boolean; tone?: 'sidebar' | 'page'; className?: string }): ReactNode {
  const mark = size === 'lg' ? 'h-11 w-11' : size === 'sm' ? 'h-7 w-7' : 'h-8 w-8';
  const word = size === 'lg' ? 'text-[2.35rem]' : size === 'sm' ? 'text-[1.3rem]' : 'text-[1.5rem]';
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap ${className ?? ''}`.trim()}>
      <SignalPathMark className={`${mark} shrink-0`} />
      <span className="flex flex-col leading-none">
        <span className={`font-display ${word} leading-[0.95] ${tone === 'page' ? 'text-[var(--ink)]' : 'text-[var(--sidebar-active-ink)]'}`}>Signal Path</span>
        {byline ? <span className="mt-1 text-[0.58rem] font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">Resolution AV</span> : null}
      </span>
    </span>
  );
}
