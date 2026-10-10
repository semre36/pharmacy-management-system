import { useEffect, useState } from 'react';
import { stockMovementsApi } from '../features/inventory/api.js';

const MOVEMENT_TYPE_OPTIONS = [
  { value: '', label: 'All Movement Types' },
  { value: 'opening_balance', label: 'Opening Balance' },
  { value: 'purchase_receipt', label: 'Purchase Receipt' },
  { value: 'sale', label: 'Sale' },
  { value: 'dispensing', label: 'Dispensing' },
  { value: 'customer_return', label: 'Customer Return' },
  { value: 'supplier_return', label: 'Supplier Return' },
  { value: 'transfer_in', label: 'Transfer In' },
  { value: 'transfer_out', label: 'Transfer Out' },
  { value: 'adjustment', label: 'Adjustment' },
  { value: 'damage', label: 'Damage' },
  { value: 'expiry', label: 'Expiry Segregation' },
  { value: 'disposal', label: 'Disposal' },
  { value: 'recall', label: 'Recall Hold' },
];

function getMovementTypeBadge(type) {
  switch (type) {
    case 'opening_balance':
    case 'purchase_receipt':
    case 'transfer_in':
    case 'customer_return':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'sale':
    case 'dispensing':
    case 'transfer_out':
    case 'supplier_return':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'damage':
    case 'expiry':
    case 'disposal':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'recall':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

/**
 * Enterprise Stock Movement Ledger:
 * Immutable append-only audit trail of every physical stock delta with batch, location, and user attribution.
 */
function StockMovementsPage() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [movementType, setMovementType] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const params = { page, limit };
      if (movementType) params.movementType = movementType;
      const res = await stockMovementsApi.list(params);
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

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Stock Movements</h1>
        <p className="mt-1 text-sm text-slate-500">
          Immutable, append-only historical ledger of every stock transaction, quantity change, and lot movement.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}

      {/* Filter toolbar */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="sm:w-72">
          <select
            value={movementType}
            onChange={(e) => {
              setMovementType(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition"
          >
            {MOVEMENT_TYPE_OPTIONS.map((o) => (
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
          {movementType && (
            <button
              onClick={() => {
                setMovementType('');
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

      {/* Movement Table Card */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">Loading movement ledger…</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">No movement records found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50/75 border-b border-slate-200/80 text-xs font-semibold text-slate-700 uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Batch &amp; Expiry</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Quantity Delta</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">User &amp; Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((m) => {
                  const delta = Number(m.quantity_delta);
                  const isPositive = delta > 0;
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/60 transition">
                      <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                        {new Date(m.created_at).toLocaleString(undefined, {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {m.product_name}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-xs font-semibold text-slate-800">{m.batch_number}</span>
                        <span className="text-xs text-slate-400 ml-1">({m.expiry_date})</span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getMovementTypeBadge(
                            m.movement_type
                          )}`}
                        >
                          {m.movement_type}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-sm whitespace-nowrap">
                        <span className={isPositive ? 'text-emerald-600' : 'text-rose-600'}>
                          {isPositive ? `+${delta.toLocaleString()}` : delta.toLocaleString()}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <div className="font-medium text-slate-800">{m.branch_name}</div>
                        <div className="text-slate-400">
                          {m.warehouse_name} &bull; {m.storage_location_name}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-medium text-slate-800">{m.created_by_name || 'System'}</div>
                        <div className="text-slate-400 italic mt-0.5 truncate max-w-xs">{m.reason || '—'}</div>
                      </td>
                    </tr>
                  );
                })}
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
    </div>
  );
}

export default StockMovementsPage;
