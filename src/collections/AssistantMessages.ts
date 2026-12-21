import type { CollectionConfig, Access } from 'payload'

const owned: Access = ({ req: { user } }) =>
  user?.collection === 'admins' ? true : user?.collection === 'users' ? { owner: { equals: user.id } } : false

/** Lendora Financial Assistant conversation history for signed-in users. */
export const AssistantMessages: CollectionConfig = {
  slug: 'assistant-messages',
  admin: { useAsTitle: 'role', group: 'Customers', defaultColumns: ['role', 'owner', 'createdAt'] },
  access: {
    create: ({ req: { user } }) => user?.collection === 'users',
    read: owned,
    update: () => false,
    delete: owned,
  },
  hooks: {
    beforeChange: [({ req, operation, data }) => {
      if (operation === 'create' && req.user?.collection === 'users') data.owner = req.user.id
      return data
    }],
  },
  fields: [
    { name: 'owner', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'role', type: 'select', required: true, options: ['user', 'assistant'] },
    { name: 'content', type: 'textarea', required: true, maxLength: 8000 },
  ],
}
