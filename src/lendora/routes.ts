import type { Route } from './lib/store'
const ROUTES: Route[] = ['overview', 'decoder', 'stress', 'buffer', 'compare', 'education', 'reports', 'settings']
/** Map an optional catch-all slug to an app route, or null when unknown. */
export function routeFromSlug(slug?: string[]): Route | null {
  if (!slug || slug.length === 0) return 'overview'
  if (slug.length > 1) return null
  return ROUTES.includes(slug[0] as Route) && slug[0] !== 'overview' ? (slug[0] as Route) : null
}
export const safeNext = (n: unknown) => (typeof n === 'string' && /^\/app(\/[a-z]+)?$/.test(n) ? n : '/app')
