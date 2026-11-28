// Shared catalog helpers for product sizing, factory labels, and the
// re-stock chat message. These are pure functions — no Supabase calls.

export const SIZE_ORDER = ['xxxs', 'xxs', 'xs', 's', 'm', 'l', 'xl', 'xxl', 'fs']

export function sizeRank(size) {
  if (size == null) return Infinity
  const s = String(size).toLowerCase().trim()
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s) * 0.001
  const idx = SIZE_ORDER.indexOf(s)
  return idx === -1 ? Infinity : idx + 1000
}

export function sortSizes(products) {
  return [...products].sort((a, b) => {
    const ra = sizeRank(a.size), rb = sizeRank(b.size)
    if (ra !== rb) return ra - rb
    return String(a.size).localeCompare(String(b.size))
  })
}

// Factory shorthand keyed by category code, with a few sensible defaults for
// the rest of the catalog. Missing codes fall back to the DB category name.
export const FACTORY_LABELS = {
  sc: 'SDO WHT',
  scc: 'SDO COLOR',
  tsw: 'TS WHT',
  tscc: 'TS COLOR ROUND NECK',
  tsb: 'TS BLACK ROUND NECK',
  tsvb: 'TS BLACK VNECK',
  tsv: 'TS WHT VNECK',
  tsvc: 'TS COLOR VNECK',
  sabw: 'SABRINA WHT',
  sabc: 'SABRINA COLOR',
  lsw: 'LADY SDO WHT',
  lsc: 'LADY SDO COLOR',
  msw: 'SLVLESS WHT ROUND NECK',
  msc: 'SLVLESS COLOR ROUND NECK',
  msv: 'SLVLESS WHT VNECK',
  msvc: 'SLVLESS COLOR VNECK',
}

export function factoryLabel(category) {
  if (!category) return ''
  return FACTORY_LABELS[category.code]
    ?? FACTORY_LABELS[String(category.id)]
    ?? category.name
    ?? ''
}

export function formatPeso(n) {
  if (n == null || isNaN(n)) return '₱0.00'
  return '₱' + Number(n).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

const FRACTIONS = { 0.25: '1/4', 0.5: '1/2', 0.75: '3/4' }

// Dozen quantities are often halves: 0.5 -> "1/2dz", 1.5 -> "1 1/2dz".
export function formatQtyLabel(qty) {
  const num = Number(qty)
  if (!Number.isFinite(num)) return '0dz'
  const whole = Math.floor(num)
  const frac = Math.round((num - whole) * 100) / 100
  const fracText = FRACTIONS[frac] ?? (frac > 0 ? String(frac).replace(/^0/, '') : '')
  if (!whole && !fracText) return '0dz'
  return `${whole ? String(whole) + (fracText ? ' ' : '') : ''}${fracText}dz`
}

function pad(n) { return String(n).padStart(2, '0') }

export function localDateKey(date) {
  const d = date instanceof Date ? date : new Date(date)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function tomorrowDate() {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return d
}

export function formatLongDate(dateKey) {
  if (!dateKey) return ''
  const [y, m, d] = String(dateKey).split('-').map(Number)
  if (!y || !m || !d) return ''
  return new Intl.DateTimeFormat('en-PH', {
    month: 'long', day: 'numeric', year: 'numeric',
  }).format(new Date(y, m - 1, d))
}

export function isTomorrow(dateKey) {
  return !!dateKey && dateKey === localDateKey(tomorrowDate())
}

function isNumericSize(size) {
  return /^\d+(\.\d+)?$/.test(String(size ?? '').trim())
}

// "XS,L-9dz each S-12dz M-20dz" — sizes sharing a quantity are grouped.
function formatSizeLine(items, label) {
  const byQty = new Map()
  for (const item of sortSizes(items)) {
    const qty = Number(item.quantity_dozen) || 0
    const key = String(qty)
    if (!byQty.has(key)) byQty.set(key, { qty, sizes: [] })
    byQty.get(key).sizes.push(String(item.size))
  }
  const parts = [...byQty.values()].map(({ qty, sizes }) =>
    `${sizes.join(',')}-${formatQtyLabel(qty)}${sizes.length > 1 ? ' each' : ''}`
  )
  return parts.length ? `${label ? label + ' ' : ''}${parts.join(' ')}` : ''
}

export function formatFactoryMessage({ name, location, date, items, labelFor }) {
  const who = name?.trim() ? ` ni ${name.trim()}` : ''
  const place = location?.trim() ? ` sa ${location.trim()}` : ''
  const when = isTomorrow(date) ? `for tomorrow, ${formatLongDate(date)}` : `for ${formatLongDate(date)}`
  const header = `Ito po order${who}${place} ${when}.`

  const groups = new Map()
  for (const item of items ?? []) {
    const key = item.category_id ?? item.category_name ?? 'unknown'
    if (!groups.has(key)) groups.set(key, { label: labelFor?.(item) ?? item.category_name ?? '', items: [] })
    groups.get(key).items.push(item)
  }

  const blocks = [...groups.values()].map(group => {
    const letterItems = group.items.filter(i => !isNumericSize(i.size))
    const numericItems = group.items.filter(i => isNumericSize(i.size))
    const letterLine = formatSizeLine(letterItems, group.label)
    const numericLine = formatSizeLine(numericItems, letterLine ? '' : group.label)
    return [letterLine, numericLine].filter(Boolean).join('\n')
  }).filter(Boolean)

  return [header, ...blocks, 'Thank you po.'].join('\n\n')
}
