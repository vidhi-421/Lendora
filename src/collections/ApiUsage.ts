import type { CollectionConfig } from 'payload'

/**
 * Operational ledger of paid AI API calls (one document per call slot). Written only by the
 * server with overrideAccess; readable by Payload admins; never by app users. Holds no content.
 */
export const ApiUsage: CollectionConfig = {
  slug: 'api-usage',
  admin: { useAsTitle: 'key', group: 'System', defaultColumns: ['service', 'subject', 'day', 'createdAt'] },
  access: {
    read: ({ req: { user } }) => user?.collection === 'admins',
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'key', type: 'text', required: true, unique: true, index: true },
    { name: 'day', type: 'text', required: true, index: true },
    { name: 'service', type: 'select', required: true, index: true, options: ['stt', 'tts', 'llm'] },
    { name: 'subject', type: 'text', required: true, index: true },
  ],
}
