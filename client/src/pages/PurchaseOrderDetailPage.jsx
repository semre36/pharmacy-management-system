import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { purchaseOrdersApi } from '../features/procurement/api.js';
import { Can } from '../features/auth/Can.jsx';

const STATUS_BADGES = {
  draft: 'bg-slate-100 text-slate-700 ring-1 ring-slate-500/20',
  submitted: 'bg-sky-50 text-sky-700 ring-1 ring-sky-600/20',
  pending_approval: 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/20',
  approved: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20',
  partially_received: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600/20',
  fully_received: 'bg-purple-50 text-purple-700 ring-1 ring-purple-600/20',
  rejected: 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20',
  cancelled: 'bg-slate-100 text-slate-600 ring-1 ring-slate-300',
};

/** Purchase Order detail view + lifecycle actions. */
function PurchaseOrderDetailPage() {
  const { id } = useParams();
  const [po, setPo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await purchaseOrdersApi.get(id);
      setPo(res.data.purchaseOrder);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function action(fn, successMessage) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fn();
      setPo(res.data.purchaseOrder);
      setNotice(successMessage);
      setReason('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <div className="flex flex-col items-center gap-2">
          <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-medium text-slate-500">Loading purchase order...</p>
        </div>
      </div>
    );
  }

  if (!po) {
    return (
      <div className="bg-white rounded-xl border border-rose-200/80 p-6 text-center max-w-lg mx-auto mt-8 shadow-xs">
        <p className="text-rose-600 font-semibold">{error || 'Purchase order not found.'}</p>
        <Link to="/procurement/purchase-orders" className="inline-block mt-4 text-sm font-semibold text-blue-600 hover:text-blue-700">
          ← Back to purchase orders
        </Link>
      </div>
    );
  }

  const fmtDate = (v) => (v ? new Date(v).toISOString().slice(0, 10) : '—');
  const badgeCls = STATUS_BADGES[po.status] || 'bg-slate-100 text-slate-700';

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Top Bar Navigation & Header */}
      <div>
        <Link
          to="/procurement/purchase-orders"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-blue-600 transition mb-3"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          Back to Purchase Orders
        </Link>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-mono">{po.po_number}</h1>
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider ${badgeCls}`}>
                {po.status.replace('_', ' ')}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Supplier: <span className="font-semibold text-slate-700">{po.supplier_name}</span> &bull; Branch:{' '}
              <span className="font-semibold text-slate-700">{po.branch_name || 'Organization Level'}</span>
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium flex items-center justify-between" role="alert">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-rose-500 hover:text-rose-700 text-xs">Dismiss</button>
        </div>
      )}

      {notice && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-600 hover:text-emerald-800 text-xs">Dismiss</button>
        </div>
      )}

      {/* Header Info Cards */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-4 pb-3 border-b border-slate-100 flex items-center gap-2">
          <svg className="w-5 h-5 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          Purchase Order Summary
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-sm">
          <div>
            <span className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">PO Number</span>
            <span className="font-mono font-medium text-slate-800">{po.po_number}</span>
          </div>
          <div>
            <span className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Supplier</span>
            <span className="font-medium text-slate-800">{po.supplier_name}</span>
          </div>
          <div>
            <span className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Branch</span>
            <span className="font-medium text-slate-800">{po.branch_name || 'Organization Level'}</span>
          </div>
          <div>
            <span className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Currency</span>
            <span className="font-semibold text-slate-800">{po.currency || 'ETB'}</span>
          </div>
          <div>
            <span className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Order Date</span>
            <span className="text-slate-800">{fmtDate(po.order_date)}</span>
          </div>
          <div>
            <span className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Expected Delivery</span>
            <span className="text-slate-800">{fmtDate(po.expected_delivery_date)}</span>
          </div>
          <div className="col-span-2">
            <span className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Notes</span>
            <span className="text-slate-700 italic">{po.notes || 'No remarks recorded.'}</span>
          </div>
        </div>

        {(po.rejection_reason || po.cancelled_reason) && (
          <div className="mt-5 pt-4 border-t border-slate-100 bg-rose-50/50 p-4 rounded-lg">
            {po.rejection_reason && (
              <p className="text-xs text-rose-800">
                <strong className="font-semibold">Rejection Reason:</strong> {po.rejection_reason}
              </p>
            )}
            {po.cancelled_reason && (
              <p className="text-xs text-rose-800 mt-1">
                <strong className="font-semibold">Cancellation Reason:</strong> {po.cancelled_reason}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Lines Table */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <svg className="w-5 h-5 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
            </svg>
            Ordered Line Items ({(po.lines || []).length})
          </h2>
          <span className="text-xs text-slate-400">Values calculated server-side</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200/70">
              <tr>
                <th className="py-3 px-6">Product</th>
                <th className="py-3 px-6">Unit</th>
                <th className="py-3 px-6 text-right">Quantity</th>
                <th className="py-3 px-6 text-right">Unit Price</th>
                <th className="py-3 px-6 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(po.lines || []).map((line) => (
                <tr key={line.id} className="hover:bg-slate-50/50 transition">
                  <td className="py-3.5 px-6 font-medium text-slate-800">{line.product_name}</td>
                  <td className="py-3.5 px-6 text-slate-600">{line.unit_name}</td>
                  <td className="py-3.5 px-6 text-right font-medium text-slate-800">{Number(line.ordered_quantity).toLocaleString()}</td>
                  <td className="py-3.5 px-6 text-right font-mono text-slate-700">{Number(line.unit_price).toFixed(2)}</td>
                  <td className="py-3.5 px-6 text-right font-mono font-semibold text-slate-900">{Number(line.line_total).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50/70 border-t border-slate-200">
              <tr>
                <td colSpan={4} className="py-3.5 px-6 text-right font-semibold text-slate-700">Total Amount:</td>
                <td className="py-3.5 px-6 text-right font-mono font-bold text-base text-blue-700">
                  {Number(po.total_amount).toFixed(2)} {po.currency || 'ETB'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Lifecycle Actions */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-4 pb-3 border-b border-slate-100">
          Available Operations & Lifecycle Transitions
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <Can permission="purchase_order.submit">
            {po.status === 'draft' && (
              <button
                disabled={busy}
                onClick={() => action(() => purchaseOrdersApi.submit(po.id), 'Submitted for approval.')}
                className="bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl px-4 py-2 text-sm shadow-xs transition disabled:opacity-50 flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Submit for Approval
              </button>
            )}
          </Can>

          <Can permission="purchase_order.approve">
            {po.status === 'pending_approval' && (
              <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                <button
                  disabled={busy}
                  onClick={() => action(() => purchaseOrdersApi.approve(po.id), 'Purchase order approved.')}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl px-4 py-2 text-sm shadow-xs transition disabled:opacity-50"
                >
                  Approve Order
                </button>
                <div className="flex items-center gap-2">
                  <input
                    placeholder="Rejection reason..."
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                  <button
                    disabled={busy || !reason}
                    onClick={() => action(() => purchaseOrdersApi.reject(po.id, reason), 'Purchase order rejected.')}
                    className="bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xl px-4 py-2 text-sm shadow-xs transition disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              </div>
            )}
          </Can>

          <Can permission="purchase_order.cancel">
            {['draft', 'submitted', 'pending_approval', 'approved', 'partially_received'].includes(po.status) && (
              <div className="flex items-center gap-2">
                <input
                  placeholder="Cancellation reason..."
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                <button
                  disabled={busy || !reason}
                  onClick={() => action(() => purchaseOrdersApi.cancel(po.id, reason), 'Purchase order cancelled.')}
                  className="bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xl px-4 py-2 text-sm shadow-xs transition disabled:opacity-50"
                >
                  Cancel Order
                </button>
              </div>
            )}
          </Can>

          {!['draft', 'pending_approval'].includes(po.status) &&
            !['draft', 'submitted', 'pending_approval', 'approved', 'partially_received'].includes(po.status) && (
              <p className="text-xs text-slate-400 italic">No further actions available in state "{po.status}".</p>
            )}
        </div>
      </div>
    </div>
  );
}

export default PurchaseOrderDetailPage;

