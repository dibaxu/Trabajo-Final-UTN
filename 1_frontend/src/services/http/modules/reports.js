// Resumen económico (HU09) → /api/reports/dashboard. El servidor calcula ingresos, costos históricos,
// margen, gastos activos y resultado neto del período (por defecto, el mes actual).
import { authRequest } from '../../../lib/http.js'
import { queryString } from '../adapters.js'

export default {
  reports: {
    dashboard: (filters = {}) => {
      const { from, to, saleType } = filters
      return authRequest(`/reports/dashboard${queryString({ from, to, saleType })}`)
    },
  },
}
