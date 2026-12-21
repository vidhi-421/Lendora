import type { CollectionConfig, Access } from 'payload'

/** App users can only see and edit their own account. */
const self: Access = ({ req: { user } }) =>
  user?.collection === 'admins' ? true : user?.collection === 'users' ? { id: { equals: user.id } } : false

export const Users: CollectionConfig = {
  slug: 'users',
  admin: { useAsTitle: 'email', group: 'Customers', defaultColumns: ['name', 'email', 'createdAt'] },
  auth: {
    tokenExpiration: 60 * 60 * 24, // 24h; sign-out clears the cookie
    maxLoginAttempts: 8,
    lockTime: 10 * 60 * 1000,
  },
  access: {
    create: () => true,
    read: self,
    update: self,
    delete: self,
  },
  fields: [
    { name: 'name', type: 'text', required: true, maxLength: 80 },
    {
      name: 'termsAcceptedAt',
      type: 'date',
      admin: { readOnly: true },
      access: { update: () => false },
    },
    {
      name: 'preferences',
      type: 'group',
      fields: [
        { name: 'showDemoData', type: 'checkbox', defaultValue: true },
        { name: 'assistantEnabled', type: 'checkbox', defaultValue: true },
        { name: 'saveAssistantHistory', type: 'checkbox', defaultValue: true },
      ],
    },
  ],
}
