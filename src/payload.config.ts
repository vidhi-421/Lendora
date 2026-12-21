import { buildConfig } from 'payload'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import path from 'path'
import { buildFigmaConfig } from '@payloadcms/figma'
import { mcpPlugin } from '@payloadcms/plugin-mcp'
import { en as adminLanguage } from '@payloadcms/translations/languages/en'
import { fileURLToPath } from 'url'
import { Admins } from './collections/Admins'
import { Media } from './collections/Media'
import { Folders } from './collections/Folders'
import { Tags } from './collections/Tags'
import { Users } from './collections/Users'
import { Calculations } from './collections/Calculations'
import { AssistantMessages } from './collections/AssistantMessages'
import { ApiUsage } from './collections/ApiUsage'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const local = process.env.LENDORA_SQLITE_URL
const secret = process.env.PAYLOAD_SECRET
if (local && (!secret || secret.length < 32)) throw new Error('Set PAYLOAD_SECRET before starting local Payload.')
export default local ? buildConfig({
  secret: secret!,
  db: sqliteAdapter({ client: { url: local }, push: process.env.NODE_ENV !== 'production' }),
  admin: { user: Admins.slug, importMap: { baseDir: dirname } },
  collections: [Admins, Media, Folders, Tags, Users, Calculations, AssistantMessages, ApiUsage],
  typescript: { autoGenerate: false },
}) : buildFigmaConfig({
  admin: {
    user: Admins.slug,
    constrainWidth: true,
    dashboard: {
      widgets: [],
      defaultLayout: [
        { widgetSlug: 'activity', width: 'full' },
        { widgetSlug: 'collections', width: 'full' },
      ],
    },
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  i18n: {
    fallbackLanguage: 'en',
    supportedLanguages: { 'en': adminLanguage },
  },
  collections: [Admins, Media, Folders, Tags, Users, Calculations, AssistantMessages, ApiUsage],
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  localization: {
    locales: [{ code: 'en', label: 'English' }],
    fallback: true,
    defaultLocale: 'en',
  },
  plugins: [mcpPlugin({})],
  figma: {},
})
