import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { purchaseOrdersApi } from '../features/procurement/api.js';
import { suppliersApi } from '../features/partners/api.js';
import { productsApi } from '../features/products/api.js';
import { organizationsApi, branchesApi } from '../features/organizations/api.js';
import { unitsApi } from './productMasterApis.js';
import { Can } from '../features/auth/Can.jsx';
import { SkeletonTable } from '../components/common/Skeleton.jsx';

const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'draft', label: 'Draft' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'pending_approval', label: 'Pending Approval' },
  { value: 'approved', label: 'Approved' },
  { value: 'partially_received', label: 'Partially Received' },
  { value: 'fully_received', label: 'Fully Received' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
];

function getStatusBadge(status) {
  switch (status) {
    case 'approved':
    case 'fully_received':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'pending_approval':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'partially_received':
    case 'submitted':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'rejected':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'cancelled':
      return 'bg-slate-100 text-slate-500 border-slate-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

/**
 * Enterprise Purchase Orders directory with server-side search, filtering,
 * pagination, KPI metrics, and floating modal creation dialog.
 */
function PurchaseOrdersPage() {
  const [pos, setPos] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [suppliers, setSuppliers] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState({
    organizationId: '',
    branchId: '',
    supplierId: '',
    expectedDeliveryDate: '',
    notes: '',
    currency: 'ETB',
    lines: [{ productId: '', unitId: '', quantity: 1, unitPrice: 0 }],
  });
  const [products, setProducts] = useState([]);
  const [units, setUnits] = useState([]);
  const [orgs, setOrgs] = useState([]);
  const [branches, setBranches] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const params = { page, limit };
      if (search) params.search = search;
      if (status) params.status = status;
      if (supplierId) params.supplierId = supplierId;
      const res = await purchaseOrdersApi.list(params);
      setPos(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    suppliersApi.list().then((res) => setSuppliers(res.data.items || [])).catch(() => setSuppliers([]));
    productsApi.list({ limit: 100 }).then((res) => setProducts(res.data.items || [])).catch(() => setProducts([]));
    unitsApi.list({ limit: 100 }).then((res) => setUnits(res.data.items || [])).catch(() => setUnits([]));
    organizationsApi.list().then((res) => setOrgs(res.data.organizations || [])).catch(() => setOrgs([]));
    branchesApi.list().then((res) => setBranches(res.data.branches || [])).catch(() => setBranches([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  function addLine() {
    setForm({
      ...form,
      lines: [...form.lines, { productId: '', unitId: '', quantity: 1, unitPrice: 0 }],
    });
  }

  function removeLine(i) {
    if (form.lines.length <= 1) return;
    setForm({
      ...form,
      lines: form.lines.filter((_, idx) => idx !== i),
    });
  }

  function updateLine(i, patch) {
    setForm({
      ...form,
      lines: form.lines.map((line, idx) => (idx === i ? { ...line, ...patch } : line)),
    });
  }

  function openCreateModal() {
    setModalError(null);
    setForm({
      organizationId: orgs[0]?.id || '',
      branchId: branches[0]?.id || '',
      supplierId: '',
      expectedDeliveryDate: '',
      notes: '',
      currency: 'ETB',
      lines: [{ productId: '', unitId: units[0]?.id || '', quantity: 1, unitPrice: 0 }],
    });
    setIsModalOpen(true);
  }

  async function handleCreate(e) {
    e.preventDefault();
    setModalError(null);
    setError(null);
    setNotice(null);

    if (!form.organizationId || !form.branchId || !form.supplierId) {
      setModalError('Organization, branch, and supplier are required.');
      return;
    }
    if (form.lines.length === 0 || form.lines.some((l) => !l.productId || !l.unitId || !l.quantity)) {
      setModalError('At least one line with valid product, unit, and quantity is required.');
      return;
    }

    setSubmitting(true);
    try {
      await purchaseOrdersApi.create({
        organizationId: Number(form.organizationId),
        branchId: Number(form.branchId),
        supplierId: Number(form.supplierId),
        expectedDeliveryDate: form.expectedDeliveryDate || undefined,
        notes: form.notes || undefined,
        currency: form.currency || 'ETB',
        lines: form.lines.map((l) => ({
          productId: Number(l.productId),
          unitId: Number(l.unitId),
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice || 0),
          notes: l.notes || undefined,
        })),
      });

      setNotice('Purchase order successfully created in Draft status.');
      setIsModalOpen(false);
      setPage(1);
      load();
    } catch (err) {
      setModalError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const branchOptions = branches.filter((b) => !form.organizationId || b.organization_id === Number(form.organizationId));
  const pendingCount = pos.filter((p) => p.status === 'pending_approval').length;
  const approvedCount = pos.filter((p) => ['approved', 'partially_received', 'fully_received'].includes(p.status)).length;
  const draftCount = pos.filter((p) => p.status === 'draft').length;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Purchase Orders</h1>
          <p className="mt-1 text-sm text-slate-500">
            Procurement planning, supplier orders, and multi-tier approval authorizations.
          </p>
        </div>
        <Can permission="purchase_order.create">
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl shadow-xs transition cursor-pointer"
          >
            <span className="text-lg leading-none">+</span>
            <span>New Purchase Order</span>
          </button>
        </Can>
      </div>

      {/* Notifications */}
      {notice && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}

      {/* Metric KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Orders</div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{total}</div>
          <div className="mt-1 text-xs text-slate-400">Recorded procurement orders</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Draft Orders</div>
          <div className="mt-2 text-2xl font-bold text-slate-700">{draftCount}</div>
          <div className="mt-1 text-xs text-slate-400">Unsubmitted working drafts</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Pending Approval</div>
          <div className="mt-2 text-2xl font-bold text-amber-600">{pendingCount}</div>
          <div className="mt-1 text-xs text-slate-400">Awaiting management authorization</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Approved / Active</div>
          <div className="mt-2 text-2xl font-bold text-emerald-600">{approvedCount}</div>
          <div className="mt-1 text-xs text-slate-400">Authorized for supplier receiving</div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1">
          <input
            type="text"
            placeholder="Search PO number or supplier name..."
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
        <div className="sm:w-48">
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition"
          >
            {STATUS_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:w-52">
          <select
            value={supplierId}
            onChange={(e) => {
              setSupplierId(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition"
          >
            <option value="">All Suppliers</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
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
          {(search || status || supplierId) && (
            <button
              onClick={() => {
                setSearch('');
                setStatus('');
                setSupplierId('');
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

      {/* Purchase Orders Table Card */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
        {loading ? (
          <SkeletonTable rows={6} cols={7} />
        ) : pos.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">No purchase orders found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50/75 border-b border-slate-200/80 text-xs font-semibold text-slate-700 uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">PO #</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Order Date</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Total Amount</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pos.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50/60 transition">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                      {po.po_number}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {po.supplier_name}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {po.branch_name}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                      {po.order_date ? new Date(po.order_date).toISOString().slice(0, 10) : '—'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getStatusBadge(
                          po.status
                        )}`}
                      >
                        {po.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 text-sm">
                      {Number(po.total_amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {po.currency || 'ETB'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/procurement/purchase-orders/${po.id}`}
                        className="inline-flex items-center px-3 py-1 rounded-lg text-xs font-medium bg-slate-50 hover:bg-slate-100 text-blue-600 border border-slate-200 transition"
                      >
                        View &rarr;
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Controls */}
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

      {/* Floating Modal Card Dialog: New Purchase Order */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div>
                <h3 className="text-base font-bold text-slate-900">Create Purchase Order</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Establishes a new procurement document with supplier line items in Draft status.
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
            <form onSubmit={handleCreate} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {modalError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-medium">
                  {modalError}
                </div>
              )}

              {/* Header Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Organization *</label>
                  <select
                    value={form.organizationId}
                    onChange={(e) => setForm({ ...form, organizationId: e.target.value, branchId: '' })}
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
                    onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    required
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier *</label>
                  <select
                    value={form.supplierId}
                    onChange={(e) => setForm({ ...form, supplierId: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    required
                  >
                    <option value="">Select Supplier…</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Expected Delivery</label>
                  <input
                    type="date"
                    value={form.expectedDeliveryDate}
                    onChange={(e) => setForm({ ...form, expectedDeliveryDate: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Currency</label>
                  <input
                    type="text"
                    value={form.currency}
                    onChange={(e) => setForm({ ...form, currency: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none uppercase"
                    maxLength={3}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Notes / Remarks</label>
                  <input
                    type="text"
                    placeholder="e.g. Urgent reorder"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Order Lines */}
              <div className="pt-2">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">Order Line Items</span>
                  <button
                    type="button"
                    onClick={addLine}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    + Add Product Line
                  </button>
                </div>

                <div className="space-y-3">
                  {form.lines.map((line, i) => (
                    <div key={i} className="bg-slate-50/70 p-3 rounded-xl border border-slate-200/80 grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-12 sm:col-span-4">
                        <select
                          value={line.productId}
                          onChange={(e) => updateLine(i, { productId: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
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

                      <div className="col-span-6 sm:col-span-3">
                        <select
                          value={line.unitId}
                          onChange={(e) => updateLine(i, { unitId: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                          required
                        >
                          <option value="">Unit…</option>
                          {units.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name} ({u.code})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="col-span-6 sm:col-span-2">
                        <input
                          type="number"
                          min="0.001"
                          step="0.001"
                          placeholder="Qty"
                          value={line.quantity}
                          onChange={(e) => updateLine(i, { quantity: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-right font-mono focus:border-blue-500 focus:outline-none"
                          required
                        />
                      </div>

                      <div className="col-span-8 sm:col-span-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="Price"
                          value={line.unitPrice}
                          onChange={(e) => updateLine(i, { unitPrice: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-right font-mono focus:border-blue-500 focus:outline-none"
                          required
                        />
                      </div>

                      <div className="col-span-4 sm:col-span-1 text-right">
                        {form.lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeLine(i)}
                            className="text-xs text-rose-600 hover:text-rose-800 p-1 font-bold cursor-pointer"
                            title="Remove line"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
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
                  disabled={submitting}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm rounded-xl shadow-xs transition disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Creating…' : 'Create Purchase Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default PurchaseOrdersPage;
