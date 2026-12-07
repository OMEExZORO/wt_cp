import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AuthorizationError } from '../src/core/errors.js'
import { requireAuth } from '../src/middleware/require-auth.js'

const run = (path, user) => requireAuth()({ path, user }, async () => 'passed')

describe('temporary password gate', () => {
  const temporary = { id: 'u', role: 'receptionist', must_change_password: true }

  it('blocks the portal until the password is changed', async () => {
    await assert.rejects(run('/api/v1/appointments', temporary), AuthorizationError)
  })

  it('still allows the auth routes needed to change it', async () => {
    assert.equal(await run('/api/v1/auth/password', temporary), 'passed')
    assert.equal(await run('/api/v1/auth/me', temporary), 'passed')
  })

  it('does not affect accounts with their own password', async () => {
    assert.equal(await run('/api/v1/appointments', { id: 'u', role: 'admin', must_change_password: false }), 'passed')
  })
})
