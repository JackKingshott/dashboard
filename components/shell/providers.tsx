'use client'

import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider, useTheme } from 'next-themes'
import { Toaster } from 'sonner'

function Toasts() {
  const { resolvedTheme } = useTheme()
  return (
    <Toaster
      position="bottom-center" theme={resolvedTheme === 'light' ? 'light' : 'dark'} offset={88} mobileOffset={88}
      toastOptions={{ className: '!bg-surface !border-line !text-fg !rounded-xl !shadow-pop' }}
    />
  )
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [qc] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: true, retry: 1 } },
  }))
  return (
    <ThemeProvider attribute="class" defaultTheme="light" storageKey="ss-theme" enableSystem={false} disableTransitionOnChange>
      <QueryClientProvider client={qc}>
        {children}
        <Toasts />
      </QueryClientProvider>
    </ThemeProvider>
  )
}
