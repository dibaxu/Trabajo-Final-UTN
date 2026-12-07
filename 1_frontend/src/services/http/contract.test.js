import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { saveSession } from '../../lib/session.js'
import catalog from './modules/catalog.js'
import stock from './modules/stock.js'
import costs from './modules/costs.js'
import sales from './modules/sales.js'
import expenses from './modules/expenses.js'
import reports from './modules/reports.js'

// Prueba de contrato: la forma de las peticiones (ruta, método, cuerpo) contra lo que declara
// 2_backend/openapi/openapi.json, con un `fetch` simulado.
const { categories, products } = catalog
const calls = []
let responder

beforeEach(() => {
  calls.length = 0
  saveSession({
    accessToken: 't',
    refreshToken: 'r',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    user: { id: 'u1', role: 'ADMINISTRADOR' },
  })
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined, auth: init.headers?.Authorization })
    const data = responder(url, init)
    return { ok: true, status: 200, json: async () => data }
  }
})

const product = (over = {}) => ({
  id: 1, name: 'Llavero', categoryId: 2, categoryName: 'Hogar', sku: null, description: null,
  referenceSalePrice: 1500, manualCost: 800, currentCost: 800, currentEstimateId: null, isActive: true, imageUrl: null, stock: 4, ...over,
})

test('products.list arma la consulta y adapta el costo', async () => {
  responder = () => [product()]
  const rows = await products.list({ search: ' llave ', categoryId: '2', status: '' })
  assert.equal(calls[0].url, '/api/products?search=llave&categoryId=2')
  assert.equal(calls[0].auth, 'Bearer t')
  assert.equal(rows[0].currentCost, 800)
})

test('products.create envía solo campos permitidos', async () => {
  responder = () => product()
  await products.create({ name: 'A', categoryId: 2, sku: '', description: '', imageUrl: 'data:image/png;base64,x', referenceSalePrice: 10, currentCost: 5, weightGrams: 3, isActive: true })
  assert.deepEqual(calls[0].body, { name: 'A', categoryId: 2, sku: null, description: null, referenceSalePrice: 10, manualCost: 5, isActive: true })
  assert.equal(calls[0].method, 'POST')
})

test('products.update cambia el estado con su propio endpoint', async () => {
  let n = 0
  responder = () => product({ isActive: n++ < 2 }) // GET y PATCH devuelven activo; se pide inactivo
  const result = await products.update(1, { ...product(), currentCost: 800, isActive: false })
  assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), ['GET /api/products/1', 'PATCH /api/products/1', 'PATCH /api/products/1/status'])
  assert.deepEqual(calls[2].body, { isActive: false })
  assert.equal(result.isActive, false)
})

test('products.update no copia el costo de la estimación vigente como costo manual', async () => {
  responder = () => product({ currentCost: 950, manualCost: 800, currentEstimateId: 4 })
  await products.update(1, { name: 'B', currentCost: 950, isActive: true })
  const patch = calls.find((c) => c.method === 'PATCH')
  assert.equal('manualCost' in patch.body, false)
  calls.length = 0
  await products.update(1, { name: 'B', currentCost: 1000, isActive: true })
  assert.equal(calls.find((c) => c.method === 'PATCH').body.manualCost, 1000)
})

test('products.update no llama a /status si el estado no cambia', async () => {
  responder = () => product()
  await products.update(1, { name: 'B', isActive: true })
  assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), ['PATCH /api/products/1'])
})

test('categories usa /product-categories', async () => {
  responder = () => ({ id: 1, name: 'Hogar', isActive: true })
  await categories.create({ name: 'Hogar' })
  await categories.update(1, { isActive: false })
  assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), ['POST /api/product-categories', 'PATCH /api/product-categories/1'])
  assert.deepEqual(calls[1].body, { isActive: false })
})

test('stock: listado, movimientos, producción y ajustes', async () => {
  responder = (url) => (url.includes('/stock/production') || url.includes('/stock/adjustments')
    ? { movement: { id: 9, quantityDelta: 3 }, stockBefore: 1, stockAfter: 4 }
    : [{ id: 1, name: 'A', stock: 2 }])
  const rows = await stock.stock.list({ availability: 'available' })
  assert.equal(calls[0].url, '/api/stock?availability=available')
  assert.equal(rows[0].isActive, true)
  await stock.stock.movements({ productId: '3', from: '2026-11-01', to: '' })
  assert.equal(calls[1].url, '/api/stock/movements?productId=3&from=2026-11-01')
  const prod = await stock.stock.registerProduction({ productId: '3', quantity: '3', note: '' })
  assert.deepEqual(calls[2].body, { productId: 3, quantity: 3, note: null })
  assert.equal(prod.movement.saleId, null)
  await stock.stock.adjust({ productId: 3, direction: 'INCREASE', quantity: 2, reason: 'inventario' })
  assert.equal(calls[3].url, '/api/stock/adjustments')
  assert.deepEqual(calls[3].body, { productId: 3, direction: 'INCREASE', quantity: 2, reason: 'inventario' })
})

test('costos: tarifas vigentes, historial y alta', async () => {
  responder = () => ({ id: 1 })
  await costs.costSettings.current()
  await costs.costSettings.list()
  await costs.costSettings.create({ filamentPricePerKg: 20000, electricityPricePerKwh: 150, wearCostPerHour: 50, laborCostPerHour: 3000, effectiveFrom: undefined })
  assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), ['GET /api/cost-settings/current', 'GET /api/cost-settings', 'POST /api/cost-settings'])
  assert.deepEqual(calls[2].body, { filamentPricePerKg: 20000, electricityPricePerKwh: 150, wearCostPerHour: 50, laborCostPerHour: 3000 })
})

test('costos: estimaciones (listado, alta y marcar vigente)', async () => {
  responder = () => []
  await costs.estimates.list({ productId: '3' })
  await costs.estimates.list({})
  await costs.estimates.create({ productId: '3', params: { weightGrams: 40, printHours: 1, printMinutes: 30 }, costSettingId: 2 })
  await costs.estimates.setCurrent(8)
  assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), [
    'GET /api/cost-estimates?productId=3',
    'GET /api/cost-estimates',
    'POST /api/cost-estimates',
    'POST /api/cost-estimates/8/current',
  ])
  assert.equal(calls[2].body.productId, 3)
  assert.equal(calls[2].body.costSettingId, 2)
  assert.equal(calls[2].body.params.printMinutes, 30)
  assert.equal(calls[3].body, undefined)
})

test('ventas: listado con filtros, detalle y alta', async () => {
  responder = () => []
  await sales.sales.list({ from: '2026-11-01', to: '2026-11-30', saleType: 'MINORISTA', status: '' })
  await sales.sales.get(5)
  await sales.sales.create({
    saleType: 'MAYORISTA',
    notes: '',
    items: [{ productId: 1, quantity: 3, unitPrice: 900, costSource: 'ESTIMACION', costEstimateId: 4 }],
  })
  assert.equal(calls[0].url, '/api/sales?from=2026-11-01&to=2026-11-30&saleType=MINORISTA')
  assert.equal(calls[1].url, '/api/sales/5')
  assert.deepEqual(calls[2].body, {
    saleType: 'MAYORISTA',
    notes: null,
    items: [{ productId: 1, quantity: 3, unitPrice: 900, costSource: 'ESTIMACION', costEstimateId: 4 }],
  })
})

test('ventas: anulación y devolución', async () => {
  responder = () => ({ id: 5 })
  await sales.sales.cancel(5, ' error de carga ')
  await sales.sales.createReturn(5, { reason: 'falla', items: [{ saleItemId: 9, quantity: 1 }] })
  assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), ['POST /api/sales/5/cancel', 'POST /api/sales/5/returns'])
  assert.deepEqual(calls[0].body, { reason: 'error de carga' })
  assert.deepEqual(calls[1].body, { reason: 'falla', items: [{ saleItemId: 9, quantity: 1 }] })
})

test('gastos: categorías, listado con filtros y detalle', async () => {
  responder = () => []
  await expenses.expenses.categories()
  await expenses.expenses.list({ from: '2026-12-01', to: '2026-12-31', categoryId: '3', status: '' })
  await expenses.expenses.list({})
  await expenses.expenses.get(7)
  assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), [
    'GET /api/expense-categories',
    'GET /api/expenses?from=2026-12-01&to=2026-12-31&categoryId=3',
    'GET /api/expenses',
    'GET /api/expenses/7',
  ])
})

test('gastos: alta, edición y anulación', async () => {
  responder = () => ({ id: 7 })
  const form = { categoryId: '2', incurredOn: '2026-12-01', amount: 1500, description: '', status: 'ACTIVO', createdByName: 'Ana' }
  await expenses.expenses.create(form)
  await expenses.expenses.update(7, { ...form, description: 'Luz' })
  await expenses.expenses.void(7)
  assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), ['POST /api/expenses', 'PATCH /api/expenses/7', 'POST /api/expenses/7/void'])
  assert.deepEqual(calls[0].body, { categoryId: 2, incurredOn: '2026-12-01', amount: 1500, description: null })
  assert.deepEqual(calls[1].body, { categoryId: 2, incurredOn: '2026-12-01', amount: 1500, description: 'Luz' })
  assert.equal(calls[2].body, undefined)
})

test('resumen: consulta el dashboard con el período', async () => {
  responder = () => ({ revenue: 0 })
  await reports.reports.dashboard({ from: '2026-12-01', to: '2026-12-07' })
  await reports.reports.dashboard({ from: '2026-12-01', to: '2026-12-07', saleType: 'MINORISTA' })
  await reports.reports.dashboard()
  assert.deepEqual(calls.map((c) => c.url), [
    '/api/reports/dashboard?from=2026-12-01&to=2026-12-07',
    '/api/reports/dashboard?from=2026-12-01&to=2026-12-07&saleType=MINORISTA',
    '/api/reports/dashboard',
  ])
})
