import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checked, reconcile } from './sync.mjs'
import { sample, fresh, personal } from './model.mjs'

test('sample and real planners round trip', () => {
  for (const db of [sample(), fresh(), personal(sample(), 't0')])
    assert.deepEqual(checked(JSON.parse(JSON.stringify(db))), db)
})
test('concurrent edits to different records merge', () => {
  const db = sample(),
    a = sample(),
    b = sample()
  a.expenses[0].name = 'Ramen shop'
  b.expenses[1].amount = 1000
  b.rates.JPY = 0.01
  a.expenses.pop()
  const result = reconcile(db, a, b)
  assert.equal(result.expenses.length, 19)
  assert.equal(result.expenses[1].amount, 1000)
  assert.equal(result.expenses[0].name, 'Ramen shop')
  assert.equal(result.rates.JPY, 0.01)
})
test('conflicting edits, edit/delete and currency changes stop a stale save', () => {
  const db = sample(),
    a = sample(),
    b = sample()
  a.expenses[0].amount = 150
  b.expenses[0].amount = 180
  assert.throws(() => reconcile(db, a, b), /Another device/)
  b.expenses.shift()
  assert.throws(() => reconcile(db, a, b), /Another device/)
  a.base = 'USD'
  assert.throws(() => reconcile(db, a, sample()), /Another device/)
})
test('reject unsafe identifiers and dangling references during transfer', () => {
  for (const change of [{ id: '"><svg>' }, { category: 'unknown' }, { trip: 'missing' }, { rate: 0 }]) {
    const db = sample()
    Object.assign(db.expenses[0], change)
    assert.throws(() => checked(db))
  }
})
