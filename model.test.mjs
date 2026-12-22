import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  sample,
  fresh,
  personal,
  filter,
  convert,
  ratePair,
  changeBase,
  toCSV,
  importCSV,
} from './model.mjs'

test('combine trip, category, date and search without changing the records', () => {
  const db = sample()
  const results = filter(db, {
    trip: 't0',
    category: 'c2',
    q: 'RAMEN',
    from: '2026-12-18',
    to: '2026-12-18',
  })
  assert.equal(results.length, 1)
  assert.equal(convert(results[0], db.base), 15.91)
  assert.equal(filter(db, { trip: 't1', q: 'ramen' }).length, 0)
  assert.equal(db.expenses.length, 20)
})

test('keep a selected trip without including its sample budget or sample rows', () => {
  const db = personal(sample(), 't0')
  assert.equal(db.expenses.length, 0)
  assert.equal(db.trips.length, 1)
  assert.equal(db.trips[0].budget, 0)
  assert.equal(personal(db).trips[0].name, 'Japan')
})

test('round individual conversions in the chosen home currency', () => {
  assert.equal(convert({ amount: 100.5, rate: 0.01 }, 'SGD'), 1.01)
  assert.equal(convert({ amount: 5, rate: 0.5 }, 'JPY'), 3)
  assert.equal(convert({ amount: 3, rate: 0.4128 }, 'KWD'), 1.238)
})

test('rebase budgets and historical rates while keeping original amounts', () => {
  const db = sample()
  db.rates.JPY = 0.02
  const changed = changeBase(db, 'JPY', 120)
  assert.equal(changed.trips[0].budget, 240000)
  assert.equal(changed.expenses[0].rate, 1)
  assert.equal(changed.expenses[0].amount, 1850)
  assert.equal(changed.rates.SGD, 120)
  assert.equal(changed.expenses.at(-1).rate, db.expenses.at(-1).rate * 120)
  assert.equal(db.expenses[0].rate, 0.0086)
})

test('CSV round trip with commas, quotes, line breaks and formula-like labels', () => {
  const db = sample()
  db.expenses[0].name = '=SUM(1,2)\n"lunch"'
  const csv = toCSV(db, db.expenses)
  assert.ok(csv.includes("'=SUM"))
  const imported = importCSV(fresh(), csv)
  assert.equal(imported.expenses[0].name, db.expenses[0].name)
  assert.equal(toCSV(imported, imported.expenses), csv)
  assert.equal(imported.trips.length, 3)
})

test('reject malformed or unconvertible spreadsheet rows without partial imports', () => {
  const db = fresh()
  const csv = 'Description,Date,Amount,Currency,Rate\nCoffee,2025-02-28,2,SGD,1\n'
  for (const row of [
    'Tea,2025-02-29,10,SGD,1',
    'Tea,2025-02-28,10,USD,',
    'Tea,2025-02-28,1,00,SGD,1',
    'Tea,2025-02-28,"1,50",SGD,1',
  ]) {
    assert.throws(() => importCSV(db, csv + row), /Row 3/)
  }
  assert.equal(db.expenses.length, 0)
})

test('reverse KRW and SGD for entry without changing the cost in SGD', () => {
  const pair = ratePair(1000, true)
  assert.deepEqual(pair, ratePair(0.001))
  assert.equal(convert({ amount: 18000, rate: pair.direct }, 'SGD'), 18)
  assert.equal(ratePair('1123.45', true).inverse, 1123.45)
  assert.equal(ratePair(0.00095).inverse, 1 / 0.00095)
})

test('empty or invalid rates do not produce a usable reciprocal', () => {
  for (const value of ['', null, undefined, 0, -1, Infinity, 'invalid']) {
    assert.deepEqual(ratePair(value, true), { direct: null, inverse: null })
  }
})
