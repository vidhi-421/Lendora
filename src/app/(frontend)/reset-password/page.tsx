import Link from 'next/link'
import { AuthFrame, ResetForm } from '@/lendora/auth/AuthForms'

export const metadata = { title: 'Choose a new password · Lendora' }

export default async function Reset({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = (await searchParams).token ?? ''
  return (
    <AuthFrame title="Choose a new password" sub="Your new password replaces the old one immediately." foot={<Link href="/sign-in" className="text-steel hover:underline">Back to sign in</Link>}>
      <ResetForm token={token} />
    </AuthFrame>
  )
}
