import { currencies, validDate } from './model.mjs?v=2'

export const cloudUrl = 'https://roam-expenses-jonkohzy.builtglass32.chatgpt.site'
export const localOrigin = 'https://jonkohzy.github.io'
export const cloud = documentMode()
function documentMode() {
  return typeof document !== 'undefined' && document.documentElement.dataset.storage === 'cloud'
}
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const validCode = (code) => currencies.includes(code)
const positive = (n) => Number.isFinite(n) && n > 0
const validId = (id) => typeof id === 'string' && /^[a-zA-Z0-9-]{1,64}$/.test(id)
const named = (item) => typeof item.name === 'string' && item.name.trim().length > 0 && validId(item.id)
const unique = (items) => new Set(items.map((item) => item.id)).size === items.length
const distinctNames = (items) =>
  new Set(items.map((item) => item.name.toLowerCase())).size === items.length
// Validate the fields consumed by the UI before accepting a transfer or a server snapshot.
export function checked(data) {
  const invalid = () => {
    throw Error('This planner is invalid or incomplete. Choose a Roam backup.')
  }
  if (
    !data ||
    !validCode(data.base) ||
    !data.rates ||
    typeof data.rates !== 'object' ||
    Array.isArray(data.rates)
  )
    invalid()
  if (!Object.entries(data.rates).every(([code, n]) => validCode(code) && positive(n))) invalid()
  for (const items of [data.categories, data.trips, data.expenses]) {
    if (!Array.isArray(items) || !items.every((item) => item && named(item)) || !unique(items)) invalid()
  }
  if (
    !data.categories.length ||
    !data.categories.every((c) => /^#[0-9a-f]{6}$/i.test(c.color) && /^[a-z0-9-]+$/.test(c.icon))
  )
    invalid()
  if (
    !data.trips.every(
      (t) =>
        validCode(t.currency) &&
        typeof t.flag === 'string' &&
        /^(?:[A-Z]{2})?$/.test(t.flag) &&
        Number.isFinite(t.budget) &&
        t.budget >= 0,
    )
  )
    invalid()
  const trips = new Set(data.trips.map((t) => t.id)),
    categories = new Set(data.categories.map((c) => c.id))
  if (
    !data.expenses.every(
      (e) =>
        validCode(e.currency) &&
        positive(e.amount) &&
        positive(e.rate) &&
        typeof e.date === 'string' &&
        validDate(e.date) &&
        categories.has(e.category) &&
        (!e.trip || trips.has(e.trip)),
    )
  )
    invalid()
  return data
}
const conflict =
  'Another device changed the same data. Your change was not saved. Close this form to refresh and review it.'
// Apply independent changes from two devices. Never resurrect deleted rows or mix different home currencies.
export function reconcile(before, local, remote) {
  if (equal(local, remote)) return remote
  if (local.base !== before.base || remote.base !== before.base) throw Error(conflict)
  const result = { ...remote }
  const pick = (old, a, b) => {
    if (equal(a, old)) return b
    if (equal(b, old) || equal(a, b)) return a
    throw Error(conflict)
  }
  result.sample = pick(before.sample, local.sample, remote.sample)
  for (const field of ['trips', 'categories', 'expenses', 'rates']) {
    const map = (db) =>
      new Map(field === 'rates' ? Object.entries(db.rates) : db[field].map((item) => [item.id, item]))
    const old = map(before),
      a = map(local),
      b = map(remote)
    const merged = new Map()
    for (const key of new Set([...a.keys(), ...b.keys()])) {
      const value = pick(old.get(key), a.get(key), b.get(key))
      if (value !== undefined) merged.set(key, value)
    }
    result[field] = field === 'rates' ? Object.fromEntries(merged) : [...merged.values()]
  }
  if (!distinctNames(result.trips) || !distinctNames(result.categories)) throw Error(conflict)
  try {
    return checked(result)
  } catch {
    throw Error(conflict)
  }
}
export async function request(version, next) {
  const write = next !== undefined
  const options = {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: { 'X-Roam-Version': String(version) },
  }
  if (write) {
    options.method = 'POST'
    options.headers['Content-Type'] = 'application/json'
    options.body = JSON.stringify(checked(next))
  }
  const res = await fetch('/api/planner', options)
  if (res.status === 204) return null
  if (res.status === 413)
    throw Error('This planner exceeds the 1.5 MB sync limit. Export older expenses before adding more.')
  if (res.status === 409) return { conflict: true }
  if (!res.ok || !res.headers.get('content-type')?.includes('application/json'))
    throw Error('Cannot reach your private planner. Check your connection or sign in again.')
  const result = await res.json()
  if (!Number.isSafeInteger(result.version) || result.version < 0) throw Error('Invalid sync response.')
  if (write) return { version: result.version, db: next }
  return { version: result.version, db: result.version === 0 ? null : checked(result.db) }
}
export async function push(version, before, next, replace = false) {
  const result = await request(version, next)
  if (!result.conflict) return result
  if (replace) throw Error(conflict)
  const latest = await request(-1)
  const merged = reconcile(before, next, latest.db)
  const retry = await request(latest.version, merged)
  if (retry.conflict) throw Error(conflict)
  return retry
}
