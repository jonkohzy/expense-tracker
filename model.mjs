export const colors = [
  '#129886',
  '#6297ec',
  '#ffab55',
  '#a68ae8',
  '#f5797e',
  '#91a5b5',
  '#d49351',
  '#68b758',
  '#d077ae',
  '#36b6cc',
]
export const currencies = [
  ...new Set([
    'SGD',
    'USD',
    'EUR',
    'GBP',
    'JPY',
    'KRW',
    'MYR',
    'THB',
    'TWD',
    'CNY',
    'HKD',
    'AUD',
    'IDR',
    'INR',
    'VND',
    'CAD',
    'NZD',
    'CHF',
    ...Intl.supportedValuesOf('currency'),
  ]),
]
export const id = () => crypto.randomUUID()
export const validNumber = (n) => Number.isFinite(+n) && +n > 0 && +n <= 1e13
export function validDate(s) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().startsWith(s)
  )
}
export function fresh() {
  return {
    base: 'SGD',
    rates: {},
    trips: [],
    expenses: [],
    categories: [
      ['Accommodation', 'bed-double'],
      ['Transport', 'train-front'],
      ['Food & drink', 'utensils'],
      ['Shopping', 'shopping-bag'],
      ['Activities', 'ticket'],
      ['Other', 'circle-ellipsis'],
    ].map(([name, icon], i) => ({ id: 'c' + i, name, icon, color: colors[i] })),
  }
}
export function sample() {
  const db = fresh()
  db.sample = true
  db.trips = [
    ['Japan', 'JP', 'JPY', 2000],
    ['Thailand', 'TH', 'THB', 900],
    ['South Korea', 'KR', 'KRW', 1500],
  ].map(([name, flag, currency, budget], i) => ({
    id: 't' + i,
    name,
    flag,
    currency,
    budget,
    sample: true,
  }))
  const rates = { JPY: 0.0086, THB: 0.038, KRW: 0.00095 }
  db.expenses = [
    ['Ichiran Ramen', 18, 2, 0, 1850],
    ['Shinkansen to Kyoto', 17, 1, 0, 14170],
    ['Hotel Gracery Shinjuku', 16, 0, 0, 48600],
    ['Uniqlo Ginza', 16, 3, 0, 9200],
    ['teamLab Borderless', 15, 4, 0, 4200],
    ['Suica top-up', 15, 1, 0, 3000],
    ['Flight to Tokyo', 14, 1, 0, 36400],
    ['Nishiki Market', 14, 2, 0, 6300],
    ['Street food tour', 12, 2, 1, 2850],
    ['Grand Palace tickets', 11, 4, 1, 1500],
    ['Bangkok riverside hotel', 10, 0, 1, 7600],
    ['Travel insurance', 9, 5, 1, 1840],
    ['Chatuchak Market', 9, 3, 1, 3850],
    ['Korean barbecue', 7, 2, 2, 118000],
    ['Seoul City Tour', 6, 4, 2, 85000],
    ['Airport express', 5, 1, 2, 26000],
    ['Myeongdong shopping', 5, 3, 2, 94000],
    ['L7 Hongdae', 4, 0, 2, 318000],
    ['Café hopping', 4, 2, 2, 59000],
    ['Travel eSIM', 3, 5, 2, 29000],
  ].map(([name, day, cat, t, amount], i) => {
    const trip = db.trips[t]
    return {
      id: 'e' + i,
      name,
      date: '2026-12-' + String(day).padStart(2, '0'),
      category: 'c' + cat,
      trip: trip.id,
      amount,
      currency: trip.currency,
      rate: rates[trip.currency],
      sample: true,
    }
  })
  return db
}
export function personal(db, keepTrip = '') {
  return {
    ...db,
    sample: false,
    expenses: db.expenses.filter((e) => !e.sample),
    trips: db.trips
      .filter((t) => !t.sample || t.id === keepTrip)
      .map((t) => (t.sample ? { ...t, budget: 0, sample: false } : t)),
  }
}
const precision = new Map()
export function digits(code) {
  if (!precision.has(code))
    precision.set(
      code,
      new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
        .maximumFractionDigits,
    )
  return precision.get(code)
}
export function ratePair(value, reversed = false) {
  if (!validNumber(value) || !validNumber(1 / value)) return { direct: null, inverse: null }
  return reversed ? { direct: 1 / value, inverse: +value } : { direct: +value, inverse: 1 / value }
}
export function convert(e, base) {
  const factor = 10 ** digits(base)
  const units = e.amount * e.rate * factor
  return Math.round(units + Number.EPSILON * units) / factor
}
export function changeBase(db, base, multiplier) {
  if (!validNumber(multiplier)) throw Error('Enter a positive conversion rate.')
  const rates = { [db.base]: +multiplier }
  for (const [code, r] of Object.entries(db.rates)) if (code !== base) rates[code] = r * multiplier
  return {
    ...db,
    base,
    rates,
    expenses: db.expenses.map((e) => ({ ...e, rate: e.currency === base ? 1 : e.rate * multiplier })),
    trips: db.trips.map((t) => ({ ...t, budget: +(t.budget * multiplier).toFixed(digits(base)) })),
  }
}
export function filter(db, { trip = '', category = '', q = '', from = '', to = '' }) {
  const query = q.trim().toLowerCase()
  return db.expenses.filter(
    (e) =>
      (!trip || e.trip === trip || (trip === 'none' && !e.trip)) &&
      (!category || e.category === category) &&
      (!from || e.date >= from) &&
      (!to || e.date <= to) &&
      (!query ||
        [
          e.name,
          e.currency,
          db.trips.find((t) => t.id === e.trip)?.name,
          db.categories.find((c) => c.id === e.category)?.name,
        ].some((s) => s?.toLowerCase().includes(query))),
  )
}
const columns = [
  'Description',
  'Date',
  'Category',
  'Trip',
  'Amount',
  'Currency',
  'Rate',
  'Base',
  'Converted',
]
function cell(value) {
  let str = String(value)
  if (/^\s*[=+@-]/.test(str)) str = "'" + str
  return '"' + str.replaceAll('"', '""') + '"'
}
export function toCSV(db, expenses) {
  const rows = expenses.map((e) => [
    e.name,
    e.date,
    db.categories.find((c) => c.id === e.category).name,
    db.trips.find((t) => t.id === e.trip)?.name || '',
    e.amount,
    e.currency,
    e.rate,
    db.base,
    convert(e, db.base),
  ])
  return '\uFEFF' + [columns, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')
}
function parseCSV(text) {
  const rows = []
  let row = [],
    field = '',
    quoted = false
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n'
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"'
        i++
      } else quoted = !quoted
    } else if (!quoted && (c === ',' || c === '\n')) {
      row.push(field.trim().replace(/^'(?=\s*[=+@-])/, ''))
      field = ''
      if (c === '\n') {
        if (row.some(Boolean)) rows.push(row)
        row = []
      }
    } else field += c
  }
  if (quoted) throw Error('The CSV has an unclosed quote.')
  return rows
}
export function importCSV(db, text) {
  const [header, ...rows] = parseCSV(text)
  const names = header?.map((s) => s.toLowerCase()) || []
  if (!rows.length || !['description', 'date', 'amount'].every((s) => names.includes(s)))
    throw Error('Include Description, Date and Amount columns and at least one expense.')
  const result = structuredClone(personal(db))
  for (const [i, row] of rows.entries()) {
    const get = (k) => row[names.indexOf(k)] || ''
    const currency = get('currency').toUpperCase() || db.base
    const rate = currency === db.base ? 1 : Number(get('rate'))
    const raw = get('amount')
    const amount = Number(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw) ? raw.replaceAll(',', '') : raw)
    const name = get('description'),
      date = get('date'),
      cat = get('category') || 'Other',
      trip = get('trip')
    function fail(msg) {
      throw Error('Row ' + (i + 2) + ' — ' + msg)
    }
    if (row.length !== header.length) fail('The number of columns does not match the header.')
    if (!name || !validDate(date) || !validNumber(amount))
      fail('Check the description, date (YYYY-MM-DD) and amount.')
    if (get('base') && get('base').toUpperCase() !== db.base)
      fail('Switch the home currency to match your file first.')
    if (!currencies.includes(currency) || !validNumber(rate))
      fail('Use a currency code and a positive rate into ' + db.base + '.')
    const lookup = (list, label, extra) => {
      const existing = list.find((x) => x.name.toLowerCase() === label.toLowerCase())
      if (existing) return existing.id
      const obj = { id: id(), name: label, ...extra }
      list.push(obj)
      return obj.id
    }
    const category = lookup(result.categories, cat, {
      icon: 'tag',
      color: colors[result.categories.length % colors.length],
    })
    const tripId = trip ? lookup(result.trips, trip, { flag: '', currency, budget: 0 }) : ''
    result.expenses.push({ id: id(), name, date, category, trip: tripId, amount, currency, rate })
  }
  return result
}
