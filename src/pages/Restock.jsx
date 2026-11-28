import { useEffect, useState } from 'react'
import {
  Search, X, Plus, Minus, Check, Trash2, Copy, ShoppingBag, ClipboardList,
  MessageSquare, CalendarDays, AlertCircle,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import {
  sortSizes, factoryLabel, formatPeso, formatQtyLabel,
  localDateKey, tomorrowDate, formatFactoryMessage,
} from '../lib/productCatalog'

const QTY_PRESETS = [0.5, 1, 2, 3]
const CUSTOMER_NAME = 'Aling Bella'
const LOCATION = 'Baliwag'
const TABS = [
  { id: 'products', label: 'Products', icon: ShoppingBag },
  { id: 'order', label: 'Order', icon: ClipboardList },
  { id: 'message', label: 'Message', icon: MessageSquare },
]

const CARD_SHADOW = '0 1px 4px rgba(15,23,42,0.07)'

export default function Restock() {
  const [categories, setCategories] = useState([])
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const [date, setDate] = useState(() => localDateKey(tomorrowDate()))
  const [activeTab, setActiveTab] = useState('products')

  const [selected, setSelected] = useState([])
  const [labels, setLabels] = useState({})
  const [search, setSearch] = useState('')
  const [openCat, setOpenCat] = useState(null)
  const [selSize, setSelSize] = useState({})
  const [selQty, setSelQty] = useState({})

  // Keep manual edits until the generated message changes, then regenerate.
  const [editedMessage, setEditedMessage] = useState({ source: '', text: '' })
  const [copied, setCopied] = useState(false)

  // Read-only: only the catalog and its base prices come from Supabase.
  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setLoadError(null)
      const [{ data: cats, error: catErr }, { data: prods, error: prodErr }] = await Promise.all([
        supabase.from('categories').select('id, name, code').order('name'),
        supabase.from('products').select('id, category_id, size, base_price, item_code').order('size'),
      ])
      if (!active) return
      if (catErr || prodErr) setLoadError((catErr ?? prodErr).message)
      else {
        setCategories(cats ?? [])
        setProducts(prods ?? [])
      }
      setLoading(false)
    }
    load()
    return () => { active = false }
  }, [])

  const categoryById = new Map(categories.map(c => [c.id, c]))

  function labelForItem(item) {
    const cat = categoryById.get(item.category_id)
    return labels[item.category_id] ?? (cat ? factoryLabel(cat) : item.category_name ?? 'Unknown')
  }

  const total = selected.reduce((s, i) => s + (i.subtotal ?? 0), 0)
  const itemCount = selected.length

  const groups = []
  for (const item of selected) {
    let group = groups.find(g => g.id === item.category_id)
    if (!group) {
      group = { id: item.category_id, label: labelForItem(item), items: [] }
      groups.push(group)
    }
    group.items.push(item)
  }

  const generated = formatFactoryMessage({
    name: CUSTOMER_NAME,
    location: LOCATION,
    date,
    items: selected,
    labelFor: labelForItem,
  })
  const messageText = editedMessage.source === generated ? editedMessage.text : generated

  async function handleCopy() {
    if (!messageText) return
    try {
      await navigator.clipboard.writeText(messageText)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = messageText
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      try { document.execCommand('copy') } catch { /* clipboard unavailable */ }
      document.body.removeChild(ta)
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  const q = search.toLowerCase().trim()
  const filteredCats = categories
    .map(cat => ({ ...cat, sizes: sortSizes(products.filter(p => p.category_id === cat.id)) }))
    .filter(cat => cat.sizes.length > 0)
    .filter(cat => q === ''
      || cat.name.toLowerCase().includes(q)
      || (cat.code ?? '').toLowerCase().includes(q)
      || cat.sizes.some(p => (p.item_code ?? '').toLowerCase().includes(q)
        || String(p.size).toLowerCase().includes(q)))

  function handleCatTap(catId) {
    if (openCat === catId) { setOpenCat(null); return }
    setOpenCat(catId)
    const sorted = sortSizes(products.filter(p => p.category_id === catId))
    if (sorted.length > 0 && !selSize[catId]) setSelSize(s => ({ ...s, [catId]: sorted[0].id }))
    if (!selQty[catId]) setSelQty(s => ({ ...s, [catId]: 1 }))
  }

  function handleAdd(cat) {
    const sizes = sortSizes(products.filter(p => p.category_id === cat.id))
    const product = sizes.find(p => p.id === (selSize[cat.id] ?? sizes[0]?.id))
    if (!product) return
    const base = Number(product.base_price)
    if (!Number.isFinite(base)) return
    const qty = selQty[cat.id] ?? 1
    const key = String(product.id)
    const next = {
      key,
      product_id: product.id,
      category_id: cat.id,
      category_name: cat.name,
      size: product.size,
      base_price: base,
      quantity_dozen: qty,
      subtotal: base * qty,
    }
    setSelected(prev => {
      const idx = prev.findIndex(i => i.key === key)
      if (idx === -1) return [...prev, next]
      const copy = [...prev]
      copy[idx] = { ...copy[idx], ...next }
      return copy
    })
    if (!labels[cat.id]) setLabels(l => ({ ...l, [cat.id]: factoryLabel(cat) }))
    setOpenCat(null)
  }

  function removeItem(key) {
    setSelected(prev => prev.filter(i => i.key !== key))
  }

  const sheetCat = openCat
    ? (filteredCats.find(c => c.id === openCat) ?? categories.find(c => c.id === openCat))
    : null
  const sheetSizes = sheetCat ? sortSizes(products.filter(p => p.category_id === sheetCat.id)) : []
  const activeProduct = sheetCat
    ? sheetSizes.find(p => p.id === (selSize[sheetCat.id] ?? sheetSizes[0]?.id))
    : null
  const activeQty = sheetCat ? (selQty[sheetCat.id] ?? 1) : 1
  const activeBase = activeProduct?.base_price != null ? Number(activeProduct.base_price) : null
  const activeExists = activeProduct && selected.some(i => i.key === String(activeProduct.id))

  function tabClass(id) {
    return activeTab === id
      ? 'flex-1 flex items-center justify-center gap-1.5 rounded-xl font-bold transition-all'
      : 'flex-1 flex items-center justify-center gap-1.5 rounded-xl font-bold transition-all text-slate-400'
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col w-full max-w-[1400px] mx-auto px-4 md:px-6 pt-3 pb-3"
      style={{ fontFamily: "'DM Sans', sans-serif", gap: 12 }}>

      {/* Compact header */}
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="font-black text-slate-800 leading-none" style={{ fontSize: '20px', letterSpacing: '-0.03em' }}>Re-stock</h1>
          <p className="text-slate-400 mt-1" style={{ fontSize: '11px' }}>Factory cost &amp; ready chat message — nothing is saved</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="rounded-lg px-2.5 py-1 font-bold" style={{ fontSize: '11px', background: '#eff6ff', color: '#1d4ed8' }}>{CUSTOMER_NAME}</span>
          <span className="rounded-lg px-2.5 py-1 font-bold" style={{ fontSize: '11px', background: '#f1f5f9', color: '#64748b' }}>{LOCATION}</span>
          <label className="flex items-center gap-2 rounded-xl bg-white px-2.5" style={{ boxShadow: CARD_SHADOW, minHeight: 38 }}>
            <CalendarDays size={13} color="#2563eb" strokeWidth={2.5} className="shrink-0" />
            <input type="date" value={date} onChange={e => setDate(e.target.value)}
              aria-label="Delivery date"
              className="bg-transparent outline-none text-slate-700 font-bold" style={{ fontSize: '12px' }} />
          </label>
        </div>
      </div>

      {loadError && (
        <div className="shrink-0 rounded-2xl p-2.5 flex items-center gap-2" style={{ background: '#fef2f2', border: '1px solid #fecaca' }}>
          <AlertCircle size={14} color="#ef4444" />
          <span style={{ fontSize: '12px', color: '#b91c1c' }}>Failed to load products: {loadError}</span>
        </div>
      )}

      {/* Mobile tab switcher — desktop shows all three panels side by side */}
      <div className="shrink-0 flex gap-1 rounded-2xl p-1 lg:hidden" style={{ background: '#e2e8f0' }}>
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setActiveTab(id)}
            className={tabClass(id)}
            style={{
              minHeight: 38,
              background: activeTab === id ? 'white' : 'transparent',
              color: activeTab === id ? '#1d4ed8' : undefined,
              boxShadow: activeTab === id ? CARD_SHADOW : 'none',
              fontSize: '12px',
            }}>
            <Icon size={14} strokeWidth={2.4} />
            {label}
            {id === 'order' && itemCount > 0 && (
              <span className="rounded-full px-1.5 font-black" style={{ fontSize: '10px', background: activeTab === id ? '#2563eb' : '#cbd5e1', color: activeTab === id ? 'white' : '#475569' }}>{itemCount}</span>
            )}
          </button>
        ))}
      </div>

      {/* Panels — each scrolls on its own */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3">

        {/* Catalog */}
        <section className={`${activeTab === 'products' ? 'flex' : 'hidden'} lg:flex flex-1 lg:flex-[1.2] min-h-0 flex-col rounded-2xl overflow-hidden`}
          style={{ background: 'white', boxShadow: CARD_SHADOW }}>
          <div className="shrink-0 px-3.5 pt-3 pb-2" style={{ borderBottom: '1px solid #f1f5f9' }}>
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-black text-slate-800" style={{ fontSize: '14px', letterSpacing: '-0.02em' }}>Add products</h2>
              <span style={{ fontSize: '11px', color: '#94a3b8' }}>base price / dz</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl px-3 bg-slate-50" style={{ minHeight: 42 }}>
              <Search size={15} color="#94a3b8" strokeWidth={2} className="shrink-0" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search product, code, or size…"
                className="flex-1 min-w-0 bg-transparent outline-none text-slate-700 placeholder-slate-400" style={{ fontSize: '14px' }} />
              {search && (
                <button onClick={() => setSearch('')} aria-label="Clear search" className="shrink-0 active:scale-95" style={{ padding: 6 }}>
                  <X size={14} color="#94a3b8" />
                </button>
              )}
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-2.5 flex flex-col gap-2"
            style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}>
            {loading ? (
              [...Array(5)].map((_, i) => (
                <div key={i} className="rounded-2xl p-3.5 bg-slate-50 animate-pulse">
                  <div className="h-3 bg-slate-100 rounded-full w-1/3 mb-3" />
                  <div className="flex gap-2">{[...Array(4)].map((_, j) => <div key={j} className="h-6 w-10 bg-slate-100 rounded-lg" />)}</div>
                </div>
              ))
            ) : filteredCats.length === 0 ? (
              <div className="text-center py-10 text-slate-400"><p style={{ fontSize: '13px' }}>No products found</p></div>
            ) : filteredCats.map(cat => {
              const isOpen = openCat === cat.id
              const inCart = selected.filter(i => i.category_id === cat.id)
              const totalDz = inCart.reduce((s, i) => s + i.quantity_dozen, 0)
              return (
                <button key={cat.id} onClick={() => handleCatTap(cat.id)} className="w-full text-left rounded-2xl px-3.5 py-3 shrink-0 active:scale-[0.99] transition-transform"
                  style={{ background: inCart.length ? '#f0fdf4' : '#f8fafc', border: inCart.length ? '1.5px solid #bbf7d0' : '1.5px solid #f1f5f9' }}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <p className="font-bold text-slate-800 truncate" style={{ fontSize: '13px' }}>{cat.name}</p>
                      {totalDz > 0 && (
                        <span className="rounded-full font-black shrink-0 px-1.5 py-0.5" style={{ fontSize: '10px', background: '#059669', color: 'white' }}>{formatQtyLabel(totalDz)}</span>
                      )}
                    </div>
                    <div className="flex gap-1 items-center shrink-0 flex-wrap justify-end" style={{ maxWidth: '48%' }}>
                      {cat.sizes.slice(0, 4).map(p => {
                        const picked = inCart.some(i => i.key === String(p.id))
                        return (
                          <span key={p.id} className="rounded-lg font-bold whitespace-nowrap"
                            style={{ fontSize: '10px', padding: '3px 6px', background: picked ? '#dcfce7' : 'white', color: picked ? '#15803d' : '#94a3b8', border: '1px solid ' + (picked ? '#86efac' : '#e2e8f0') }}>
                            {p.size}
                          </span>
                        )
                      })}
                      {cat.sizes.length > 4 && <span style={{ fontSize: '10px', color: '#cbd5e1' }}>+{cat.sizes.length - 4}</span>}
                    </div>
                  </div>
                  {inCart.length > 0 && (
                    <p style={{ fontSize: '10px', color: '#15803d', fontWeight: 700, marginTop: 4 }}>
                      {inCart.length} size{inCart.length > 1 ? 's' : ''} · {formatPeso(inCart.reduce((s, i) => s + i.subtotal, 0))}
                    </p>
                  )}
                  {isOpen && <span className="sr-only">selected</span>}
                </button>
              )
            })}
          </div>
        </section>

        {/* Order summary */}
        <section className={`${activeTab === 'order' ? 'flex' : 'hidden'} lg:flex flex-1 min-h-0 flex-col rounded-2xl overflow-hidden`}
          style={{ background: 'white', boxShadow: CARD_SHADOW }}>
          <div className="shrink-0 px-4 pt-3 pb-2 flex items-center justify-between" style={{ borderBottom: '1px solid #f1f5f9' }}>
            <h2 className="font-black text-slate-800" style={{ fontSize: '14px', letterSpacing: '-0.02em' }}>Order summary</h2>
            {itemCount > 0 && (
              <button onClick={() => { setSelected([]); setLabels({}) }} style={{ fontSize: '11px', fontWeight: 700, color: '#94a3b8' }}>Clear all</button>
            )}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-2"
            style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}>
            {itemCount === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-400">
                <ShoppingBag size={30} color="#e2e8f0" strokeWidth={1.8} />
                <p className="mt-2" style={{ fontSize: '12px' }}>Add products to build the order</p>
              </div>
            ) : groups.map(group => (
              <div key={group.id} className="mb-3" style={{ borderBottom: '1px solid #f1f5f9' }}>
                <div className="flex items-center gap-2 pb-2">
                  <input value={group.label}
                    onChange={e => setLabels(l => ({ ...l, [group.id]: e.target.value }))}
                    aria-label="Chat message label"
                    className="flex-1 min-w-0 rounded-lg px-2 outline-none font-bold text-slate-700"
                    style={{ fontSize: '12px', minHeight: 32, background: '#f8fafc', border: '1px solid #e2e8f0' }} />
                  <span style={{ fontSize: '11px', color: '#94a3b8', whiteSpace: 'nowrap' }}>{group.items.length} sz</span>
                </div>
                {group.items.map(item => (
                  <div key={item.key} className="flex items-center justify-between gap-2 py-2">
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-slate-700 truncate" style={{ fontSize: '13px' }}>
                        Size {item.size} <span className="font-normal text-slate-400">· {formatQtyLabel(item.quantity_dozen)}</span>
                      </p>
                      <p style={{ fontSize: '11px', color: '#94a3b8', marginTop: 1 }}>
                        {formatPeso(item.base_price)}/dz × {formatQtyLabel(item.quantity_dozen)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-black text-slate-800" style={{ fontSize: '12px' }}>{formatPeso(item.subtotal)}</span>
                      <button onClick={() => removeItem(item.key)} aria-label={`Remove size ${item.size}`}
                        className="rounded-lg flex items-center justify-center active:scale-95" style={{ width: 28, height: 28, background: '#fef2f2' }}>
                        <Trash2 size={12} color="#ef4444" strokeWidth={2} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>

        {/* Chat message */}
        <section className={`${activeTab === 'message' ? 'flex' : 'hidden'} lg:flex flex-1 lg:flex-[1.1] min-h-0 flex-col rounded-2xl overflow-hidden`}
          style={{ background: 'white', boxShadow: CARD_SHADOW }}>
          <div className="shrink-0 px-4 pt-3 pb-2 flex items-center justify-between" style={{ borderBottom: '1px solid #f1f5f9' }}>
            <h2 className="font-black text-slate-800" style={{ fontSize: '14px', letterSpacing: '-0.02em' }}>Chat message</h2>
            <span style={{ fontSize: '10px', color: '#cbd5e1' }}>editable before copying</span>
          </div>
          <div className="flex-1 min-h-0 p-3">
            <textarea value={messageText}
              onChange={e => setEditedMessage({ source: generated, text: e.target.value })}
              spellCheck={false} aria-label="Factory order chat message"
              className="w-full h-full rounded-xl p-3 outline-none resize-none text-slate-700"
              style={{ border: '1.5px solid #e2e8f0', background: '#f8fafc', fontSize: '12.5px', lineHeight: 1.6,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' }} />
          </div>
        </section>
      </div>

      {/* Pinned total bar — always visible, above the bottom nav */}
      <div className="shrink-0 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3"
        style={{ background: 'linear-gradient(135deg,#14532d,#166534)', border: '1.5px solid #4ade80', boxShadow: '0 6px 20px rgba(20,83,45,0.28)' }}>
        <div className="min-w-0">
          <p style={{ fontSize: '9px', fontWeight: 800, letterSpacing: '0.1em', color: '#86efac' }}>
            FACTORY TOTAL · {itemCount} ITEM{itemCount === 1 ? '' : 'S'}
          </p>
          <p className="font-black tabular-nums leading-tight" style={{ fontSize: '22px', color: 'white', letterSpacing: '-0.03em' }}>
            {formatPeso(total)}
          </p>
        </div>
        <button onClick={handleCopy} disabled={itemCount === 0}
          className="rounded-xl flex items-center justify-center gap-2 font-black shrink-0 active:scale-95 transition-transform"
          style={{ minHeight: 42, minWidth: 108, padding: '0 14px',
            background: itemCount === 0 ? 'rgba(255,255,255,0.12)' : copied ? '#4ade80' : 'white',
            color: itemCount === 0 ? 'rgba(255,255,255,0.45)' : copied ? '#14532d' : '#14532d',
            fontSize: '13px' }}>
          {copied ? <><Check size={15} strokeWidth={2.5} /> Copied!</> : <><Copy size={14} strokeWidth={2.5} /> Copy</>}
        </button>
      </div>

      {/* Size picker sheet — same overlay contract as NewOrder (z-index 50) */}
      {sheetCat && sheetSizes.length > 0 && (
        <div className="fixed inset-0 md:left-[240px]"
          style={{ zIndex: 50, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', touchAction: 'none' }}
          role="dialog" aria-modal="true" aria-label={sheetCat.name}>
          <button aria-label="Close" onClick={() => setOpenCat(null)}
            style={{ position: 'absolute', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', cursor: 'default' }} />
          <div className="relative w-full"
            style={{ background: 'white', borderTop: '1.5px solid #e2e8f0', boxShadow: '0 -12px 40px rgba(15,23,42,0.22)', borderRadius: '20px 20px 0 0', maxWidth: 640, width: '100%' }}>
            <div className="mx-auto w-full"
              style={{
                padding: '12px 16px 0 16px',
                paddingBottom: 'max(20px, calc(env(safe-area-inset-bottom) + 16px))',
                maxHeight: 'min(85dvh, 620px)', overflowY: 'auto', overscrollBehavior: 'contain',
                WebkitOverflowScrolling: 'touch', touchAction: 'pan-y',
              }}>
              <div className="mx-auto mb-2 rounded-full" style={{ width: 40, height: 4, background: '#e2e8f0' }} />
              <div className="flex items-center justify-between gap-3 mb-3" style={{ position: 'sticky', top: 0, background: 'white', paddingTop: 4, paddingBottom: 4, zIndex: 1 }}>
                <p className="font-black text-slate-800 truncate" style={{ fontSize: 'clamp(15px, 4.2vw, 17px)', letterSpacing: '-0.02em' }}>{sheetCat.name}</p>
                <button onClick={() => setOpenCat(null)} aria-label="Close sheet"
                  className="rounded-full flex items-center justify-center shrink-0 active:scale-95" style={{ width: 32, height: 32, background: '#f1f5f9' }}>
                  <X size={15} color="#64748b" strokeWidth={2.5} />
                </button>
              </div>

              <div className="mb-3">
                <p style={{ fontSize: '10px', fontWeight: 700, color: '#94a3b8', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 8 }}>Size</p>
                <div className="flex gap-2 flex-wrap">
                  {sheetSizes.map(p => {
                    const isActive = activeProduct?.id === p.id
                    const inCart = selected.some(i => i.key === String(p.id))
                    return (
                      <button key={p.id} onClick={() => setSelSize(s => ({ ...s, [sheetCat.id]: p.id }))}
                        className="rounded-xl font-bold transition-all active:scale-95"
                        style={{ fontSize: '13px', padding: '8px 14px', minHeight: 40, minWidth: 48,
                          background: isActive ? 'linear-gradient(135deg,#059669,#047857)' : inCart ? '#ecfdf5' : '#f8fafc',
                          color: isActive ? 'white' : inCart ? '#047857' : '#475569',
                          border: inCart && !isActive ? '1.5px solid #a7f3d0' : '1.5px solid transparent',
                          boxShadow: isActive ? '0 2px 8px rgba(5,150,105,0.3)' : 'none' }}>
                        {p.size}{inCart && !isActive && <Check size={9} style={{ display: 'inline', marginLeft: 4, verticalAlign: 'middle' }} />}
                      </button>
                    )
                  })}
                </div>
                {activeProduct?.item_code && (
                  <p style={{ fontSize: '11px', color: '#94a3b8', marginTop: 8 }}>
                    Item code: <span style={{ fontWeight: 700, color: '#64748b' }}>{activeProduct.item_code}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                <div className="flex items-center gap-1 rounded-xl px-2 shrink-0" style={{ background: '#f8fafc', minHeight: 48, height: 48, border: '1.5px solid #e2e8f0' }}>
                  <button onClick={() => setSelQty(s => ({ ...s, [sheetCat.id]: Math.max(0.5, (s[sheetCat.id] ?? 1) - 0.5) }))}
                    aria-label="Decrease quantity" className="active:scale-95" style={{ color: '#475569', padding: '8px 6px', minWidth: 32, minHeight: 32 }}>
                    <Minus size={15} strokeWidth={2.5} />
                  </button>
                  <input type="number" min="0.5" step="0.5" value={activeQty}
                    onChange={e => { const v = parseFloat(e.target.value); if (!isNaN(v) && v >= 0.5) setSelQty(s => ({ ...s, [sheetCat.id]: v })) }}
                    aria-label="Quantity in dozens"
                    className="text-center bg-transparent outline-none text-slate-700 font-bold" style={{ width: 48, fontSize: '16px' }} />
                  <span style={{ fontSize: '12px', color: '#94a3b8', marginRight: 2 }}>dz</span>
                  <button onClick={() => setSelQty(s => ({ ...s, [sheetCat.id]: (s[sheetCat.id] ?? 1) + 0.5 }))}
                    aria-label="Increase quantity" className="active:scale-95" style={{ color: '#475569', padding: '8px 6px', minWidth: 32, minHeight: 32 }}>
                    <Plus size={15} strokeWidth={2.5} />
                  </button>
                </div>
                <div className="flex-1 rounded-xl px-3 flex items-center justify-end min-w-[90px]" style={{ background: '#f8fafc', minHeight: 48, height: 48 }}>
                  <span style={{ fontSize: 'clamp(15px, 4.5vw, 17px)', fontWeight: 900, color: '#1e293b', letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>
                    {activeBase != null && Number.isFinite(activeBase)
                      ? formatPeso(activeBase * activeQty)
                      : <span style={{ fontSize: '11px', color: '#e11d48', fontWeight: 600 }}>No base price</span>}
                  </span>
                </div>
                <button onClick={() => handleAdd(sheetCat)} disabled={activeBase == null || !Number.isFinite(activeBase)}
                  className="rounded-xl flex items-center justify-center gap-1.5 font-bold active:scale-95 transition-transform shrink-0"
                  style={{ minHeight: 48, height: 48, paddingLeft: 20, paddingRight: 20, flexGrow: 1, flexBasis: 110,
                    background: activeBase == null || !Number.isFinite(activeBase) ? '#e2e8f0' : 'linear-gradient(135deg,#059669,#047857)',
                    color: activeBase == null || !Number.isFinite(activeBase) ? '#94a3b8' : 'white', fontSize: '14px',
                    boxShadow: activeBase != null ? '0 4px 16px rgba(5,150,105,0.3)' : 'none' }}>
                  {activeExists ? <><Check size={15} strokeWidth={2.5} /> Update</> : <><Plus size={15} strokeWidth={2.5} /> Add</>}
                </button>
              </div>

              <div className="flex gap-2 mt-3 flex-wrap">
                {QTY_PRESETS.map(preset => (
                  <button key={preset} onClick={() => setSelQty(s => ({ ...s, [sheetCat.id]: preset }))}
                    className="rounded-lg font-bold transition-all active:scale-95"
                    style={{ fontSize: '12px', padding: '8px 12px', minHeight: 36,
                      background: activeQty === preset ? '#0f172a' : '#f1f5f9', color: activeQty === preset ? 'white' : '#64748b' }}>
                    {formatQtyLabel(preset)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
