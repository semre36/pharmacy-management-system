import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { telebirrApi, paymentsApi } from '../features/finance/api.js';
import { salesApi } from '../features/sales/api.js';

export default function TelebirrPaymentSuccessPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const orderId =
    searchParams.get('merch_order_id') ||
    searchParams.get('out_trade_no') ||
    searchParams.get('order_id') ||
    searchParams.get('tx_ref') ||
    searchParams.get('merchOrderId');

  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [receiptData, setReceiptData] = useState(null);
  const [showReceipt, setShowReceipt] = useState(false);

  useEffect(() => {
    if (!orderId) {
      setError('No Telebirr order reference found in URL parameters.');
      setLoading(false);
      return;
    }

    let isMounted = true;
    async function verifyPayment() {
      try {
        setLoading(true);
        setError(null);
        const res = await telebirrApi.verify(orderId);
        const data = res.data?.data || res.data;

        if (!isMounted) return;

        if (data?.verified && data?.payment) {
          setResult(data);
          // Try to load receipt if it is linked to a sale
          const saleId = data.payment.allocations?.find((a) => a.reference_type === 'sale')?.reference_id;
          if (saleId) {
            try {
              const rRes = await salesApi.getReceipt(saleId);
              setReceiptData(rRes.data?.receipt);
            } catch (rErr) {
              console.warn('Could not load sale receipt:', rErr);
            }
          }
        } else {
          setResult(data);
          if (data?.status === 'failed' || data?.status === 'FAIL' || data?.status === 'CANCELLED') {
            setError(data?.message || 'Transaction was marked as cancelled or failed on the Telebirr network.');
          }
        }
      } catch (err) {
        if (!isMounted) return;
        setError(err?.response?.data?.error?.message || err.message || 'Telebirr verification failed. Please try again or contact administrator.');
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    verifyPayment();
    return () => {
      isMounted = false;
    };
  }, [orderId]);

  const isSuccess = result?.verified === true || result?.status === 'success';

  return (
    <div className="min-h-[80vh] flex items-center justify-center p-4">
      <div className="max-w-lg w-full bg-white rounded-3xl shadow-xl border border-slate-100 overflow-hidden">
        {/* Header Ribbon */}
        <div
          className={`p-6 text-center text-white ${
            loading
              ? 'bg-gradient-to-r from-cyan-600 to-blue-600'
              : isSuccess
              ? 'bg-gradient-to-r from-emerald-600 to-teal-600'
              : 'bg-gradient-to-r from-amber-600 to-rose-600'
          }`}
        >
          <div className="w-16 h-16 mx-auto rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center mb-3 shadow-inner">
            {loading ? (
              <svg className="animate-spin h-8 w-8 text-white" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
              </svg>
            ) : isSuccess ? (
              <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7"></path>
              </svg>
            ) : (
              <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path>
              </svg>
            )}
          </div>

          <h2 className="text-2xl font-black tracking-tight">
            {loading ? 'Verifying Telebirr Payment...' : isSuccess ? 'Payment Successful!' : 'Payment Incomplete'}
          </h2>
          <p className="text-white/80 text-xs mt-1">
            {loading
              ? 'Connecting with Ethio Telecom Telebirr Gateway'
              : isSuccess
              ? 'Your Telebirr mobile payment has been authenticated and settled'
              : 'The transaction has not completed or is awaiting user confirmation'}
          </p>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5">
          {error && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center justify-between">
              <span>{error}</span>
            </div>
          )}

          {/* Details Card */}
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2.5 text-xs">
            <div className="flex justify-between items-center py-1 border-b border-slate-200">
              <span className="text-slate-500 font-medium">Gateway:</span>
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                <span className="w-4 h-4 rounded bg-[#005cb9] text-white text-[9px] font-black inline-flex items-center justify-center">tb</span>
                Telebirr (Ethio Telecom)
              </span>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-200">
              <span className="text-slate-500 font-medium">Order Number:</span>
              <span className="font-mono font-bold text-slate-800 text-[11px]">{orderId || '—'}</span>
            </div>

            {result?.transId && (
              <div className="flex justify-between items-center py-1 border-b border-slate-200">
                <span className="text-slate-500 font-medium">Telebirr Transaction ID:</span>
                <span className="font-mono font-bold text-blue-700 text-[11px]">{result.transId}</span>
              </div>
            )}

            {result?.payment && (
              <>
                <div className="flex justify-between items-center py-1 border-b border-slate-200">
                  <span className="text-slate-500 font-medium">ERP Payment Number:</span>
                  <span className="font-mono font-bold text-emerald-700">{result.payment.payment_number}</span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-slate-200">
                  <span className="text-slate-500 font-medium">Settled Amount:</span>
                  <span className="font-black text-slate-900 text-sm font-mono">
                    ETB {Number(result.payment.amount).toFixed(2)}
                  </span>
                </div>
              </>
            )}

            <div className="flex justify-between items-center py-1">
              <span className="text-slate-500 font-medium">Verification Status:</span>
              <span
                className={`font-bold uppercase text-[10px] px-2 py-0.5 rounded-full ${
                  loading
                    ? 'bg-blue-100 text-blue-800'
                    : isSuccess
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {loading ? 'Checking...' : isSuccess ? 'Completed & Paid' : result?.status || 'Unsettled'}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="space-y-2 pt-2">
            {!isSuccess && !loading && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center justify-center gap-2"
              >
                <span>Recheck Telebirr Status</span>
              </button>
            )}

            {isSuccess && receiptData && (
              <button
                type="button"
                onClick={() => setShowReceipt(true)}
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-xs transition flex items-center justify-center gap-2"
              >
                <span>Print / View Itemized Receipt</span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <Link
                to="/pos"
                className="py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition text-center shadow-xs"
              >
                Point of Sale (POS)
              </Link>
              <Link
                to="/sales"
                className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition text-center border border-slate-200"
              >
                Sales History
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Itemized Receipt Modal */}
      {showReceipt && receiptData && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 flex flex-col max-h-[90vh]">
            <div className="border-b border-dashed border-slate-300 pb-4 text-center">
              <h3 className="font-black text-xl text-slate-800 tracking-wide">KOMBOLLCHA CITY PHARMACY</h3>
              <p className="text-xs text-slate-500 mt-1">{receiptData.branch?.name} • {receiptData.branch?.code}</p>
              <p className="text-xs text-slate-400 mt-0.5 font-mono">Receipt #{receiptData.saleNumber}</p>
              <p className="text-xs text-slate-400">{new Date(receiptData.saleDate).toLocaleString()}</p>
            </div>

            <div className="py-3 text-xs text-slate-600 border-b border-dashed border-slate-300 flex justify-between">
              <div>Cashier: <strong>{receiptData.cashier?.name}</strong></div>
              <div>Customer: <strong>{receiptData.customer?.name}</strong></div>
            </div>

            <div className="flex-1 overflow-y-auto py-3 space-y-2 text-xs">
              {receiptData.lines?.map((line, idx) => (
                <div key={idx} className="border-b border-slate-100 pb-1.5 flex justify-between">
                  <span>{line.productName} ({line.quantity} {line.unitName})</span>
                  <span className="font-mono">ETB {Number(line.lineTotal || 0).toFixed(2)}</span>
                </div>
              ))}
            </div>

            <div className="border-t border-dashed border-slate-300 pt-3 space-y-1 text-xs">
              <div className="flex justify-between font-bold text-slate-900 text-sm">
                <span>Total Settled (Telebirr):</span>
                <span className="font-mono text-emerald-600">ETB {Number(receiptData.totalAmount || 0).toFixed(2)}</span>
              </div>
            </div>

            <div className="pt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
              >
                Print
              </button>
              <button
                type="button"
                onClick={() => setShowReceipt(false)}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
