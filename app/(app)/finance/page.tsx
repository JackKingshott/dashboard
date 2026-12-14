'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Plus, Upload } from 'lucide-react'
import { Button, Empty, PageHeader, Segmented, Tabs } from '@/components/ui'
import { useQuickAdd } from '@/components/shell/app-shell'
import { useSession } from '@/components/shell/session'
import { Overview } from '@/components/finance/overview'
import { Transactions } from '@/components/finance/transactions'
import { Budgets, NetWorth, Savings, Subscriptions, Tax } from '@/components/finance/planning'
import type { Scope } from '@/lib/db/types'

type Tab = 'overview' | 'transactions' | 'tax' | 'budgets' | 'subscriptions' | 'savings' | 'networth'
const TABS: Record<Scope, { value: Tab; label: string }[]> = {
  business: [
    { value: 'overview', label: 'Overview' }, { value: 'transactions', label: 'Transactions' },
    { value: 'tax', label: 'Tax' }, { value: 'subscriptions', label: 'Subscriptions' },
  ],
  personal: [
    { value: 'overview', label: 'Overview' }, { value: 'transactions', label: 'Transactions' }, { value: 'budgets', label: 'Budgets' },
    { value: 'subscriptions', label: 'Subscriptions' }, { value: 'savings', label: 'Savings' }, { value: 'networth', label: 'Net worth' },
  ],
}

export default function FinancePage() {
  const s = useSession()
  const quick = useQuickAdd()
  const [scope, setScope] = useState<Scope>(() => (localStorage.getItem('ss:finance-scope') as Scope) || 'business')
  const [tabRaw, setTab] = useState<Tab>('overview')
  const [review, setReview] = useState(false)

  useEffect(() => { localStorage.setItem('ss:finance-scope', scope) }, [scope])
  const tab: Tab = TABS[scope].some((t) => t.value === tabRaw) ? tabRaw : 'overview'

  if (!s.isOwner) return <Empty title="Finance is private" className="py-20">Only the owner can see this page.</Empty>

  return (
    <div>
      <PageHeader title="Finance" sub="Every penny in and out, business and personal."
        actions={<>
          <Link href="/finance/import"><Button><Upload />Import</Button></Link>
          <Button variant="primary" onClick={() => quick('money')}><Plus />Add</Button>
        </>} />
      <Segmented value={scope} onChange={setScope} className="mb-4"
        options={[{ value: 'business', label: 'Business' }, { value: 'personal', label: 'Personal' }]} />
      <Tabs value={tab} onChange={(t) => { setTab(t); setReview(false) }} options={TABS[scope]} className="mb-6" />

      <div key={`${scope}-${tab}`} className="animate-in">
        {tab === 'overview' && <Overview scope={scope} onReview={() => { setReview(true); setTab('transactions') }} />}
        {tab === 'transactions' && <Transactions scope={scope} reviewFirst={review} />}
        {tab === 'tax' && <Tax />}
        {tab === 'budgets' && <Budgets />}
        {tab === 'subscriptions' && <Subscriptions scope={scope} />}
        {tab === 'savings' && <Savings />}
        {tab === 'networth' && <NetWorth />}
      </div>
    </div>
  )
}
