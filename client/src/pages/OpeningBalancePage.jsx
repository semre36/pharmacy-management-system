import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext.jsx';
import { inventoryApi } from '../features/inventory/api.js';
import { organizationsApi, branchesApi, warehousesApi, storageLocationsApi } from '../features/organizations/api.js';
import { productsApi } from '../features/products/api.js';
import { unitsApi } from './productMasterApis.js';

/**
 * Enterprise Opening Balance page:
 * Allows authorized users to record opening balances via a structured card form.
 */
function OpeningBalancePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [orgs, setOrgs] = useState([]);
  const [branches, setBranches] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [locations, setLocations] = useState([]);
  const [products, setProducts] = useState([]);
  const [units, setUnits] = useState([]);

  const [form, setForm] = useState({
    organizationId: '',
    branchId: '',
    warehouseId: '',
    storageLocationId: '',
    productId: '',
    unitId: '',
    batchNumber: '',
    expiryDate: '',
    quantity: '',
    reason: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    async function loadMasters() {
      const [o, b, w, l, p, u] = await Promise.all([
        organizationsApi.list().catch(() => ({ data: { organizations: [] } })),
        branchesApi.list().catch(() => ({ data: { branches: [] } })),
        warehousesApi.list().catch(() => ({ data: { warehouses: [] } })),
        storageLocationsApi.list().catch(() => ({ data: { storageLocations: [] } })),
        productsApi.list({ limit: 100 }).catch(() => ({ data: { items: [] } })),
        unitsApi.list({ limit: 100 }).catch(() => ({ data: { items: [] } })),
      ]);
      const fetchedOrgs = (Array.isArray(o.data?.organizations) && o.data.organizations.length > 0)
        ? o.data.organizations
        : (user?.organization_id ? [{ id: user.organization_id, name: user.organization_name || 'Current Organization' }] : []);
      setOrgs(fetchedOrgs);
      setBranches(b.data?.branches || b.data?.items || (user?.branch_id ? [{ id: user.branch_id, name: user.branch_name || 'Current Branch' }] : []));
      setWarehouses(w.data?.warehouses || w.data?.items || []);
      setLocations(l.data?.storageLocations || l.data?.items || []);
      setProducts(p.data?.items || []);
      setUnits(u.data?.items || []);
    }
    loadMasters().catch((err) => setError(err.message));
  }, [user]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (
      !form.organizationId ||
      !form.branchId ||
      !form.warehouseId ||
      !form.storageLocationId ||
      !form.productId ||
      !form.unitId ||
      !form.batchNumber.trim() ||
      !form.expiryDate ||
      !form.quantity
    ) {
      setError('All marked fields are required.');
      return;
    }
    setLoading(true);
    try {
      await inventoryApi.createOpeningBalance({
        organizationId: Number(form.organizationId),
        branchId: Number(form.branchId),
        warehouseId: Number(form.warehouseId),
        storageLocationId: Number(form.storageLocationId),
        productId: Number(form.productId),
        unitId: Number(form.unitId),
        batchNumber: form.batchNumber.trim(),
        expiryDate: form.expiryDate,
        quantity: Number(form.quantity),
        reason: form.reason || undefined,
      });
      setNotice('Opening balance successfully recorded with ledger movement.');
      setForm({
        organizationId: '',
        branchId: '',
        warehouseId: '',
        storageLocationId: '',
        productId: '',
        unitId: '',
        batchNumber: '',
        expiryDate: '',
        quantity: '',
        reason: '',
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const branchOptions = branches.filter((b) => b.organization_id === Number(form.organizationId));
  const warehouseOptions = warehouses.filter((w) => w.branch_id === Number(form.branchId));
  const locationOptions = locations.filter((l) => l.warehouse_id === Number(form.warehouseId));

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Record Opening Balance</h1>
          <p className="mt-1 text-sm text-slate-500">
            Establishes initial stock through the controlled inventory service and movement ledger.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/inventory/stock')}
          className="text-sm font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
        >
          &larr; Back to Stock Overview
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-6 space-y-4">
        {/* Hierarchy */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Organization *</label>
            <select
              value={form.organizationId}
              onChange={(e) =>
                setForm({
                  ...form,
                  organizationId: e.target.value,
                  branchId: '',
                  warehouseId: '',
                  storageLocationId: '',
                })
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              required
            >
              <option value="">Select Organization…</option>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Branch *</label>
            <select
              value={form.branchId}
              onChange={(e) =>
                setForm({
                  ...form,
                  branchId: e.target.value,
                  warehouseId: '',
                  storageLocationId: '',
                })
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              required
              disabled={!form.organizationId}
            >
              <option value="">Select Branch…</option>
              {branchOptions.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Warehouse *</label>
            <select
              value={form.warehouseId}
              onChange={(e) =>
                setForm({
                  ...form,
                  warehouseId: e.target.value,
                  storageLocationId: '',
                })
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              required
              disabled={!form.branchId}
            >
              <option value="">Select Warehouse…</option>
              {warehouseOptions.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Storage Location *</label>
            <select
              value={form.storageLocationId}
              onChange={(e) => setForm({ ...form, storageLocationId: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              required
              disabled={!form.warehouseId}
            >
              <option value="">Select Location…</option>
              {locationOptions.map((l) => (
                <option key={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Product & Unit */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Product *</label>
            <select
              value={form.productId}
              onChange={(e) => setForm({ ...form, productId: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              required
            >
              <option value="">Select Product…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Packaging Unit *</label>
            <select
              value={form.unitId}
              onChange={(e) => setForm({ ...form, unitId: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              required
            >
              <option value="">Select Unit…</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.code})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Batch, Expiry, Qty */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Batch / Lot # *</label>
            <input
              type="text"
              placeholder="e.g. BATCH-2026-A"
              value={form.batchNumber}
              onChange={(e) => setForm({ ...form, batchNumber: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Expiry Date *</label>
            <input
              type="date"
              value={form.expiryDate}
              onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity *</label>
            <input
              type="number"
              step="0.001"
              min="0.001"
              placeholder="e.g. 500"
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Reason / Notes (Optional)</label>
          <input
            type="text"
            placeholder="e.g. Initial migration count from legacy inventory system"
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="pt-2 flex gap-3">
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm rounded-xl shadow-xs transition disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Recording…' : 'Record Opening Balance'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default OpeningBalancePage;
