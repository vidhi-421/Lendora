import Link from 'next/link'
import { redirect } from 'next/navigation'
import { appAuth } from '@/lib/app-auth'
import { AuthFrame, SignInForm } from '@/lendora/auth/AuthForms'
import { safeNext } from '@/lendora/routes'

export const metadata = { title: 'Sign in · Lendora' }

export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next)
  if (await appAuth.getUser()) redirect(next)
  return (
    <AuthFrame title="Welcome back" sub="Sign in to your Lendora account." foot={<>New to Lendora? <Link href="/sign-up" className="text-steel font-medium hover:underline">Create an account</Link> · <Link href="/demo" className="text-steel hover:underline">Continue as guest</Link></>}>
      <SignInForm next={next} />
    </AuthFrame>
  )
}
