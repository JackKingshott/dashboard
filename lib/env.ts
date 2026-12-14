/** True when Supabase keys are set. Without them the app runs in demo mode (data stays in this browser). */
export const isCloud = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
