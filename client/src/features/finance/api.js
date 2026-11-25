import apiClient from '../../services/apiClient.js';

function buildCleanQuery(params) {
  if (!params) return '';
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && val !== '' && val !== 'undefined') {
      sp.set(key, val);
    }
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export const paymentsApi = {
  list: (params) => apiClient.get(`/payments${buildCleanQuery(params)}`),
  get: (id) => apiClient.get(`/payments/${id}`),
  getReceipt: (id) => apiClient.get(`/payments/${id}/receipt`),
  create: (data) => apiClient.post('/payments', data),
  verify: (id, data = {}) => apiClient.post(`/payments/${id}/verify`, data),
  cancel: (id, data = {}) => apiClient.post(`/payments/${id}/cancel`, data),
  refund: (id, data) => apiClient.post(`/payments/${id}/refund`, data),
};

export const receivablesApi = {
  list: (params) => apiClient.get(`/receivables${buildCleanQuery(params)}`),
  get: (id) => apiClient.get(`/receivables/${id}`),
  getCustomerSummary: (customerId) => apiClient.get(`/customers/${customerId}/financial-summary`),
  creditSale: (data) => apiClient.post('/receivables/credit-sale', data),
  creditDispensing: (data) => apiClient.post('/receivables/credit-dispensing', data),
};

export const chapaApi = {
  getConfig: () => apiClient.get('/payments/chapa/config'),
  initialize: (data) => apiClient.post('/payments/chapa/initialize', data),
  verify: (txRef) => apiClient.post(`/payments/chapa/verify/${txRef}`),
  getTransactions: (referenceType, referenceId) =>
    apiClient.get(`/payments/chapa/transactions?referenceType=${referenceType}&referenceId=${referenceId}`),
};

export const telebirrApi = {
  getConfig: () => apiClient.get('/payments/telebirr/config'),
  initialize: (data) => apiClient.post('/payments/telebirr/initialize', data),
  verify: (merchOrderId) => apiClient.post(`/payments/telebirr/verify/${merchOrderId}`),
  getTransactions: (referenceType, referenceId) =>
    apiClient.get(`/payments/telebirr/transactions?referenceType=${referenceType}&referenceId=${referenceId}`),
};


