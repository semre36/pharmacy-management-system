import apiClient from '../../services/apiClient.js';
import { API_BASE_URL } from '../../utils/env.js';

/** Resolve a stored /uploads/... path to a full URL the browser can load. */
export function resolveProductImageUrl(imageUrl) {
  if (!imageUrl) return null;
  if (imageUrl.startsWith('http')) return imageUrl;
  // API_BASE_URL is like http://localhost:5000/api/v1 — strip the path part
  const origin = API_BASE_URL.replace(/\/api\/.*$/, '');
  return `${origin}${imageUrl}`;
}

export const productsApi = {
  list: (params) => apiClient.get(`/products${params ? `?${new URLSearchParams(params)}` : ''}`),
  get: (id) => apiClient.get(`/products/${id}`),
  create: (data) => apiClient.post('/products', data),
  update: (id, data) => apiClient.patch(`/products/${id}`, data),
  deactivate: (id) => apiClient.post(`/products/${id}/deactivate`, {}),
  activate: (id) => apiClient.post(`/products/${id}/activate`, {}),
  setIngredients: (id, ingredients) => apiClient.put(`/products/${id}/active-ingredients`, { ingredients }),
  setUnits: (id, units) => apiClient.put(`/products/${id}/units`, { units }),
  setConversions: (id, conversions) => apiClient.put(`/products/${id}/unit-conversions`, { conversions }),
  setRelationships: (id, relationships) => apiClient.put(`/products/${id}/relationships`, { relationships }),

  /** Upload a product image — uses raw fetch because apiClient forces JSON body */
  uploadImage: async (id, file) => {
    const origin = API_BASE_URL.replace(/\/api\/.*$/, '');
    const url = `${origin}/api/v1/products/${id}/image`;
    const form = new FormData();
    form.append('image', file);
    const res = await fetch(url, { method: 'POST', credentials: 'include', body: form });
    const body = await res.json();
    if (!res.ok) throw new Error(body?.error?.message || `Upload failed (${res.status})`);
    return body;
  },

  deleteImage: (id) => apiClient.delete(`/products/${id}/image`),
};
