// Gastos operativos (HU08) → /api/expense-categories y /api/expenses.
// Los gastos no se borran: se anulan (POST /expenses/:id/void) y el servidor conserva autor y fecha.
import { authRequest } from '../../../lib/http.js'
import { expenseToApi, queryString } from '../adapters.js'

export default {
  expenses: {
    categories: () => authRequest('/expense-categories'),
    list: (filters = {}) => {
      const { from, to, categoryId, status } = filters
      return authRequest(`/expenses${queryString({ from, to, categoryId, status })}`)
    },
    get: (id) => authRequest(`/expenses/${id}`),
    create: (data) => authRequest('/expenses', { method: 'POST', body: expenseToApi(data) }),
    update: (id, data) => authRequest(`/expenses/${id}`, { method: 'PATCH', body: expenseToApi(data) }),
    void: (id) => authRequest(`/expenses/${id}/void`, { method: 'POST' }),
  },
}
