import Link from 'next/link'
import { AuthFrame, ForgotForm } from '@/lendora/auth/AuthForms'
import { emailConfigured } from '@/lib/api'

export const metadata = { title: 'Reset password · Lendora' }
export const dynamic = 'force-dynamic'

export default function Forgot() {
  return (
    <AuthFrame title="Reset your password" sub="Enter your account email and we’ll send a reset link." foot={<Link href="/sign-in" className="text-steel hover:underline">Back to sign in</Link>}>
      <ForgotForm configured={emailConfigured()} />
    </AuthFrame>
  )
}
