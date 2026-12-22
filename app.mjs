import { cloud, cloudUrl, localOrigin, checked, request, push } from './sync.mjs?v=3'
import {
  colors,
  currencies,
  id,
  validNumber,
  ratePair,
  fresh,
  sample,
  personal,
  convert,
  changeBase,
  filter,
  toCSV,
  importCSV,
} from './model.mjs?v=2'

const $ = (s) => document.querySelector(s)
const main = $('#main'),
  modal = $('#modal')
const key = 'roam-planner-v1'
let db,
  saved,
  blocked = false
if (!cloud)
  try {
    saved = localStorage.getItem(key)
    db = saved ? JSON.parse(saved) : sample()
  } catch {
    blocked = true
    db = fresh()
  }
let page = 'overview',
  filters = {},
  sort = 'date',
  order = -1,
  current = 1,
  timer
const size = 10
const pages = {
  overview: ['Overview', 'layout-dashboard'],
  trips: ['Trips', 'luggage'],
  categories: ['Categories', 'tags'],
  rates: ['Exchange rates', 'arrow-right-left'],
}
const escapeHTML = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const h = escapeHTML
const icon = (name, n = 18) =>
  `<svg aria-hidden="true" class="icon" width="${n}" height="${n}"><use href="assets/icons.svg#${name}"/></svg>`
const button = (act, label, ic = '', cls = '', val = '', title = '') =>
  `<button type="button" data-act="${act}" data-val="${h(val)}" class="${cls}" ${title ? `title="${h(title)}" aria-label="${h(title)}"` : ''}>${ic ? icon(ic) : ''}${label}</button>`
const option = (value, label, selected) =>
  `<option value="${h(value)}" ${value === selected ? 'selected' : ''}>${h(label)}</option>`
const flag = (code) =>
  code
    ? Array.from(code.toUpperCase(), (c) => String.fromCodePoint(127397 + c.charCodeAt(0))).join('')
    : ''
const country = (c) => ({ EUR: 'EU', GBP: 'GB', XOF: '', XAF: '', XCD: '', XPF: '' })[c] ?? c.slice(0, 2)
const fmt = (n, c = db.base) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: c,
    currencyDisplay: 'narrowSymbol',
  }).format(n)
// Remember the display direction for each pair until the page is reloaded.
const reversedPairs = new Set()
const rateFmt = (n) => Number(n.toPrecision(9)).toString()
const dateFmt = (s) =>
  new Date(s + 'T12:00:00').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
const today = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const findTrip = (x) => db.trips.find((t) => t.id === x)
const findCat = (x) => db.categories.find((c) => c.id === x)
const total = (list) => Number(list.reduce((sum, e) => sum + convert(e, db.base), 0).toFixed(4))
const badge = (c) => `<span class="badge" style="--color:${c.color}">${icon(c.icon, 19)}</span>`
const dot = (c) => `<i class="dot" style="background:${c.color}"></i>`
const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
const input = (name, label, value = '', attrs = '') =>
  `<label>${label}<input name="${name}" value="${h(value)}" ${attrs}></label>`
const field = (name, label, options, attrs = '') =>
  `<label>${label}<select name="${name}" ${attrs}>${options}</select></label>`
const numAttrs = 'type="number" inputmode="decimal" min="0" max="10000000000000" step="any" required'
const currencyNames = new Intl.DisplayNames('en', { type: 'currency' })
const currencyOptions = (c) =>
  currencies.map((code) => option(code, code + ' · ' + currencyNames.of(code), c)).join('')
const tripOptions = (selected, trips = db.trips) =>
  trips.map((t) => option(t.id, (t.flag ? flag(t.flag) + ' ' : '') + t.name, selected)).join('')
const catOptions = (selected) => db.categories.map((c) => option(c.id, c.name, selected)).join('')
function notify(message) {
  clearTimeout(timer)
  $('#toast').textContent = message
  $('#toast').hidden = false
  timer = setTimeout(() => ($('#toast').hidden = true), 3500)
}
let version = -1,
  saving = false,
  checking = false,
  status = 'Connecting'
const syncButton = () =>
  button('sync', cloud ? status : 'Sync', 'cloud', 'sync-button', '', 'Sync across devices')
function setStatus(value) {
  status = value
  const b = $('.sync-button')
  if (b) b.innerHTML = icon('cloud') + value
}
function syncError(e) {
  return e instanceof TypeError || e.name === 'TimeoutError'
    ? 'Could not confirm the save. Check your connection and try again.'
    : e.message
}
async function pull() {
  if (!cloud || checking || saving || modal.open || (document.hidden && version >= 0)) return
  checking = true
  const initial = version === -1
  if (initial) main.innerHTML = '<div class="empty"><h2>Opening your private planner…</h2></div>'
  try {
    const result = await request(version)
    if (saving || modal.open) return
    setStatus('Synced')
    if (!result || result.version <= version) return
    version = result.version
    db = result.db ?? sample()
    if (filters.trip && filters.trip !== 'none' && !findTrip(filters.trip)) filters.trip = ''
    if (filters.category && !findCat(filters.category)) filters.category = ''
    const typing = document.activeElement?.id === 'query'
    const caret = typing ? $('#query').selectionStart : null
    render()
    if (typing) {
      $('#query').focus({ preventScroll: true })
      $('#query').setSelectionRange(caret, caret)
    }
    if (!initial) notify('Updated from another device')
  } catch {
    setStatus('Retry')
    if (initial)
      main.innerHTML = `<section class="panel empty"><h2>Cannot open your planner</h2><p>Check your connection and ChatGPT sign-in.</p>${button('retry', 'Try again', 'refresh-cw', 'primary')}</section>`
  } finally {
    checking = false
  }
}
async function commit(next, message, reset = false, replace = false) {
  if (saving) return
  if (cloud) {
    saving = true
    modal.inert = true
    setStatus('Saving…')
    try {
      const stored = await push(version, db, next, replace)
      version = stored.version
      db = stored.db
      setStatus('Synced')
    } catch (e) {
      setStatus('Review')
      return error(syncError(e))
    } finally {
      modal.inert = false
      saving = false
    }
  } else {
    try {
      if (blocked) throw Error()
      if (saved !== localStorage.getItem(key))
        return error('Your data changed in another tab. Reload before saving.')
      const str = JSON.stringify(next)
      localStorage.setItem(key, str)
      saved = str
      db = next
    } catch {
      return error('Could not save. Check browser storage permissions or available space.')
    }
  }
  if (reset) {
    filters = {}
    current = 1
  }
  modal.close()
  render()
  notify(message)
}
function error(message) {
  if (modal.open) $('#error').textContent = message
  else notify(message)
}
function navigate(to, trip = '') {
  page = to
  filters = { trip }
  current = 1
  render()
  window.scrollTo(0, 0)
}
function render() {
  $('#header').innerHTML =
    `<a class="brand" href="./" data-act="overview"><img src="assets/roam.svg" alt="">Roam</a>
    <nav>${Object.entries(pages)
      .map(([k, [label, ic]]) => button(k, label, ic, k === page ? 'active' : ''))
      .join('')}</nav>
    <div class="head-actions">${syncButton()}${button('base', `<span class="flag">${flag(country(db.base))}</span>${db.base}${icon('chevron-down', 15)}`, '', 'currency', '', 'Change home currency')}
    <span class="divider"></span>${button('settings', '', 'settings', 'plain', '', 'Settings and data')}</div>`
  main.innerHTML =
    (blocked
      ? '<p class="error">Local storage unavailable. Enable storage and reload to use Roam.</p>'
      : '') +
    (page === 'overview' ? overview() : management()) +
    `<footer>${cloud ? icon('cloud', 15) + ' Private planner' : icon('hard-drive', 15) + ' Saved in this browser only'} <span>·</span> ${button('data', 'Import or export CSV', '', 'link')}</footer>`
  if (page === 'overview') refresh()
}
function picker(name, ic, label, items, active) {
  return `<div class="picker ${active ? 'selected' : ''}">${icon(ic, 17)}<span>${h(label)}</span>${icon('chevron-down', 15)}
    <select id="${name}" aria-label="Filter by ${name}">${items}</select></div>`
}
function overview() {
  const trip = filters.trip,
    cat = filters.category
  return `<div class="headline"><div class="title"><h1>Expense overview</h1>
    ${picker('trip', 'luggage', findTrip(trip)?.name || (trip === 'none' ? 'No trip' : 'All trips'), option('', 'All trips', trip) + tripOptions(trip) + option('none', 'No trip', trip) + option('new', '＋ New trip'), trip)}</div>
    <div class="actions">${button('export', 'Export', 'download')}${button('add', 'Add expense', 'plus', 'primary')}</div></div>
    <div id="summary" class="summary"></div>
    <section class="panel ledger">
      <div class="toolbar"><h2>Expenses</h2><div class="controls">
        <label class="search">${icon('search', 17)}<input type="search" id="query" aria-label="Search expenses" placeholder="Search expenses" value="${h(filters.q)}"></label>
        ${picker('category', 'tags', findCat(cat)?.name || 'All categories', option('', 'All categories', cat) + catOptions(cat), cat)}
        ${button('date', filters.from || filters.to ? 'Date filtered' : 'Date range', 'calendar-days', filters.from || filters.to ? 'selected' : '')}
      </div></div>
      <div id="rows"></div>
    </section>`
}
function summary(list) {
  const sum = total(list)
  const amounts = new Map()
  for (const e of list) amounts.set(e.category, (amounts.get(e.category) || 0) + convert(e, db.base))
  const groups = db.categories
    .map((c) => ({ ...c, value: amounts.get(c.id) || 0 }))
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value)
  let offset = 0
  const segments = groups
    .map((c) => {
      const p = (c.value / sum) * 100,
        gap = groups.length === 1 ? 0 : Math.min(p * 0.15, 0.55)
      const arc = `<circle cx="60" cy="60" r="49" pathLength="100" fill="none" stroke="${c.color}" stroke-width="18" stroke-dasharray="${p - gap} ${100 - p + gap}" stroke-dashoffset="${-offset}"><title>${h(c.name)} · ${fmt(c.value)}</title></circle>`
      offset += p
      return arc
    })
    .join('')
  const trip = findTrip(filters.trip),
    trips = new Set(list.map((e) => e.trip).filter(Boolean)).size
  return `<section class="hero panel">
      <div class="hero-label">${icon('wallet', 20)} Total spent</div>
      <div class="amount" style="--len:${fmt(sum).length}">${fmt(sum)} <small>${db.base}</small></div>
      <div class="stats">${icon('receipt-text', 17)} ${count(list.length, 'expense')} <span class="divider"></span>${icon('luggage', 17)} ${h(trip?.name || count(trips, 'trip'))}</div>
      ${trip?.budget ? `<div class="budget-label">${fmt(trip.budget)} trip budget</div>` : ''}
      ${db.sample ? button('clear', 'Sample data ' + icon('x', 13), '', 'sample', '', 'Dismiss sample data') : ''}
    </section>
    <section class="panel breakdown"><h2>Spending by category</h2>
      <div class="chart-body">
        <svg class="donut" viewBox="0 0 120 120" role="img" aria-label="Spending by category">${segments || '<circle cx="60" cy="60" r="49" fill="none" stroke="#eff2f2" stroke-width="18"/>'}</svg>
        <div class="legend">${groups.map((c) => `<button class="legend-row" data-act="filterCat" data-val="${c.id}">${dot(c)}<span>${h(c.name)}</span><b>${fmt(c.value)}</b><em>${Math.round((c.value / sum) * 100)}%</em></button>`).join('') || '<p>Category totals will appear here when you add expenses.</p>'}</div>
      </div>
    </section>`
}
function sortedRows() {
  const get = (e) => (sort === 'converted' ? convert(e, db.base) : e[sort])
  return filter(db, filters).sort(
    (a, b) => order * (typeof get(a) === 'number' ? get(a) - get(b) : get(a).localeCompare(get(b))),
  )
}
function rows(list) {
  const header = (k, title) =>
    button(
      'sort',
      title + (sort === k ? icon(order === -1 ? 'arrow-down' : 'arrow-up', 14) : ''),
      '',
      'sort',
      k,
    )
  if (!list.length) {
    const has = db.expenses.length
    return `<div class="empty">${icon(has ? 'search' : 'receipt-text', 30)}<h3>${has ? 'No matching expenses' : 'No expenses yet'}</h3>${has ? button('reset', 'Clear filters') : button('add', 'Add your first expense', 'plus')}</div>`
  }
  const max = Math.ceil(list.length / size)
  current = Math.min(current, max)
  const start = (current - 1) * size
  return `<table><thead><tr><th>${header('name', 'Expense')}</th><th>${header('date', 'Date')}</th><th>Category</th><th>Trip</th><th>Original amount</th><th>${header('converted', 'Amount (' + db.base + ')')}</th><th></th></tr></thead><tbody>
    ${list
      .slice(start, start + size)
      .map((e) => {
        const cat = findCat(e.category),
          trip = findTrip(e.trip)
        return `<tr data-act="edit" data-val="${e.id}">
        <td><div class="expense-name">${badge(cat)}<div>${h(e.name)}<small>${dateFmt(e.date)}${trip ? ' · ' + h(trip.name) : ''}</small></div></div></td>
        <td>${dateFmt(e.date)}</td>
        <td><div class="category">${dot(cat)}${h(cat.name)}</div></td>
        <td>${trip ? `<div class="trip"><span class="flag">${flag(trip.flag) || icon('luggage', 16)}</span>${h(trip.name)}</div>` : '—'}</td>
        <td>${fmt(e.amount, e.currency)} <span class="code">${e.currency}</span></td>
        <td title="1 ${e.currency} = ${rateFmt(e.rate)} ${db.base}">${fmt(convert(e, db.base))}<small>${fmt(e.amount, e.currency)} ${e.currency}</small></td>
        <td>${button('options', '', 'ellipsis', 'plain', e.id, 'Actions for ' + e.name)}</td></tr>`
      })
      .join('')}</tbody></table>
    <div class="pager"><span>${start + 1}–${Math.min(start + size, list.length)} of ${count(list.length, 'expense')}</span>
      <button data-act="prev" aria-label="Previous page" ${current === 1 ? 'disabled' : ''}>${icon('chevron-left', 16)}</button>
      <button data-act="next" aria-label="Next page" ${current === max ? 'disabled' : ''}>${icon('chevron-right', 16)}</button></div>`
}
function refresh() {
  const list = sortedRows()
  $('#summary').innerHTML = summary(list)
  $('#rows').innerHTML = rows(list)
}
function swapDirection(key) {
  if (reversedPairs.has(key)) reversedPairs.delete(key)
  else reversedPairs.add(key)
}
function rateQuote(code, value) {
  const reversed = reversedPairs.has(code + db.base)
  const pair = ratePair(value)
  return reversed
    ? `1 ${db.base} = ${rateFmt(pair.inverse)} ${code}`
    : `1 ${code} = ${rateFmt(pair.direct)} ${db.base}`
}
function rateCard(code, value) {
  return `<h3 aria-live="polite">${rateQuote(code, value)}</h3>${button('swapCard', 'Reverse rate', 'arrow-right-left', 'link', code)}`
}
function management() {
  const isTrip = page === 'trips',
    isRate = page === 'rates'
  const items = isTrip
    ? db.trips
    : isRate
      ? Object.entries(db.rates).map(([id, rate]) => ({ id, rate }))
      : db.categories
  const type = isTrip ? 'trip' : isRate ? 'rate' : 'category'
  return `<div class="headline"><h1>${pages[page][0]}</h1><div class="actions">${db.sample ? button('clear', 'Dismiss sample data', '', 'link') : ''}${button(type, 'Add ' + type, 'plus', 'primary')}</div></div>
    ${isRate ? `<p>Reverse a rate to see the same conversion in the other direction. Rate changes apply to new expenses only.</p>` : ''}
    <div class="cards">${items
      .map((item) => {
        const list = db.expenses.filter((e) => e[type] === item.id || (isRate && e.currency === item.id))
        const sum = total(list)
        const mark = isTrip
          ? flag(item.flag) || icon('luggage', 25)
          : isRate
            ? flag(country(item.id))
            : badge(item)
        return `<section class="panel item"><div class="item-top"><span class="mark">${mark}</span><h2>${h(item.name || item.id)}</h2>${button(type, '', 'pencil', 'plain', item.id, 'Edit ' + h(item.name || item.id))}</div>
        ${
          isRate
            ? rateCard(item.id, item.rate)
            : `<h3>${fmt(sum)} <span class="code">${db.base}</span></h3>
        ${item.budget ? `<progress value="${Math.min(sum, item.budget)}" max="${item.budget}"></progress><p>${fmt(Math.abs(item.budget - sum))} ${sum > item.budget ? 'over budget' : 'left of ' + fmt(item.budget)}</p>` : ''}
        ${button(isTrip ? 'viewTrip' : 'viewCat', count(list.length, 'expense') + icon('chevron-right', 16), '', 'link', item.id)}`
        }
      </section>`
      })
      .join(
        '',
      )}</div>${items.length ? '' : `<div class="empty panel">${icon(pages[page][1], 34)}<h3>No ${isTrip ? 'trips' : 'saved rates'} yet</h3>${button(type, 'Add ' + type, 'plus')}</div>`}`
}
function show(title, body, submit, onSave, extra = '', cancel = 'Cancel') {
  modal.innerHTML = `<form><div class="dialog-title"><h2 id="dialog-title">${h(title)}</h2>${button('close', '', 'x', 'plain', '', 'Close')}</div>
    ${body}<div class="error" id="error" role="alert"></div>
    ${submit ? `<div class="actions">${extra}${button('close', cancel)}<button class="primary" type="submit">${submit}</button></div>` : ''}
    </form>`
  if (!modal.open) modal.showModal()
  const form = modal.querySelector('form')
  form.onsubmit = async (ev) => {
    ev.preventDefault()
    $('#error').textContent = ''
    try {
      await onSave(Object.fromEntries(new FormData(form)))
    } catch (e) {
      error(e.message)
    }
  }
  form.querySelector('input:not([type=hidden]),select')?.focus()
  return form
}
function confirmAction(title, text, label, fn) {
  show(title, `<p>${h(text)}</p>`, label, fn)
}
function removeButton(type, item) {
  return item ? button('remove', 'Delete', 'trash-2', 'danger', type + ':' + item.id) : ''
}
function removeItem(value) {
  const [type, target] = value.split(':')
  if (type === 'rate') {
    const rates = { ...db.rates }
    delete rates[target]
    return commit({ ...db, rates }, 'Rate removed')
  }
  const key = { trip: 'trips', category: 'categories', expense: 'expenses' }[type]
  const item = db[key].find((x) => x.id === target)
  const used = db.expenses.some((e) => e[type] === target)
  if (type === 'category' && (used || db.categories.length === 1))
    return error(
      used
        ? 'Reassign the expenses in this category before deleting it.'
        : 'Keep at least one category.',
    )
  confirmAction(
    'Delete ' + type + '?',
    item.name + ' will be deleted.' + (used ? ' Its expenses will be kept under No trip.' : ''),
    'Delete',
    () => {
      const next = { ...db, [key]: db[key].filter((x) => x.id !== target) }
      if (used) next.expenses = db.expenses.map((e) => (e.trip === target ? { ...e, trip: '' } : e))
      commit(next, 'Deleted ' + type, true)
    },
  )
}
function validateName(value, list = [], existing) {
  const name = value.trim()
  if (!name) throw Error('Enter a name.')
  if (list.some((x) => x.id !== existing?.id && x.name.toLowerCase() === name.toLowerCase()))
    throw Error('That name is already in use.')
  return name
}
function upsert(list, item) {
  return list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [item, ...list]
}
function rateFields() {
  return `<div id="conversion"><div class="rate-label"><span id="pair" aria-live="polite"></span>${button('swap', 'Swap', 'arrow-right-left', 'link', '', 'Swap exchange rate direction')}${button('fetch', 'Get latest', 'refresh-cw', 'link')}</div>
    <input name="rate" aria-label="Exchange rate" aria-describedby="pair" placeholder="Enter exchange rate" ${numAttrs}>
    <div class="hint" id="rate-info"></div></div>`
}
function rateHandler(form, source, initial, mode) {
  const f = form.elements,
    rate = f.rate,
    info = $('#rate-info')
  const swap = form.querySelector('[data-act="swap"]')
  let pair, from, to
  const reversed = () => reversedPairs.has(from + to)

  // Always preview and submit the unrounded multiplier, even when showing its reciprocal.
  form.addEventListener('formdata', ({ formData }) => {
    if (!rate.disabled) formData.set('rate', pair.direct ?? '')
  })
  function display() {
    const [left, right] = reversed() ? [to, from] : [from, to]
    $('#pair').textContent = '1 ' + left + ' in ' + right
    const value = reversed() ? pair.inverse : pair.direct
    rate.value = value == null ? '' : rateFmt(value)
    preview()
  }
  swap.onclick = () => {
    swapDirection(from + to)
    display()
  }
  const update = () => {
    request++
    const src = source()
    from = mode === 'base' ? db.base : src
    to = mode === 'base' ? src : db.base
    const same = from === to
    $('#conversion').hidden = same
    rate.disabled = same
    pair = ratePair(same ? 1 : initial(src))
    display()
    info.textContent = rate.value
      ? mode === 'expense'
        ? 'Check this rate against your receipt.'
        : ''
      : 'Enter your own rate or get a reference rate from Frankfurter.'
  }
  function preview() {
    if (mode === 'expense')
      $('#preview').textContent =
        validNumber(pair.direct) && validNumber(f.amount.value)
          ? fmt(convert({ amount: +f.amount.value, rate: pair.direct }, db.base))
          : '—'
  }
  const fetcher = form.querySelector('[data-act="fetch"]')
  let request = 0
  fetcher.onclick = async () => {
    const src = source()
    const token = ++request
    fetcher.disabled = true
    info.textContent = 'Looking up latest rate…'
    try {
      const response = await fetch(
        'https://api.frankfurter.dev/v2/rates?base=' + from + '&quotes=' + to,
        { signal: AbortSignal.timeout(9000) },
      )
      if (!response.ok) throw Error()
      const [result] = await response.json()
      if (result.base !== from || result.quote !== to || !validNumber(result.rate)) throw Error()
      if (!form.isConnected || src !== source() || token !== request) return
      pair = ratePair(result.rate)
      info.textContent = 'Frankfurter · ' + result.date
      display()
    } catch {
      if (src === source() && token === request)
        info.textContent = 'Rate unavailable. Enter the rate manually.'
    } finally {
      fetcher.disabled = false
    }
  }
  rate.oninput = () => {
    request++
    pair = ratePair(rate.value, reversed())
    info.textContent = ''
    preview()
  }
  if (f.amount) f.amount.oninput = preview
  update()
  return update
}
function editExpense(existing) {
  const e = existing || {}
  const trip = e.trip ?? (findTrip(filters.trip)?.id || '')
  const currency = e.currency || findTrip(trip)?.currency || db.base
  const form = show(
    existing ? 'Edit expense' : 'Add expense',
    `
    ${db.sample ? `<p class="note">${existing ? 'You are editing a sample expense.' : 'Saving your first expense clears sample data. A selected trip will be kept without its sample budget.'}</p>` : ''}
    ${input('name', 'Description', e.name, 'placeholder="e.g. Dinner at the night market" required maxlength="150"')}
    <div class="pair">${field('category', 'Category', catOptions(e.category || filters.category || 'c2') + option('new', '＋ New category'))}
    ${field('trip', 'Trip', option('', 'No trip', trip) + tripOptions(trip) + option('new', '＋ New trip'))}</div>
    <div id="new-fields">
      <div hidden>${input('newCat', 'New category', '', 'maxlength="45"')}</div>
      <div hidden>${input('newTrip', 'New trip', '', 'maxlength="60"')}</div>
    </div>
    ${input('date', 'Date', e.date || today(), 'type="date" required max="9999-12-31"')}
    <div class="pair">${input('amount', 'Amount', e.amount, numAttrs + ' placeholder="0.00"')}${field('currency', 'Currency', currencyOptions(currency))}</div>
    ${rateFields()}
    <div class="preview">Total in ${db.base}<strong id="preview"></strong></div>`,
    existing ? 'Save changes' : 'Save expense',
    (v) => {
      const amount = Number(v.amount),
        rate = v.currency === db.base ? 1 : Number(v.rate)
      if (!validNumber(rate) || !validNumber(amount))
        throw Error('Enter a positive amount and exchange rate.')
      const next = existing ? structuredClone(db) : personal(db, v.trip)
      let category = v.category,
        trip = v.trip
      if (category === 'new') {
        category = id()
        next.categories = [
          ...next.categories,
          {
            id: category,
            name: validateName(v.newCat, next.categories),
            color: colors[next.categories.length % colors.length],
            icon: 'tag',
          },
        ]
      }
      if (trip === 'new') {
        trip = id()
        next.trips.push({
          id: trip,
          name: validateName(v.newTrip, next.trips),
          flag: '',
          currency: v.currency,
          budget: 0,
        })
      }
      const entry = {
        ...e,
        id: e.id || id(),
        name: validateName(v.name),
        date: v.date,
        amount,
        category,
        trip,
        currency: v.currency,
        rate,
      }
      next.expenses = upsert(next.expenses, entry)
      if (!existing && v.currency !== db.base && !next.rates[v.currency])
        next.rates = { ...next.rates, [v.currency]: rate }
      commit(next, 'Expense saved', !filter({ ...next, expenses: [entry] }, filters).length)
    },
    removeButton('expense', existing),
  )
  const f = form.elements
  const update = rateHandler(
    form,
    () => f.currency.value,
    (code) => (code === e.currency ? e.rate : db.rates[code]),
    'expense',
  )
  f.currency.onchange = update
  f.trip.onchange = () => {
    f.newTrip.parentElement.parentElement.hidden = f.trip.value !== 'new'
    const currency = findTrip(f.trip.value)?.currency
    if (currency && currency !== f.currency.value) {
      f.currency.value = currency
      update()
    }
  }
  f.category.onchange = () => (f.newCat.parentElement.parentElement.hidden = f.category.value !== 'new')
}
function editTrip(t) {
  const regions = new Intl.DisplayNames('en', { type: 'region' })
  const countries =
    'AD AE AF AG AI AL AM AO AR AT AU AW AZ BA BB BD BE BF BG BH BI BJ BM BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CW CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FK FM FO FR GA GB GD GE GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MQ MR MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW'
      .split(' ')
      .sort((a, b) => regions.of(a).localeCompare(regions.of(b)))
  const form = show(
    t ? 'Edit trip' : 'Add trip',
    `
    ${db.sample ? '<p class="note">Saving a trip removes the sample trips and expenses.</p>' : ''}
    ${input('name', 'Trip name', t?.name, 'required maxlength="60" placeholder="Summer in Italy"')}
    ${field('flag', 'Destination', option('', 'Multiple or unspecified') + countries.map((code) => option(code, flag(code) + ' ' + regions.of(code), t?.flag)).join(''))}
    ${field('currency', 'Default currency', currencyOptions(t?.currency || db.base))}
    ${input('budget', 'Budget in ' + db.base + ' (optional)', t?.budget || '', numAttrs.replace('required', '') + ' placeholder="0.00"')}`,
    'Save trip',
    (v) => {
      const trip = {
        id: t?.id || id(),
        name: validateName(v.name, t ? db.trips : personal(db).trips, t),
        flag: v.flag,
        currency: v.currency,
        budget: +v.budget,
      }
      const next = t && !t.sample ? db : personal(db)
      if (!t && page === 'overview') filters = { trip: trip.id }
      commit({ ...next, trips: upsert(next.trips, trip) }, 'Trip saved')
    },
    removeButton('trip', t),
  )
  form.elements.flag.onchange = () => {
    const code = form.elements.flag.value
    const currency = currencies.find((c) => country(c) === code)
    if ('AT BE HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES'.split(' ').includes(code))
      form.elements.currency.value = 'EUR'
    else if (code && currency) form.elements.currency.value = currency
  }
}
function editCategory(c) {
  const choices = [
    'utensils',
    'train-front',
    'bed-double',
    'shopping-bag',
    'ticket',
    'circle-ellipsis',
    'plane',
    'car',
    'coffee',
    'backpack',
    'camera',
    'gift',
    'heart-pulse',
    'house',
    'smartphone',
    'music',
    'tag',
    'fuel',
  ]
  const radio = (name, value, checked, content) =>
    `<label title="${value}"><input type="radio" name="${name}" value="${value}" ${checked ? 'checked' : ''}><span>${content}</span></label>`
  show(
    c ? 'Edit category' : 'Add category',
    `
    ${input('name', 'Category name', c?.name, 'required maxlength="45"')}
    <fieldset><legend>Icon</legend>${choices.map((ic) => radio('icon', ic, ic === (c?.icon || 'tag'), icon(ic, 20))).join('')}</fieldset>
    <fieldset><legend>Color</legend>${colors.map((color) => radio('color', color, color === (c?.color || colors[db.categories.length % colors.length]), dot({ color }))).join('')}</fieldset>`,
    'Save category',
    (v) => {
      const item = { ...v, name: validateName(v.name, db.categories, c), id: c?.id || id() }
      commit({ ...db, categories: upsert(db.categories, item) }, 'Category saved')
    },
    removeButton('category', c),
  )
}
function editRate(code, base = false) {
  const initial = base ? db.base : code || (db.base === 'USD' ? 'EUR' : 'USD')
  const form = show(
    base ? 'Home currency' : code ? 'Edit rate' : 'Add rate',
    `
    ${field('currency', base ? 'Show totals in' : 'Foreign currency', currencyOptions(initial), code ? 'disabled' : '')}
    ${rateFields()}
    <p>${base ? 'Changing currency converts all budgets and saved rates with the multiplier above. Expenses originally paid in the new currency use their original amount.' : 'This rate will be suggested for new expenses. Existing expenses keep their recorded rates.'}</p>`,
    base ? 'Save currency' : 'Save rate',
    (v) => {
      const currency = form.elements.currency.value
      if (currency === db.base) {
        if (base) return modal.close()
        throw Error('Choose a currency different from ' + db.base + '.')
      }
      if (!validNumber(v.rate)) throw Error('Enter a positive exchange rate.')
      const next = base
        ? changeBase(db, currency, +v.rate)
        : { ...db, rates: { ...db.rates, [currency]: +v.rate } }
      commit(next, base ? 'Home currency changed' : 'Exchange rate saved')
    },
    removeButton('rate', code ? { id: code } : null),
  )
  const f = form.elements
  f.currency.onchange = rateHandler(
    form,
    () => f.currency.value,
    (c) => (base ? (db.rates[c] ? 1 / db.rates[c] : null) : db.rates[c]),
    base ? 'base' : 'rate',
  )
}
function dateRange() {
  show(
    'Date range',
    `<div class="pair">${input('from', 'From', filters.from, 'type="date"')}${input('to', 'To', filters.to, 'type="date"')}</div>`,
    'Apply',
    ({ from, to }) => {
      if (from && to && from > to) throw Error('The end date must be on or after the start date.')
      Object.assign(filters, { from, to })
      current = 1
      modal.close()
      render()
    },
    button('clearDates', 'All dates', '', 'link'),
  )
}
function download(list) {
  if (!list.length) return notify('No expenses to export')
  const a = document.createElement('a')
  a.download = 'roam-expenses-' + today() + '.csv'
  a.href = URL.createObjectURL(new Blob([toCSV(db, list)], { type: 'text/csv;charset=utf-8' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
function dataDialog() {
  show(
    'Import or export CSV',
    `<p>Save your spreadsheet as CSV (UTF-8) with a header row. Include Description, Date (YYYY-MM-DD) and Amount. Optional columns are Category, Trip, Currency and Rate. Foreign amounts need a rate in ${db.base} per unit.</p>
    ${button('template', 'Download CSV template', 'download', 'link')}
    <label>CSV file<input name="file" type="file" accept=".csv,text/csv" required></label>
    <p>Imports append rows, including duplicates. Export includes all expense rows and their rates. CSV files omit trip budgets and category styling.</p>`,
    'Review import',
    async () => {
      const file = modal.querySelector('input').files[0]
      const next = importCSV(db, await file.text())
      const added = next.expenses.length - personal(db).expenses.length
      confirmAction(
        'Import ' + count(added, 'expense') + '?',
        fmt(total(next.expenses.slice(-added))) +
          ' will be added.' +
          (db.sample ? ' This clears the sample data.' : ''),
        'Import',
        () => commit(next, 'Expenses imported', true),
      )
    },
    button('exportAll', 'Export all', 'download', 'link'),
  )
}
function backup() {
  const a = document.createElement('a')
  a.download = 'roam-' + today() + '.json'
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ roam: 1, db })], { type: 'application/json' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
function reviewTransfer(incoming) {
  const next = checked(incoming)
  if (version > 0 && !db.sample) {
    show(
      'Planner already in use',
      `<p>Your synced planner already contains saved data. To add expenses from another device, export those expenses as CSV there and import the file here.</p>${button('data', 'Import CSV', 'upload')}`,
    )
    return
  }
  const expenseCount = next.expenses.filter((e) => !e.sample).length
  confirmAction(
    'Import this planner?',
    `Copy ${count(expenseCount, 'personal expense')}, trips, categories, budgets and rates to your private planner? This replaces the current sample planner. Your local copy stays on the original device.`,
    'Import planner',
    () => commit(next, 'Planner imported', true, true),
  )
}
function syncDialog() {
  if (cloud) {
    show(
      'Device sync',
      `<p>Open this private planner with the same ChatGPT account on each device. Changes are saved online and checked when you return to the app and every 15 seconds while it is open.</p>
      ${button('check', 'Check for updates', 'refresh-cw')}
      ${button('copyLink', 'Copy private link', 'cloud')}
      ${button('backup', 'Download planner backup', 'download')}
      ${version === 0 || db.sample ? button('restore', 'Import from GitHub Pages', 'upload') : ''}`,
    )
    return
  }
  show(
    'Sync across devices',
    `<p>Use the private planner on each device. Sign in with the owner’s ChatGPT account. This browser’s local planner will stay separate.</p>
    ${
      saved
        ? `<p class="note">Transfer a copy of your planner, including trips, budgets and exchange rates. Review the import in the new tab.</p>
    ${button('transfer', 'Transfer this planner', 'cloud', 'primary')}`
        : ''
    }
    ${button('openCloud', 'Open synced planner', 'cloud', saved ? '' : 'primary')}
    ${button('backup', 'Download planner backup', 'download')}`,
  )
}
let recipient
function transfer() {
  recipient = window.open(cloudUrl + '/?transfer=1', '_blank')
  show(
    'Transfer this planner',
    `<p>Sign in and confirm the import in the private tab. If the import prompt doesn’t appear, download a backup here and choose <strong>Synced → Import from GitHub Pages</strong> in the private planner.</p>
    ${button('backup', 'Download planner backup', 'download')}
    ${button('openCloud', 'Open synced planner', 'cloud')}`,
  )
}
window.addEventListener('message', (e) => {
  if (
    !cloud &&
    recipient &&
    e.source === recipient &&
    e.origin === cloudUrl &&
    e.data === 'roam-ready' &&
    modal.open
  ) {
    recipient.postMessage({ roam: 1, db }, cloudUrl)
    recipient = null
  }
  if (
    cloud &&
    e.source &&
    e.source === window.opener &&
    e.origin === localOrigin &&
    e.data?.roam === 1 &&
    version >= 0 &&
    !modal.open
  ) {
    try {
      reviewTransfer(e.data.db)
    } catch (err) {
      error(err.message)
    }
  }
})
function restore() {
  show(
    'Import from GitHub Pages',
    `<p>On the device with your original records, open Roam on GitHub Pages and choose <strong>Sync → Download planner backup</strong>. Select that JSON file here.</p>
    <label>Roam backup<input name="file" type="file" accept=".json,application/json" required></label>`,
    'Review import',
    async () => {
      const file = modal.querySelector('input').files[0]
      const value = JSON.parse(await file.text())
      if (value.roam !== 1) throw Error('Select a Roam JSON backup.')
      reviewTransfer(value.db)
    },
  )
}
function settings() {
  show(
    'Settings and data',
    `<p>${cloud ? 'Changes sync through your private planner. Stay online while saving.' : 'This copy is saved in your browser. Use the private planner to sync across devices.'}</p>
    ${button('sync', 'Sync across devices', 'cloud')}
    ${button('base', 'Home currency · ' + db.base, 'globe')}${button('data', 'Import or export CSV', 'file-spreadsheet')}
    ${db.sample ? button('clear', 'Dismiss sample data', 'x') : ''}`,
  )
}
document.addEventListener('click', (event) => {
  const b = event.target.closest('[data-act]')
  if (!b) return
  event.preventDefault()
  const { act, val } = b.dataset
  const entry = db.expenses.find((x) => x.id === val)
  if (pages[act]) return navigate(act)
  switch (act) {
    case 'sync':
      syncDialog()
      break
    case 'check':
      modal.close()
      pull()
      break
    case 'retry':
      location.reload()
      break
    case 'backup':
      backup()
      break
    case 'openCloud':
      window.open(cloudUrl, '_blank', 'noopener,noreferrer')
      break
    case 'transfer':
      transfer()
      break
    case 'restore':
      restore()
      break
    case 'copyLink':
      navigator.clipboard
        .writeText(cloudUrl)
        .then(() => {
          modal.close()
          notify('Link copied')
        })
        .catch(() => error(cloudUrl))
      break
    case 'settings':
      settings()
      break
    case 'data':
      dataDialog()
      break
    case 'export':
      download(sortedRows())
      break
    case 'exportAll':
      download(db.expenses)
      break
    case 'template':
      download([
        {
          date: today(),
          name: 'Example',
          category: db.categories[0].id,
          trip: '',
          currency: db.base,
          amount: 10,
          rate: 1,
        },
      ])
      break
    case 'close':
      modal.close()
      break
    case 'base':
      editRate('', true)
      break
    case 'clear':
      confirmAction(
        'Dismiss sample data?',
        'Remove sample trips and expenses from this planner. Your categories and currency settings will stay.',
        'Start fresh',
        () => commit(personal(db), 'Sample data removed', true),
      )
      break
    case 'add':
      editExpense()
      break
    case 'edit':
      editExpense(entry)
      break
    case 'options':
      show(
        entry.name,
        button('edit', 'Edit expense', 'pencil', '', val) +
          button('remove', 'Delete expense', 'trash-2', 'danger', 'expense:' + val),
      )
      break
    case 'remove':
      removeItem(val)
      break
    case 'trip':
      editTrip(findTrip(val))
      break
    case 'category':
      editCategory(findCat(val))
      break
    case 'swapCard':
      swapDirection(val + db.base)
      b.previousElementSibling.textContent = rateQuote(val, db.rates[val])
      break
    case 'rate':
      editRate(val)
      break
    case 'viewTrip':
      navigate('overview', val)
      break
    case 'viewCat':
      filters = { category: val }
      page = 'overview'
      current = 1
      render()
      window.scrollTo(0, 0)
      break
    case 'filterCat':
      filters.category = filters.category === val ? '' : val
      current = 1
      render()
      break
    case 'date':
      dateRange()
      break
    case 'clearDates':
      modal.close()
      filters.from = filters.to = ''
      current = 1
      render()
      break
    case 'reset':
      navigate('overview')
      break
    case 'sort':
      order = sort === val ? -order : val === 'date' ? -1 : 1
      sort = val
      current = 1
      refresh()
      break
    case 'next':
    case 'prev':
      current += act === 'next' ? 1 : -1
      refresh()
      break
  }
})
main.addEventListener('input', (e) => {
  if (e.target.id === 'query') {
    filters.q = e.target.value
    current = 1
    refresh()
  }
})
main.addEventListener('change', (e) => {
  if (!['trip', 'category'].includes(e.target.id)) return
  if (e.target.value === 'new') {
    render()
    return editTrip()
  }
  filters[e.target.id] = e.target.value
  current = 1
  render()
})
if (cloud) {
  modal.addEventListener('cancel', (e) => {
    if (saving) e.preventDefault()
  })
  modal.addEventListener('close', pull)
  document.addEventListener('visibilitychange', pull)
  window.addEventListener('online', pull)
  window.addEventListener('focus', pull)
  setInterval(pull, 15000)
  await pull()
  if (window.opener && new URL(location.href).searchParams.has('transfer') && version >= 0) {
    window.opener.postMessage('roam-ready', localOrigin)
    history.replaceState(null, '', '/')
  }
} else {
  window.addEventListener('storage', (event) => {
    if ((event.key === key || event.key === null) && !modal.open) location.reload()
  })
  render()
}
