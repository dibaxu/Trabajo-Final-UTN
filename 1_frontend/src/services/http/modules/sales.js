// Ventas, anulaciones y devoluciones (HU07, HU10, HU11, HU12) → /api/sales.
// La confirmación descuenta el stock en el servidor (movimiento VENTA); anular y devolver lo
// reponen (ANULACION / DEVOLUCION).
import { authRequest } from '../../../lib/http.js'
import { cancelToApi, queryString, returnToApi, saleToApi } from '../adapters.js'

export default {
  sales: {
    list: (filters = {}) => {
      const { from, to, saleType, status } = filters
      return authRequest(`/sales${queryString({ from, to, saleType, status })}`)
    },
    get: (id) => authRequest(`/sales/${id}`),
    create: (data) => authRequest('/sales', { method: 'POST', body: saleToApi(data) }),
    cancel: (id, reason) => authRequest(`/sales/${id}/cancel`, { method: 'POST', body: cancelToApi(reason) }),
    createReturn: (id, data) => authRequest(`/sales/${id}/returns`, { method: 'POST', body: returnToApi(data) }),
  },
}
