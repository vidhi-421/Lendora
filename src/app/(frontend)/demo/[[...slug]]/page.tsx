import { notFound } from 'next/navigation'
import ClientApp from '@/lendora/ClientApp'
import { routeFromSlug } from '@/lendora/routes'

export const metadata = { title: 'Lendora · Guest mode' }
export const dynamicParams = false
export function generateStaticParams() {
  return [{ slug: [] }, ...['decoder', 'stress', 'buffer', 'compare', 'education', 'reports', 'settings'].map(s => ({ slug: [s] }))]
}

export default async function DemoPage({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug } = await params
  const route = routeFromSlug(slug)
  if (!route) notFound()
  return <ClientApp mode="guest" account={null} route={route} />
}
