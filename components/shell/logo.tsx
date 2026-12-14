import { useId } from 'react'
import { cn } from '@/lib/utils'

/** The Scale Storm mark: an electric bolt rising through a storm-violet tile. */
export function Logo({ className }: { className?: string }) {
  const id = useId()
  return (
    <svg viewBox="0 0 32 32" className={cn('size-7 shrink-0', className)} aria-hidden>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8B7CFF" />
          <stop offset="1" stopColor="#3B5BFF" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill={`url(#${id}g)`} />
      <path d="M18.2 5.5 9.5 17.6h5.6l-1.9 8.9 9.3-12.6h-5.8l1.5-8.4Z" fill="#fff" />
    </svg>
  )
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <Logo />
      <span className="text-[15px] font-semibold tracking-tight">
        Scale<span className="text-muted">Storm</span>
      </span>
    </div>
  )
}
