import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { SLOT_HORIZON_DAYS, TOP_UP_SQL, topUpSlots } from '../src/jobs/slotTopUp.js'

describe('slot top up', () => {
  it('asks for the default horizon and reports created rows', async () => {
    const calls = []
    const db = { query: async (sql, params) => (calls.push([sql, params]), { rowCount: 42 }) }
    assert.deepEqual(await topUpSlots(db), { created: 42, horizon_days: SLOT_HORIZON_DAYS })
    assert.deepEqual(calls, [[TOP_UP_SQL, [SLOT_HORIZON_DAYS]]])
  })

  it('only extends past the last existing day and never overwrites', () => {
    assert.match(TOP_UP_SQL, /greatest\(l\.last_date \+ 1, t\.d\)/)
    assert.match(TOP_UP_SQL, /ON CONFLICT .* DO NOTHING/)
  })
})
