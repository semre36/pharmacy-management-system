import { useEffect, useState } from 'react';

import { rolesApi, usersApi } from '../features/administration/api.js';
import { branchesApi, organizationsApi, warehousesApi } from '../features/organizations/api.js';
import { Can } from '../features/auth/Can.jsx';

/** Manage users: list/create/update/deactivate + role assignment + scope assignment. */
function UsersPage() {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [branches, setBranches] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', password: '', status: 'active' });
  const [selectedRoles, setSelectedRoles] = useState([]);
  const [scopes, setScopes] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const usersRes = await usersApi.list();
      setUsers(usersRes.data?.users || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function loadFormData() {
    try {
      const [rolesRes, orgsRes, branchesRes, warehousesRes] = await Promise.allSettled([
        rolesApi.list(),
        organizationsApi.list(),
        branchesApi.list(),
        warehousesApi.list(),
      ]);
      if (rolesRes.status === 'fulfilled' && rolesRes.value?.data?.roles) setRoles(rolesRes.value.data.roles);
      if (orgsRes.status === 'fulfilled' && orgsRes.value?.data?.organizations) setOrganizations(orgsRes.value.data.organizations);
      if (branchesRes.status === 'fulfilled' && branchesRes.value?.data?.branches) setBranches(branchesRes.value.data.branches);
      if (warehousesRes.status === 'fulfilled' && warehousesRes.value?.data?.warehouses) setWarehouses(warehousesRes.value.data.warehouses);
    } catch {
      // Non-critical reference lists
    }
  }

  useEffect(() => {
    load();
    loadFormData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openCreate() {
    loadFormData();
    setEditing(null);
    setForm({ name: '', email: '', password: '', status: 'active' });
    setSelectedRoles([]);
    setScopes([]);
    setShowForm(true);
    setError(null);
    setNotice(null);
  }

  async function openEdit(user) {
    loadFormData();
    setError(null);
    setNotice(null);
    try {
      const res = await usersApi.get(user.id);
      setEditing(user);
      setForm({ name: user.name, email: user.email, password: '', status: user.status });
      setSelectedRoles((res.data.user.roles || []).map((r) => r.id));
      setScopes(
        (res.data.user.scopes || []).map((s) => ({
          scopeType: s.scope_type,
          organizationId: s.organization_id,
          branchId: s.branch_id,
          warehouseId: s.warehouse_id,
        })),
      );
      setShowForm(true);
    } catch (err) {
      setError(err.message);
    }
  }

  function toggleRole(id) {
    setSelectedRoles((prev) => (prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id]));
  }

  function addScope() {
    setScopes([...scopes, { scopeType: 'organization', organizationId: '', branchId: '', warehouseId: '' }]);
  }

  function removeScope(index) {
    setScopes(scopes.filter((_, i) => i !== index));
  }

  function updateScope(index, patch) {
    setScopes(scopes.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }

  function normalizedScopes() {
    return scopes
      .filter((s) => {
        if (s.scopeType === 'organization') return s.organizationId;
        if (s.scopeType === 'branch') return s.branchId;
        return s.warehouseId;
      })
      .map((s) => ({
        scopeType: s.scopeType,
        ...(s.scopeType === 'organization' ? { organizationId: Number(s.organizationId) } : {}),
        ...(s.scopeType === 'branch' ? { branchId: Number(s.branchId) } : {}),
        ...(s.scopeType === 'warehouse' ? { warehouseId: Number(s.warehouseId) } : {}),
      }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!form.name.trim() || !form.email.trim()) {
      setError('Name and email are required.');
      return;
    }
    if (!editing && (!form.password || form.password.length < 8)) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      let userId;
      if (editing) {
        await usersApi.update(editing.id, {
          name: form.name.trim(),
          email: form.email.trim(),
          status: form.status,
        });
        userId = editing.id;
      } else {
        const created = await usersApi.create({
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
        });
        userId = created.data.user.id;
      }
      await usersApi.setRoles(userId, selectedRoles);
      await usersApi.setScopes(userId, normalizedScopes());
      setNotice(editing ? 'User updated.' : 'User created.');
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleStatus(user) {
    setError(null);
    setNotice(null);
    try {
      if (user.status === 'active') {
        await usersApi.deactivate(user.id);
        setNotice('User deactivated.');
      } else {
        await usersApi.activate(user.id);
        setNotice('User activated.');
      }
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="max-w-5xl">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900">Users</h1>
        <Can permission="user.create">
          <button onClick={openCreate} className="bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl px-4 py-2 text-sm shadow-xs transition">
            + New user
          </button>
        </Can>
      </div>

      {notice && <p className="mt-3 text-sm text-green-700">{notice}</p>}
      {!showForm && error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full p-6 border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900">
                {editing ? 'Edit User' : 'Create New User'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="text-slate-400 hover:text-slate-600 text-xl font-bold p-1 leading-none transition-colors"
                aria-label="Close modal"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {error && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg" role="alert">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
                  <input placeholder="e.g. Dr. Dawit Haile" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address *</label>
                  <input type="email" placeholder="user@pharmacy.local" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none" />
                </div>
                {!editing && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Initial Password *</label>
                    <input type="password" autoComplete="new-password" placeholder="••••••••" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none" />
                  </div>
                )}
                {editing && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Account Status</label>
                    <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none">
                      <option value="active">active</option>
                      <option value="inactive">inactive</option>
                    </select>
                  </div>
                )}
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-700 mb-2">Assigned Roles</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 border border-slate-200 rounded-lg p-3 bg-slate-50/50">
                  {roles.map((role) => (
                    <label key={role.id} className="flex items-center gap-2 text-xs text-slate-700 hover:text-slate-900 cursor-pointer">
                      <input type="checkbox" className="rounded border-slate-300 text-blue-600 focus:ring-blue-500" checked={selectedRoles.includes(role.id)} onChange={() => toggleRole(role.id)} />
                      <span className="font-medium">{role.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-slate-700">Data Access Scopes</p>
                  <button type="button" onClick={addScope} className="text-xs font-semibold text-blue-600 hover:text-blue-800">+ Add scope</button>
                </div>
                {scopes.length === 0 && <p className="text-xs text-slate-500 italic p-2 bg-slate-50 border border-slate-200 rounded-lg">No scopes assigned — user will not have access to any organization/branch.</p>}
                {scopes.map((scope, index) => (
                  <div key={index} className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 items-center bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                    <select value={scope.scopeType} onChange={(e) => updateScope(index, { scopeType: e.target.value })} className="text-xs rounded border border-slate-300 px-2 py-1.5 bg-white">
                      <option value="organization">Organization</option>
                      <option value="branch">Branch</option>
                      <option value="warehouse">Warehouse</option>
                    </select>
                    {scope.scopeType === 'organization' && (
                      <select value={scope.organizationId ?? ''} onChange={(e) => updateScope(index, { organizationId: e.target.value })} className="col-span-2 text-xs rounded border border-slate-300 px-2 py-1.5 bg-white">
                        <option value="">Select organization…</option>
                        {organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                      </select>
                    )}
                    {scope.scopeType === 'branch' && (
                      <select value={scope.branchId ?? ''} onChange={(e) => updateScope(index, { branchId: e.target.value })} className="col-span-2 text-xs rounded border border-slate-300 px-2 py-1.5 bg-white">
                        <option value="">Select branch…</option>
                        {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                      </select>
                    )}
                    {scope.scopeType === 'warehouse' && (
                      <select value={scope.warehouseId ?? ''} onChange={(e) => updateScope(index, { warehouseId: e.target.value })} className="col-span-2 text-xs rounded border border-slate-300 px-2 py-1.5 bg-white">
                        <option value="">Select warehouse…</option>
                        {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                      </select>
                    )}
                    <button type="button" onClick={() => removeScope(index)} className="text-xs text-rose-600 hover:text-rose-800 font-medium text-right">Remove</button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 font-medium rounded-lg text-sm transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-sm font-semibold disabled:opacity-50 transition"
                >
                  {submitting ? 'Saving…' : editing ? 'Save changes' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="mt-4 bg-white rounded-lg shadow overflow-x-auto">
        {loading && <p className="p-5 text-slate-500">Loading…</p>}
        {!loading && users.length === 0 && <p className="p-5 text-slate-500">No users found.</p>}
        {!loading && users.length > 0 && (
          <table className="w-full text-sm min-w-[480px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-600">
                <th className="p-3 font-medium">Name</th>
                <th className="p-3 font-medium">Email</th>
                <th className="p-3 font-medium">Status</th>
                <th className="p-3 font-medium">Roles</th>
                <th className="p-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id} className="border-b border-slate-100 last:border-0">
                  <td className="p-3">{user.name}</td>
                  <td className="p-3">{user.email}</td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded text-xs ${user.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-slate-200 text-slate-600'}`}>
                      {user.status}
                    </span>
                  </td>
                  <td className="p-3 text-slate-600">
                    {(user.roles || []).map((r) => r.name).join(', ') || '—'}
                  </td>
                  <td className="p-3 space-x-2">
                    <Can permission="user.update">
                      <button onClick={() => openEdit(user)} className="text-sky-700 hover:underline">Edit</button>
                    </Can>
                    <Can permission="user.deactivate">
                      <button onClick={() => toggleStatus(user)} className="text-slate-700 hover:underline">
                        {user.status === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
                    </Can>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export default UsersPage;
