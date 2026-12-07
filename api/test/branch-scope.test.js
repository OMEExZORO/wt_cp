import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CriticalAlert } from '../src/models/critical-alert.js'

describe('alert board branch filter', () => {
  const alerts = new CriticalAlert({}, { timezone: 'Asia/Kolkata' })

  it('limits the list to one branch when asked', () => {
    const { where, params } = alerts.staffWhere({ branch_id: 'b1' })
    assert.match(where, /ba\.branch_id = \$\d+/)
    assert.ok(params.includes('b1'))
  })

  it('leaves the list unrestricted for clinic wide staff', () => {
    assert.doesNotMatch(alerts.staffWhere({}).where, /branch_id/)
  })
})
