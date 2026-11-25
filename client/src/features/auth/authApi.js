import apiClient from '../../services/apiClient.js';

export function login(email, password) {
  return apiClient.post('/auth/login', { email, password });
}

export function logout() {
  return apiClient.post('/auth/logout', {});
}

export function getCurrentUser() {
  return apiClient.get('/auth/me');
}

export function updateProfile(data) {
  return apiClient.put('/auth/profile', data);
}

export function changePassword(data) {
  return apiClient.post('/auth/change-password', data);
}

export function switchContext(branchId) {
  return apiClient.post('/auth/context', { branchId });
}

/**
 * Upload a profile photo.
 * @param {File} file — the File object from an <input type="file">
 */
export async function uploadProfilePhoto(file) {
  const formData = new FormData();
  formData.append('photo', file);

  // Cannot use apiClient here because it always sets Content-Type: application/json.
  // We use raw fetch with credentials so the auth cookie is included.
  const API_BASE_URL =
    import.meta?.env?.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

  const response = await fetch(`${API_BASE_URL}/auth/profile/photo`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
    // Do NOT set Content-Type — the browser sets it with the correct multipart boundary.
  });

  const body = await response.json();
  if (!response.ok) {
    const msg =
      body?.error?.details?.[0]?.message ||
      body?.error?.message ||
      'Photo upload failed';
    throw Object.assign(new Error(msg), { response: { data: body, status: response.status } });
  }
  return body;
}

export async function removeProfilePhoto() {
  const API_BASE_URL =
    import.meta?.env?.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

  const response = await fetch(`${API_BASE_URL}/auth/profile/photo`, {
    method: 'DELETE',
    credentials: 'include',
  });
  const body = await response.json();
  if (!response.ok) {
    throw Object.assign(new Error(body?.error?.message || 'Remove photo failed'), {
      response: { data: body, status: response.status },
    });
  }
  return body;
}
