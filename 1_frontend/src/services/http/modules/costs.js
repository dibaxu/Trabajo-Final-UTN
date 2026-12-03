// Parámetros de costos y estimaciones (HU03, HU13) → /api/cost-settings y /api/cost-estimates.
// El servidor recalcula cada estimación con las mismas fórmulas que `features/costs/calc.js`.
import { authRequest } from '../../../lib/http.js'
import { costSettingToApi, estimateToApi, queryString } from '../adapters.js'

export default {
  costSettings: {
    /** Tarifas vigentes; `null` si todavía no se cargó ninguna. */
    current: () => authRequest('/cost-settings/current'),
    list: () => authRequest('/cost-settings'),
    create: (data) => authRequest('/cost-settings', { method: 'POST', body: costSettingToApi(data) }),
  },

  estimates: {
    list: (filters = {}) => authRequest(`/cost-estimates${queryString({ productId: filters.productId })}`),
    create: (data) => authRequest('/cost-estimates', { method: 'POST', body: estimateToApi(data) }),
    setCurrent: (id) => authRequest(`/cost-estimates/${id}/current`, { method: 'POST' }),
  },
}
