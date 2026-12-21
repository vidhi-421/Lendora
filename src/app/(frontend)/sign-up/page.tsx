import Link from 'next/link'
import { redirect } from 'next/navigation'
import { appAuth } from '@/lib/app-auth'
import { AuthFrame, SignUpForm } from '@/lendora/auth/AuthForms'

export const metadata = { title: 'Create account · Lendora' }

export default async function SignUp() {
  if (await appAuth.getUser()) redirect('/app')
  return (
    <AuthFrame title="Create your account" sub="Save calculations, comparisons and reports securely." foot={<>Already have an account? <Link href="/sign-in" className="text-steel font-medium hover:underline">Sign in</Link></>}>
      <SignUpForm />
    </AuthFrame>
  )
}
