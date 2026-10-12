import { useEffect, useState } from 'react';
import { useAuth } from '../features/auth/AuthContext.jsx';
import { inventoryApi } from '../features/inventory/api.js';
import { organizationsApi, branchesApi, warehousesApi, storageLocationsApi } from '../features/organizations/api.js';
import { productsApi } from '../features/products/api.js';
import { unitsApi } from './productMasterApis.js';

const STATUS_OPTIONS = [
  { value: '', label: 'All Stock Statuses' },
  { value: 'available', label: 'Available (Usable)' },
  { value: 'reserved', label: 'Reserved' },
  { value: 'quarantined', label: 'Quarantined' },
  { value: 'damaged', label: 'Damaged' },
  { value: 'expired', label: 'Expired' },
  { value: 'recalled', label: 'Recalled' },
  { value: 'returned', label: 'Returned' },
  { value: 'awaiting_disposal', label: 'Awaiting Disposal' },
  { value: 'disposed', label: 'Disposed' },
];

function getStatusBadge(status) {
  switch (status) {
    case 'available':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'reserved':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'quarantined':
      return 'bg-purple-50 text-purple-700 border-purple-200';
    case 'expired':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'damaged':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'recalled':
      return 'bg-orange-50 text-orange-700 border-orange-200';
    case 'returned':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

/**
 * Enterprise Stock Overview page:
 * Displays physical stock positions, lot batches, expirations, and locations.
 * Includes modal dialog for recording controlled Opening Balances.
 */
function StockOverviewPage() {
  const { can, user } = useAuth();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  // Modal dialog state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState(null);
  const [mastersLoaded, setMastersLoaded] = useState(false);

  // Master lists for modal dropdowns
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

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const params = { page, limit };
      if (search) params.search = search;
      if (status) params.status = status;
      const res = await inventoryApi.list(params);
      setItems(res.data.items);
      setTotal(res.data.total);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  async function openOpeningBalanceModal() {
    setIsModalOpen(true);
    setModalError(null);
    if (!mastersLoaded) {
      try {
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
        setMastersLoaded(true);
      } catch (err) {
        setModalError('Failed to load form reference data: ' + err.message);
      }
    }
  }

  async function handleModalSubmit(e) {
    e.preventDefault();
    setModalError(null);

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
      setModalError('Please complete all required fields.');
      return;
    }

    setModalLoading(true);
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

      setIsModalOpen(false);
      setNotice('Opening balance successfully recorded with immutable ledger entry.');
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
      load();
    } catch (err) {
      const msg = err.response?.data?.error?.details?.[0]?.message
        || err.response?.data?.message
        || err.message;
      setModalError(msg);
    } finally {
      setModalLoading(false);
    }
  }

  const branchOptions = branches.filter((b) => b.organization_id === Number(form.organizationId));
  const warehouseOptions = warehouses.filter((w) => w.branch_id === Number(form.branchId));
  const locationOptions = locations.filter((l) => l.warehouse_id === Number(form.warehouseId));

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const availableCount = items.filter((i) => i.status === 'available').length;
  const restrictedCount = items.filter((i) => ['quarantined', 'reserved', 'damaged'].includes(i.status)).length;
  const expiredCount = items.filter((i) => ['expired', 'recalled', 'disposed'].includes(i.status)).length;

  return (
    <div className="space-y-6">
      {/* Page Title & Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Stock Overview</h1>
          <p className="mt-1 text-sm text-slate-500">
            Authoritative physical stock positions, batches, and locations across authorized branches.
          </p>
        </div>
        {can?.('inventory.create') && (
          <button
            onClick={openOpeningBalanceModal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl shadow-xs transition cursor-pointer"
          >
            <span className="text-lg leading-none">+</span>
            <span>Record Opening Balance</span>
          </button>
        )}
      </div>

      {/* Notifications */}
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

      {/* Metric KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Tracked Positions</div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{total}</div>
          <div className="mt-1 text-xs text-slate-400">Total physical batch allocations</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Available Rows</div>
          <div className="mt-2 text-2xl font-bold text-emerald-600">{availableCount}</div>
          <div className="mt-1 text-xs text-slate-400">Freely usable operational stock</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Restricted / On Hold</div>
          <div className="mt-2 text-2xl font-bold text-amber-600">{restrictedCount}</div>
          <div className="mt-1 text-xs text-slate-400">Reserved or quarantined lots</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Expired / Recalled</div>
          <div className="mt-2 text-2xl font-bold text-rose-600">{expiredCount}</div>
          <div className="mt-1 text-xs text-slate-400">Strictly non-dispensable</div>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1">
          <input
            type="text"
            placeholder="Search product name, code, or batch number..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setPage(1);
                load();
              }
            }}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition"
          />
        </div>
        <div className="sm:w-60">
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition"
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => {
              setPage(1);
              load();
            }}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-medium text-sm rounded-xl transition cursor-pointer shadow-xs"
          >
            Apply
          </button>
          {(search || status) && (
            <button
              onClick={() => {
                setSearch('');
                setStatus('');
                setPage(1);
                setTimeout(load, 0);
              }}
              className="px-3 py-2 border border-slate-200 hover:bg-slate-100 text-slate-600 font-medium text-sm rounded-xl transition cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">Loading stock positions…</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">No stock records found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50/75 border-b border-slate-200/80 text-xs font-semibold text-slate-700 uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Batch & Expiry</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Unit</th>
                  <th className="px-4 py-3 text-right">Quantity</th>
                  <th className="px-4 py-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/60 transition">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <div>{row.product_name}</div>
                      <div className="text-xs text-slate-400 font-mono mt-0.5">{row.product_code}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs text-slate-800 font-semibold">{row.batch_number}</div>
                      <div className="text-xs text-slate-500 mt-0.5">Exp: {row.expiry_date}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium text-slate-800">{row.branch_name}</div>
                      <div className="text-slate-500 mt-0.5">
                        {row.warehouse_name} &bull; <span className="text-slate-400">{row.storage_location_name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 font-medium">{row.unit_name}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 text-sm">
                      {Number(row.quantity).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 3 })}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getStatusBadge(
                          row.status
                        )}`}
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-slate-50/50 border-t border-slate-200/80 text-xs text-slate-600">
          <div>
            <span>Total: {total}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs transition"
            >
              Prev
            </button>
            <span className="px-2 font-medium text-slate-700">
              Page {page} / {totalPages}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
              className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs transition"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Floating Modal Card Dialog: Record Opening Balance */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div>
                <h3 className="text-base font-bold text-slate-900">Record Opening Balance</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Controlled inventory transaction with atomic stock ledger movement.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleModalSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {modalError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-medium">
                  {modalError}
                </div>
              )}

              {/* Hierarchy: Organization -> Branch -> Warehouse -> Storage Location */}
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
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Product and Unit */}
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

              {/* Batch, Expiry, Quantity */}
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

              {/* Reason / Reference */}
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

              {/* Modal Actions */}
              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium text-sm rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalLoading}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm rounded-xl shadow-xs transition disabled:opacity-50 cursor-pointer"
                >
                  {modalLoading ? 'Recording…' : 'Record Opening Balance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default StockOverviewPage;
