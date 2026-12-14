'use client'

import * as React from 'react'
import Link from 'next/link'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Check, ChevronDown, Minus, Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'

// ─── Button ─────────────────────────────────────────────────────────
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
type Size = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm'

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg hover:bg-accent-hover shadow-[inset_0_1px_0_rgba(255,255,255,0.15)]',
  secondary: 'bg-surface-2 text-fg hover:bg-surface-3 border border-line',
  outline: 'border border-line-strong text-fg hover:bg-surface-2',
  ghost: 'text-muted hover:text-fg hover:bg-surface-2',
  danger: 'bg-bad-soft text-bad hover:bg-bad hover:text-white',
}
const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-lg',
  md: 'h-9 px-3.5 text-sm gap-2 rounded-lg',
  lg: 'h-11 px-5 text-[15px] gap-2 rounded-xl',
  icon: 'h-9 w-9 rounded-lg',
  'icon-sm': 'h-7 w-7 rounded-md',
}

export const Button = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }
>(({ className, variant = 'secondary', size = 'md', type = 'button', ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    className={cn(
      'inline-flex shrink-0 select-none items-center justify-center font-medium whitespace-nowrap transition-colors',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-40',
      '[&_svg]:size-4 [&_svg]:shrink-0',
      variants[variant], sizes[size], className,
    )}
    {...props}
  />
))
Button.displayName = 'Button'

// ─── Inputs ─────────────────────────────────────────────────────────
const field =
  'w-full rounded-lg border border-line bg-surface-2 px-3 text-sm text-fg placeholder:text-faint transition-colors ' +
  'hover:border-line-strong focus:border-accent focus:bg-surface focus:outline-none focus:ring-3 focus:ring-accent-soft disabled:opacity-50'

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn(field, 'h-9', className)} {...props} />,
)
Input.displayName = 'Input'

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} className={cn(field, 'min-h-20 py-2 leading-relaxed', className)} {...props} />,
)
Textarea.displayName = 'Textarea'

export function Select({
  className, children, ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={cn('relative', className)}>
      <select className={cn(field, 'h-9 cursor-pointer appearance-none pr-8')} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-faint" />
    </div>
  )
}

/** £ input that accepts typing like "1,200.50". */
export function MoneyInput({
  value, onChange, className, autoFocus, placeholder = '0.00', ...rest
}: { value: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return (
    <div className={cn('relative', className)}>
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-faint">£</span>
      <Input
        inputMode="decimal" autoFocus={autoFocus} placeholder={placeholder}
        value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.,-]/g, ''))}
        className="num pl-7" {...rest}
      />
    </div>
  )
}

export function Field({ label, hint, children, className }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn('flex flex-col gap-1.5', className)}>
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="text-xs text-faint">{hint}</span>}
    </label>
  )
}

export function Checkbox({ checked, onChange, className, label }: { checked: boolean; onChange: (v: boolean) => void; className?: string; label?: string }) {
  return (
    <button
      type="button" role="checkbox" aria-checked={checked} aria-label={label}
      onClick={(e) => { e.stopPropagation(); onChange(!checked) }}
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded-md border transition-all',
        checked ? 'border-accent bg-accent text-white' : 'border-line-strong hover:border-accent',
        className,
      )}
    >
      {checked && <Check className="size-3.5" strokeWidth={3} />}
    </button>
  )
}

/** −  12  +  counter, big enough for thumbs. */
export function Stepper({ value, onChange, min = 0, label, size = 'md' }: { value: number; onChange: (v: number) => void; min?: number; label?: string; size?: 'sm' | 'md' }) {
  const btn = size === 'sm' ? 'size-8' : 'size-10'
  return (
    <div className={cn('flex items-center border border-line bg-surface-2', size === 'sm' ? 'rounded-lg' : 'rounded-xl')}>
      <button type="button" aria-label={`Less ${label ?? ''}`} onClick={() => onChange(Math.max(min, value - 1))}
        className={cn(btn, 'flex items-center justify-center rounded-l-[inherit] text-muted hover:bg-surface-3 hover:text-fg active:scale-95')}>
        <Minus className="size-4" />
      </button>
      <input
        aria-label={label} inputMode="numeric" value={value}
        onChange={(e) => { const n = parseInt(e.target.value.replace(/\D/g, '') || '0'); onChange(Math.max(min, n)) }}
        onFocus={(e) => e.target.select()}
        className={cn('num min-w-0 bg-transparent text-center font-semibold focus:outline-none', size === 'sm' ? 'w-9 flex-1 text-sm' : 'w-12 text-base')}
      />
      <button type="button" aria-label={`More ${label ?? ''}`} onClick={() => onChange(value + 1)}
        className={cn(btn, 'flex items-center justify-center rounded-r-[inherit] text-muted hover:bg-surface-3 hover:text-fg active:scale-95')}>
        <Plus className="size-4" />
      </button>
    </div>
  )
}

// ─── Surfaces ───────────────────────────────────────────────────────
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('min-w-0 rounded-2xl border border-line bg-surface shadow-card', className)} {...props} />
}

export function CardHeader({ title, sub, action, className }: { title: React.ReactNode; sub?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-5 pt-4 pb-3', className)}>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold tracking-tight">{title}</h3>
        {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
      </div>
      {action}
    </div>
  )
}

const tones = {
  neutral: 'bg-surface-2 text-muted border-line',
  accent: 'bg-accent-soft text-accent border-transparent',
  good: 'bg-good-soft text-good border-transparent',
  warn: 'bg-warn-soft text-warn border-transparent',
  bad: 'bg-bad-soft text-bad border-transparent',
}
export type Tone = keyof typeof tones

export function Badge({ tone = 'neutral', className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn('inline-flex h-5 shrink-0 items-center gap-1 rounded-md border px-1.5 text-[11px] font-medium whitespace-nowrap [&_svg]:size-3', tones[tone], className)}
      {...props}
    />
  )
}

export function Progress({ value, tone = 'accent', className }: { value: number; tone?: 'accent' | 'good' | 'warn' | 'bad'; className?: string }) {
  const color = { accent: 'bg-accent', good: 'bg-good', warn: 'bg-warn', bad: 'bg-bad' }[tone]
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-surface-3', className)}>
      <div className={cn('h-full rounded-full transition-[width] duration-500', color)} style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }} />
    </div>
  )
}

export function Empty({ icon: Icon, title, children, action, className }: {
  icon?: React.ComponentType<{ className?: string }>; title: string; children?: React.ReactNode; action?: React.ReactNode; className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-10 text-center', className)}>
      {Icon && <div className="mb-3 flex size-10 items-center justify-center rounded-xl bg-surface-2 text-faint"><Icon className="size-5" /></div>}
      <p className="text-sm font-medium">{title}</p>
      {children && <p className="mt-1 max-w-xs text-sm text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-surface-2', className)} />
}

/** Segmented control, e.g. Business | Personal */
export function Segmented<T extends string>({ value, onChange, options, className, size = 'md' }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; className?: string; size?: 'sm' | 'md'
}) {
  return (
    <div className={cn('inline-flex rounded-xl border border-line bg-surface-2 p-0.5', className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={cn(
            'flex-1 rounded-[10px] font-medium whitespace-nowrap transition-all',
            size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3.5 text-[13px]',
            value === o.value ? 'bg-surface text-fg shadow-sm ring-1 ring-line' : 'text-muted hover:text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Underlined page-level tabs. */
export function Tabs<T extends string>({ value, onChange, options, className }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode; count?: number }[]; className?: string
}) {
  return (
    <div className={cn('-mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 md:mx-0 md:px-0', className)}>
      {options.map((o) => (
        <button
          key={o.value} type="button" onClick={() => onChange(o.value)}
          className={cn(
            'relative -mb-px flex h-10 items-center gap-1.5 border-b-2 px-3 text-[13px] font-medium whitespace-nowrap transition-colors',
            value === o.value ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg',
          )}
        >
          {o.label}
          {o.count != null && o.count > 0 && <span className="num rounded-md bg-surface-2 px-1.5 text-[11px] text-muted">{o.count}</span>}
        </button>
      ))}
    </div>
  )
}

// ─── Dialog / Sheet ─────────────────────────────────────────────────
export function Dialog({ open, onOpenChange, title, description, children, footer, side = 'center', className }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: React.ReactNode; description?: React.ReactNode
  children: React.ReactNode; footer?: React.ReactNode; side?: 'center' | 'right'; className?: string
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 animate-in bg-black/50 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            'fixed z-50 flex flex-col border border-line bg-surface shadow-pop focus:outline-none',
            side === 'center'
              ? 'inset-x-0 bottom-0 max-h-[92dvh] animate-up rounded-t-2xl sm:inset-x-auto sm:top-[12vh] sm:bottom-auto sm:left-1/2 sm:max-h-[80vh] sm:w-full sm:max-w-lg sm:-translate-x-1/2 sm:rounded-2xl'
              : 'inset-y-0 right-0 w-full animate-in sm:max-w-xl sm:rounded-l-2xl',
            className,
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-base font-semibold tracking-tight">{title}</DialogPrimitive.Title>
              {description && <DialogPrimitive.Description className="mt-0.5 text-sm text-muted">{description}</DialogPrimitive.Description>}
            </div>
            <DialogPrimitive.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Close"><X /></Button>
            </DialogPrimitive.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="pb-safe flex items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

// ─── Page chrome ────────────────────────────────────────────────────
export function PageHeader({ title, sub, actions, className }: { title: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('mb-6 flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** A KPI tile: label, value, optional delta/sub line. */
export function Stat({ label, value, sub, delta, icon: Icon, className, href }: {
  label: string; value: React.ReactNode; sub?: React.ReactNode
  delta?: { value: string; good: boolean } | null
  icon?: React.ComponentType<{ className?: string }>; className?: string; href?: string
}) {
  const inner = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted">{label}</span>
        {Icon && <Icon className="size-4 text-faint" />}
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight">{value}</div>
      {(sub || delta) && (
        <div className="mt-1 flex items-center gap-1.5 text-xs text-muted">
          {delta && <span className={cn('num font-medium', delta.good ? 'text-good' : 'text-bad')}>{delta.value}</span>}
          {sub}
        </div>
      )}
    </>
  )
  const cls = cn('block rounded-2xl border border-line bg-surface p-4 shadow-card', href && 'transition-colors hover:border-line-strong', className)
  return href ? <Link href={href} className={cls}>{inner}</Link> : <div className={cls}>{inner}</div>
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-muted">{children}</kbd>
}
