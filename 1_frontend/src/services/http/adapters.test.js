import test from 'node:test'
import assert from 'node:assert/strict'
import {
  adjustmentToApi,
  cancelToApi,
  categoryToApi,
  costSettingToApi,
  estimateParamsToApi,
  expenseToApi,
  estimateToApi,
  movementFromApi,
  productFromApi,
  productToApi,
  productionToApi,
  queryString,
  returnToApi,
  saleToApi,
  stockRowFromApi,
} from './adapters.js'

test('queryString descarta valores vacíos y codifica el resto', () => {
  assert.equal(queryString({ search: '', categoryId: undefined, status: null }), '')
  assert.equal(queryString({ search: 'taza azul', categoryId: 3, status: 'active' }), '?search=taza+azul&categoryId=3&status=active')
})

test('productToApi envía solo campos que el backend acepta (rechaza desconocidos con 400)', () => {
  const body = productToApi(
    {
      id: 7,
      name: '  Llavero  ',
      categoryId: '2',
      sku: ' ',
      description: '',
      imageUrl: 'data:image/jpeg;base64,xx',
      referenceSalePrice: '1500',
      currentCost: 800,
      weightGrams: 40,
      isActive: false,
      stock: 5,
      categoryName: 'Hogar',
    },
    { creating: true },
  )
  assert.deepEqual(body, {
    name: 'Llavero',
    categoryId: 2,
    sku: null,
    description: null,
    referenceSalePrice: 1500,
    manualCost: 800,
    isActive: false,
  })
})

test('productToApi no envía isActive al editar y convierte costo 0 en null', () => {
  const body = productToApi({ name: 'A', categoryId: 1, currentCost: 0, isActive: true })
  assert.equal('isActive' in body, false)
  assert.equal(body.manualCost, null)
})

test('productToApi en edición parcial no inventa campos', () => {
  assert.deepEqual(productToApi({ name: 'Solo nombre' }), { name: 'Solo nombre' })
})

test('productFromApi usa el costo vigente y, si no hay, el manual', () => {
  const manual = productFromApi({ id: 1, name: 'A', currentCost: 1200.5, manualCost: 1200.5, currentEstimateId: null, stock: 3 })
  assert.equal(manual.currentCost, 1200.5)
  assert.equal(manual.weightGrams, 0)
  const estimated = productFromApi({ id: 2, currentCost: 950, manualCost: 800, currentEstimateId: 4 })
  assert.equal(estimated.currentCost, 950)
  assert.equal(estimated.currentEstimateId, 4)
  assert.equal(productFromApi({ id: 3, currentCost: null, manualCost: null }).currentCost, 0)
})

test('categoryToApi filtra campos', () => {
  assert.deepEqual(categoryToApi({ id: 1, name: ' Hogar ', isActive: false, extra: 1 }), { name: 'Hogar', isActive: false })
  assert.deepEqual(categoryToApi({ isActive: true }), { isActive: true })
})

test('stock: filas y movimientos reciben los campos que espera la interfaz', () => {
  assert.equal(stockRowFromApi({ id: 1, name: 'A', stock: 2 }).isActive, true)
  const m = movementFromApi({ id: 1, quantityDelta: 5, type: 'PRODUCCION' })
  assert.equal(m.saleId, null)
  assert.equal(m.returnId, null)
})

test('producción y ajustes arman el cuerpo del backend', () => {
  assert.deepEqual(productionToApi({ productId: '4', quantity: '10', note: '' }), { productId: 4, quantity: 10, note: null })
  assert.deepEqual(adjustmentToApi({ productId: 4, direction: 'DECREASE', quantity: '2', reason: ' rotura ' }), {
    productId: 4,
    direction: 'DECREASE',
    quantity: 2,
    reason: 'rotura',
  })
})

test('estimateParamsToApi deja solo los 10 parámetros y enteros en el tiempo', () => {
  const body = estimateParamsToApi({ weightGrams: '40', printHours: 2.9, printMinutes: 30, powerWatts: 120, extra: 1, id: 5 })
  assert.deepEqual(Object.keys(body).sort(), [
    'extras', 'filamentPricePerKg', 'kwhCost', 'laborHours', 'laborRate', 'powerWatts', 'printHours', 'printMinutes', 'wearPerHour', 'weightGrams',
  ])
  assert.equal(body.weightGrams, 40)
  assert.equal(body.printHours, 2)
  assert.equal(body.extras, 0)
})

test('estimateToApi y costSettingToApi arman los cuerpos del backend', () => {
  assert.deepEqual(estimateToApi({ productId: '3', params: { weightGrams: 10 }, costSettingId: undefined }).costSettingId, null)
  assert.equal(estimateToApi({ productId: '3', params: {}, costSettingId: 7 }).costSettingId, 7)
  assert.deepEqual(
    costSettingToApi({ filamentPricePerKg: '20000', electricityPricePerKwh: 150, wearCostPerHour: 50, laborCostPerHour: 3000, createdBy: 'x' }),
    { filamentPricePerKg: 20000, electricityPricePerKwh: 150, wearCostPerHour: 50, laborCostPerHour: 3000 },
  )
  assert.equal(costSettingToApi({ effectiveFrom: '2026-12-01T03:00:00.000Z' }).effectiveFrom, '2026-12-01T03:00:00.000Z')
})

test('saleToApi: unitCost solo con costo manual, costEstimateId solo con estimación', () => {
  const body = saleToApi({
    saleType: 'MINORISTA',
    notes: '  ',
    items: [
      { productId: '1', quantity: '2', unitPrice: 1500, costSource: 'MANUAL', unitCost: 700, costEstimateId: 9 },
      { productId: 2, quantity: 1, unitPrice: 900, costSource: 'ESTIMACION', costEstimateId: '5', unitCost: 100 },
    ],
  })
  assert.equal(body.notes, null)
  assert.deepEqual(body.items[0], { productId: 1, quantity: 2, unitPrice: 1500, costSource: 'MANUAL', unitCost: 700 })
  assert.deepEqual(body.items[1], { productId: 2, quantity: 1, unitPrice: 900, costSource: 'ESTIMACION', costEstimateId: 5 })
})

test('devoluciones y anulaciones arman el cuerpo del backend', () => {
  assert.deepEqual(returnToApi({ reason: ' falla ', items: [{ saleItemId: '4', quantity: '1', productId: 2 }] }), {
    reason: 'falla',
    items: [{ saleItemId: 4, quantity: 1 }],
  })
  assert.deepEqual(cancelToApi(' error de carga '), { reason: 'error de carga' })
})

test('expenseToApi arma el cuerpo de gastos sin campos del servidor', () => {
  assert.deepEqual(
    expenseToApi({ categoryId: '2', incurredOn: '2026-12-01', amount: '1500.50', description: '  ', status: 'ANULADO', id: 9 }),
    { categoryId: 2, incurredOn: '2026-12-01', amount: 1500.5, description: null },
  )
  assert.equal(expenseToApi({ categoryId: 1, incurredOn: '2026-12-01', amount: 10, description: ' Filamento ' }).description, 'Filamento')
})
