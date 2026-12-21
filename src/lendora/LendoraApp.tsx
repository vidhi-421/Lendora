'use client'
import { AppProvider, type Account, type Mode, type Route } from './lib/store'
import { Shell } from './components/Shell'
import { Overview } from './screens/Overview'
import { Decoder } from './screens/Decoder'
import { Stress } from './screens/Stress'
import { Buffer } from './screens/Buffer'
import { Compare } from './screens/Compare'
import { Education } from './screens/Education'
import { Reports } from './screens/Reports'
import { Settings } from './screens/Settings'

const SCREENS = { overview: Overview, decoder: Decoder, stress: Stress, buffer: Buffer, compare: Compare, education: Education, reports: Reports, settings: Settings }

export default function LendoraApp({ mode, account, route }: { mode: Mode; account: Account | null; route: Route }) {
  const Screen = SCREENS[route]
  return <AppProvider mode={mode} account={account} route={route}><Shell><Screen /></Shell></AppProvider>
}
