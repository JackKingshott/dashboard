'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

export const SALES = [{ href: '/pipeline', label: 'Pipeline' }, { href: '/outreach', label: 'Outreach' }]
export const PLANNER = [{ href: '/tasks', label: 'Tasks' }, { href: '/meetings', label: 'Meetings' }]

/** Two-way switch between sibling pages, e.g. Pipeline | Outreach. */
export function SubNav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname()
  return (
    <div className="mb-5 inline-flex rounded-xl border border-line bg-surface-2 p-0.5">
      {items.map((i) => (
        <Link key={i.href} href={i.href}
          className={cn('flex h-8 items-center rounded-[10px] px-4 text-[13px] font-medium transition-all',
            path === i.href ? 'bg-surface text-fg shadow-sm ring-1 ring-line' : 'text-muted hover:text-fg')}>
          {i.label}
        </Link>
      ))}
    </div>
  )
}
