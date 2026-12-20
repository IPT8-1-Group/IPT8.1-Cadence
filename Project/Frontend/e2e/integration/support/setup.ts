import { request as requestFactory } from '@playwright/test'
import { call, credentials, loginToken } from './backend'

export default async function setup() {
  const request = await requestFactory.newContext()
  try {
    const admin = await loginToken(request, 'ADMIN')
    await call(request, 'POST', '/admin/users', admin, {
      ...credentials('USER'), role: 'user', firstName: 'Integration', lastName: 'Lehrperson',
      institution: 'Testschule', jobTitle: 'Lehrperson',
    }, 201)
  } finally { await request.dispose() }
}
