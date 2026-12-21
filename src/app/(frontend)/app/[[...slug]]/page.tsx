import { notFound, redirect } from 'next/navigation'
import { appAuth } from '@/lib/app-auth'
import ClientApp from '@/lendora/ClientApp'
import { routeFromSlug } from '@/lendora/routes'

export const metadata = { title: 'Lendora' }

export default async function AppPage({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug } = await params
  const route = routeFromSlug(slug)
  if (!route) notFound()
  const user = await appAuth.getUser()
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(route === 'overview' ? '/app' : `/app/${route}`)}`)
  const account = {
    id: user.id, name: user.name, email: user.email, createdAt: user.createdAt,
    preferences: { showDemoData: user.preferences?.showDemoData !== false, assistantEnabled: user.preferences?.assistantEnabled !== false, saveAssistantHistory: user.preferences?.saveAssistantHistory !== false },
  }
  return <ClientApp mode="account" account={account} route={route} />
}
