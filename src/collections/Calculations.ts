import type { CollectionConfig, Access } from 'payload'

const owned: Access = ({ req: { user } }) =>
  user?.collection === 'admins' ? true : user?.collection === 'users' ? { owner: { equals: user.id } } : false

export const TOOLS = ['decoder', 'stress', 'buffer', 'compare', 'education'] as const

/** Saved financial calculations (reports), owned by one app user. */
export const Calculations: CollectionConfig = {
  slug: 'calculations',
  admin: { useAsTitle: 'title', group: 'Customers', defaultColumns: ['title', 'tool', 'owner', 'createdAt'] },
  access: {
    create: ({ req: { user } }) => user?.collection === 'users',
    read: owned,
    update: owned,
    delete: owned,
  },
  hooks: {
    beforeChange: [
      ({ req, operation, data }) => {
        // Owner is always the authenticated user; never trust client input.
        if (operation === 'create' && req.user?.collection === 'users') data.owner = req.user.id
        return data
      },
    ],
  },
  fields: [
    { name: 'owner', type: 'relationship', relationTo: 'users', required: true, index: true, access: { update: () => false } },
    { name: 'tool', type: 'select', required: true, options: TOOLS.map(t => ({ label: t, value: t })), index: true },
    { name: 'title', type: 'text', required: true, maxLength: 160 },
    { name: 'summary', type: 'json', required: true },
    { name: 'inputs', type: 'json', required: true },
  ],
}
