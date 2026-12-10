import { useEffect, useState } from 'react';

import { permissionsApi, rolesApi } from '../features/administration/api.js';

/** Manage roles: list/create/update/deactivate + permission assignment. */
function RolesPage() {
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [editing, setEditing] = useState(null); // role being edited (null = new)
  const [form, setForm] = useState({ name: '', code: '', description: '', status: 'active' });
  const [selectedPermissions, setSelectedPermissions] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [rolesRes, permsRes] = await Promise.all([rolesApi.list(), permissionsApi.list()]);
      setRoles(rolesRes.data.roles);
      setPermissions(permsRes.data.permissions);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openCreate() {
    setEditing(null);
    setForm({ name: '', code: '', description: '', status: 'active' });
    setSelectedPermissions([]);
    setShowForm(true);
    setError(null);
    setNotice(null);
  }

  async function openEdit(role) {
    setError(null);
    setNotice(null);
    try {
      const res = await rolesApi.get(role.id);
      setEditing(role);
      setForm({ name: role.name, code: role.code, description: role.description || '', status: role.status });
      setSelectedPermissions(res.data.role.permissions.map((p) => p.id));
      setShowForm(true);
    } catch (err) {
      setError(err.message);
    }
  }

  function togglePermission(id) {
    setSelectedPermissions((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id],
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!form.name.trim() || !form.code.trim()) {
      setError('Name and code are required.');
      return;
    }

    setSubmitting(true);
    try {
      let roleId = editing?.id;
      if (editing) {
        await rolesApi.update(editing.id, {
          name: form.name.trim(),
          code: form.code.trim(),
          description: form.description.trim(),
          status: form.status,
        });
      } else {
        const created = await rolesApi.create({
          name: form.name.trim(),
          code: form.code.trim(),
          description: form.description.trim(),
        });
        roleId = created.data.role.id;
      }
      await rolesApi.setPermissions(roleId, selectedPermissions);
      setNotice(editing ? 'Role updated.' : 'Role created.');
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleStatus(role) {
    setError(null);
    setNotice(null);
    try {
      if (role.status === 'active') {
        await rolesApi.deactivate(role.id);
        setNotice('Role deactivated.');
      } else {
        await rolesApi.update(role.id, { status: 'active' });
        setNotice('Role reactivated.');
      }
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  const grouped = permissions.reduce((acc, p) => {
    (acc[p.module] ||= []).push(p);
    return acc;
  }, {});

  return (
    <div className="max-w-4xl">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900">Roles</h1>
        <button onClick={openCreate} className="bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl px-4 py-2 text-sm shadow-xs transition">
          + New role
        </button>
      </div>

      {notice && <p className="mt-3 text-sm text-green-700">{notice}</p>}
      {!showForm && error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full p-6 border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900">
                {editing ? 'Edit Role' : 'Create New Role'}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Name *</label>
                  <input placeholder="e.g. Senior Pharmacist" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Code *</label>
                  <input placeholder="e.g. SENIOR_PHARMACIST" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <input placeholder="Role purpose and responsibility summary" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none" />
              </div>

              {editing && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none">
                    <option value="active">active</option>
                    <option value="inactive">inactive</option>
                  </select>
                </div>
              )}

              <div>
                <p className="text-xs font-semibold text-slate-700 mb-2">Permissions Matrix</p>
                <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-lg p-3 space-y-3 bg-slate-50/50">
                  {Object.entries(grouped).map(([module, perms]) => (
                    <div key={module} className="border-b border-slate-200 pb-2 last:border-0 last:pb-0">
                      <p className="text-[11px] font-bold uppercase text-slate-500 tracking-wider mb-1.5">{module}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {perms.map((p) => (
                          <label key={p.id} className="flex items-center gap-2 text-xs text-slate-700 hover:text-slate-900 cursor-pointer">
                            <input
                              type="checkbox"
                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                              checked={selectedPermissions.includes(p.id)}
                              onChange={() => togglePermission(p.id)}
                            />
                            <span className="font-mono text-[11px]">{p.code}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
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
        {!loading && roles.length === 0 && <p className="p-5 text-slate-500">No roles yet.</p>}
        {!loading && roles.length > 0 && (
          <table className="w-full text-sm min-w-[400px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-600">
                <th className="p-3 font-medium">ID</th>
                <th className="p-3 font-medium">Name</th>
                <th className="p-3 font-medium">Code</th>
                <th className="p-3 font-medium">Status</th>
                <th className="p-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {roles.map((role) => (
                <tr key={role.id} className="border-b border-slate-100 last:border-0">
                  <td className="p-3">{role.id}</td>
                  <td className="p-3">{role.name}</td>
                  <td className="p-3 font-mono text-xs">{role.code}</td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded text-xs ${role.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-slate-200 text-slate-600'}`}>
                      {role.status}
                    </span>
                  </td>
                  <td className="p-3 space-x-2">
                    <button onClick={() => openEdit(role)} className="text-sky-700 hover:underline">Edit</button>
                    <button onClick={() => toggleStatus(role)} className="text-slate-700 hover:underline">
                      {role.status === 'active' ? 'Deactivate' : 'Reactivate'}
                    </button>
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

export default RolesPage;
