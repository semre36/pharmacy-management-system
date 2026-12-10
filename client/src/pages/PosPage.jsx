import { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { salesApi } from '../features/sales/api.js';
import { paymentsApi, receivablesApi, chapaApi, telebirrApi } from '../features/finance/api.js';
import { branchesApi } from '../features/organizations/api.js';
import { customersApi } from '../features/partners/api.js';
import { resolveProductImageUrl } from '../features/products/api.js';
import { useAuth } from '../features/auth/AuthContext.jsx';
import { Can } from '../features/auth/Can.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import ConfirmationDialog from '../components/common/ConfirmationDialog.jsx';
import EmptyState from '../components/common/EmptyState.jsx';

/** Pill/capsule SVG used as the product image placeholder */
function ProductImagePlaceholder({ className = 'w-10 h-10' }) {
  return (
    <svg className={className} viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="48" height="48" rx="10" fill="#EFF6FF" />
      <rect x="10" y="20" width="28" height="8" rx="4" fill="#BFDBFE" />
      <rect x="22" y="8" width="4" height="32" rx="2" fill="#93C5FD" />
      <circle cx="24" cy="24" r="4" fill="#3B82F6" fillOpacity="0.3" />
    </svg>
  );
}

export default function PosPage() {
  const { user, can } = useAuth();
  const hasPerm = (p) =>
    (typeof can === 'function' && can(p)) ||
    (Array.isArray(user?.permissions) && user.permissions.includes(p));
  const canOperatePos = hasPerm('sale.create') || hasPerm('sale.confirm');

  // Branch & Warehouse selection
  const [branches, setBranches] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [customers, setCustomers] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');

  // Cart state
  const [cartItems, setCartItems] = useState([]);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [saleNotes, setSaleNotes] = useState('');
  const [activeSale, setActiveSale] = useState(null); // active sale from backend if saved

  // Product Search & Barcode
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const searchInputRef = useRef(null);

  // Status & Feedback
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Receipt Modal
  const [receiptData, setReceiptData] = useState(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  // Cancel dialog
  const [showCancelDialog, setShowCancelDialog] = useState(false);

  // Task 13: Payment & Settlement Modal State
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [paymentMode, setPaymentMode] = useState('immediate'); // 'immediate' | 'credit'
  const [paymentMethod, setPaymentMethod] = useState('cash'); // 'cash' | 'card' | 'bank_transfer' | 'mobile_money' | 'chapa'
  const [paymentAmountPaid, setPaymentAmountPaid] = useState('');
  const [creditDueDate, setCreditDueDate] = useState('');
  const [creditOverrideReason, setCreditOverrideReason] = useState('');
  const [customerCreditSummary, setCustomerCreditSummary] = useState(null);
  const [loadingCreditSummary, setLoadingCreditSummary] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');

  // Chapa Payment Gateway State
  const [chapaLoading, setChapaLoading] = useState(false);
  const [chapaTx, setChapaTx] = useState(null);
  const [chapaEmail, setChapaEmail] = useState('');
  const [chapaPhone, setChapaPhone] = useState('');
  const [chapaVerifying, setChapaVerifying] = useState(false);

  // Telebirr Payment Gateway State
  const [telebirrLoading, setTelebirrLoading] = useState(false);
  const [telebirrTx, setTelebirrTx] = useState(null);
  const [telebirrPhone, setTelebirrPhone] = useState('');
  const [telebirrVerifying, setTelebirrVerifying] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  // Quick-pick product grid (shown in body when cart is empty)
  const [quickPickProducts, setQuickPickProducts] = useState([]);
  const [quickPickLoading, setQuickPickLoading] = useState(false);
  const [activeCategory, setActiveCategory] = useState('all');

  // Daily Shift / Register Summary State
  const [showShiftModal, setShowShiftModal] = useState(false);
  const [shiftSummaryLoading, setShiftSummaryLoading] = useState(false);
  const [shiftData, setShiftData] = useState(null);

  // Fetch branches and customers on mount
  useEffect(() => {
    if (!canOperatePos) return;
    async function loadInitialData() {
      try {
        const [bRes, cRes] = await Promise.all([
          branchesApi.list({ status: 'active' }).catch(() => ({ data: [] })),
          customersApi.list({ status: 'active' }).catch(() => ({ data: [] })),
        ]);
        let branchList = bRes.data?.branches || bRes.data?.items || bRes.data || [];
        if (branchList.length === 0 && user?.branch_id) {
          branchList = [{ id: user.branch_id, name: user.branch_name || 'Current Branch' }];
        }
        setBranches(branchList);
        if (branchList.length > 0) {
          setSelectedBranchId(String(user?.branch_id || branchList[0].id));
        }
        const custList = cRes.data?.customers || cRes.data?.items || cRes.data || [];
        setCustomers(custList);
      } catch (err) {
        setErrorMessage(err.message || 'Failed to load POS reference data');
      }
    }
    loadInitialData();
  }, [canOperatePos, user?.branch_id, user?.branch_name]);

  // Load quick-pick products when branch is selected
  useEffect(() => {
    if (!selectedBranchId) return;
    setQuickPickLoading(true);
    salesApi.searchPosProducts({ q: '', branchId: selectedBranchId })
      .then((res) => {
        const products = res.data?.products || [];
        setQuickPickProducts(products);
      })
      .catch(() => {})
      .finally(() => setQuickPickLoading(false));
  }, [selectedBranchId]);

  // Handle return from Chapa redirect if URL contains tx_ref
  useEffect(() => {
    const txRef = searchParams.get('tx_ref');
    if (txRef && searchParams.get('chapa') === 'true') {
      (async () => {
        try {
          setIsLoading(true);
          const res = await chapaApi.verify(txRef);
          const data = res.data?.data || res.data;
          if (data?.verified && data?.payment) {
            const currentSaleId = data.payment.allocations?.[0]?.reference_id;
            if (currentSaleId) {
              const completedSaleRes = await salesApi.get(currentSaleId);
              setActiveSale(completedSaleRes.data?.sale);
              const receiptRes = await salesApi.getReceipt(currentSaleId);
              setReceiptData(receiptRes.data?.receipt);
              setShowReceiptModal(true);
            }
            setSuccessMessage(`Chapa payment (${txRef}) verified and settled successfully!`);
            searchParams.delete('tx_ref');
            searchParams.delete('chapa');
            setSearchParams(searchParams, { replace: true });
          }
        } catch (err) {
          setErrorMessage(err?.response?.data?.error?.message || err.message || 'Chapa return verification failed');
        } finally {
          setIsLoading(false);
        }
      })();
    }
  }, [searchParams]);

  // Handle return from Telebirr redirect if URL contains merch_order_id or order_id
  useEffect(() => {
    const orderId = searchParams.get('merch_order_id') || searchParams.get('order_id') || searchParams.get('out_trade_no');
    if (orderId && searchParams.get('telebirr') === 'true') {
      (async () => {
        try {
          setIsLoading(true);
          const res = await telebirrApi.verify(orderId);
          const data = res.data?.data || res.data;
          if (data?.verified && data?.payment) {
            const currentSaleId = data.payment.allocations?.[0]?.reference_id;
            if (currentSaleId) {
              const completedSaleRes = await salesApi.get(currentSaleId);
              setActiveSale(completedSaleRes.data?.sale);
              const receiptRes = await salesApi.getReceipt(currentSaleId);
              setReceiptData(receiptRes.data?.receipt);
              setShowReceiptModal(true);
            }
            setSuccessMessage(`Telebirr payment (${orderId}) verified and settled successfully!`);
            searchParams.delete('merch_order_id');
            searchParams.delete('order_id');
            searchParams.delete('out_trade_no');
            searchParams.delete('telebirr');
            setSearchParams(searchParams, { replace: true });
          }
        } catch (err) {
          setErrorMessage(err?.response?.data?.error?.message || err.message || 'Telebirr return verification failed');
        } finally {
          setIsLoading(false);
        }
      })();
    }
  }, [searchParams]);

  // Real-time product search
  useEffect(() => {
    if (!searchQuery.trim() || !selectedBranchId) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await salesApi.searchPosProducts({
          q: searchQuery.trim(),
          branchId: selectedBranchId,
        });
        const items = res.data?.products || [];
        setSearchResults(items);

        // If exact barcode match and barcode scanner input
        if (items.length === 1 && items[0].isExactBarcode) {
          addToCart(items[0]);
          setSearchQuery('');
          setSearchResults([]);
        }
      } catch (err) {
        console.error('POS product search error:', err);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery, selectedBranchId]);

  // Add product to cart
  function addToCart(product) {
    if (product.availableQuantity <= 0) {
      setErrorMessage(`Cannot add ${product.name}: product is out of stock.`);
      return;
    }

    setErrorMessage('');
    setCartItems((prev) => {
      const existingIdx = prev.findIndex((item) => item.product.id === product.id);
      if (existingIdx >= 0) {
        const item = prev[existingIdx];
        const nextQty = item.quantity + 1;
        if (nextQty > product.availableQuantity) {
          setErrorMessage(`Cannot add more: only ${product.availableQuantity} available in stock.`);
          return prev;
        }
        const updated = [...prev];
        updated[existingIdx] = {
          ...item,
          quantity: nextQty,
          lineTotal: Math.max(0, nextQty * item.unitPrice - item.discountAmount),
        };
        return updated;
      }

      const defaultUnit = product.units?.find((u) => u.is_selling_unit) || product.units?.[0] || { unit_id: 1, name: 'Unit' };
      const unitPrice = Number(product.selling_price) || 0;

      return [
        ...prev,
        {
          product,
          unitId: defaultUnit.unit_id,
          unitName: defaultUnit.name || 'Unit',
          quantity: 1,
          unitPrice,
          discountAmount: 0,
          lineTotal: unitPrice,
        },
      ];
    });

    setSearchQuery('');
    setSearchResults([]);
    searchInputRef.current?.focus();
  }

  // Update item quantity
  function updateQuantity(index, newQty) {
    const qty = Number(newQty);
    if (qty <= 0) {
      removeFromCart(index);
      return;
    }

    setCartItems((prev) => {
      const item = prev[index];
      if (qty > item.product.availableQuantity) {
        setErrorMessage(`Quantity exceeds available stock (${item.product.availableQuantity})`);
        return prev;
      }
      setErrorMessage('');
      const updated = [...prev];
      updated[index] = {
        ...item,
        quantity: qty,
        lineTotal: Math.max(0, qty * item.unitPrice - item.discountAmount),
      };
      return updated;
    });
  }

  // Update line discount
  function updateLineDiscount(index, discount) {
    const disc = Math.max(0, Number(discount) || 0);
    setCartItems((prev) => {
      const item = prev[index];
      const subtotal = item.quantity * item.unitPrice;
      const validDisc = Math.min(disc, subtotal);
      const updated = [...prev];
      updated[index] = {
        ...item,
        discountAmount: validDisc,
        lineTotal: subtotal - validDisc,
      };
      return updated;
    });
  }

  // Remove from cart
  function removeFromCart(index) {
    setCartItems((prev) => prev.filter((_, i) => i !== index));
  }

  // Clear cart
  function resetPos() {
    setCartItems([]);
    setDiscountAmount(0);
    setSaleNotes('');
    setActiveSale(null);
    setErrorMessage('');
    setSuccessMessage('');
    searchInputRef.current?.focus();
  }

  // Computed totals
  const subtotal = cartItems.reduce((sum, item) => sum + (item.quantity * item.unitPrice), 0);
  const totalLineDiscounts = cartItems.reduce((sum, item) => sum + item.discountAmount, 0);
  const overallDiscount = totalLineDiscounts + Number(discountAmount || 0);
  const finalTotal = Math.max(0, subtotal - overallDiscount);
  const discountPercent = subtotal > 0 ? (overallDiscount / subtotal) * 100 : 0;
  const isHighDiscount = discountPercent > 15;

  // Handle Save / Hold Draft
  async function handleSaveDraft() {
    if (cartItems.length === 0) {
      setErrorMessage('Cart is empty. Add at least one product.');
      return;
    }

    setIsLoading(true);
    setErrorMessage('');
    try {
      const payload = {
        organizationId: user.organization_id || 1,
        branchId: Number(selectedBranchId),
        customerId: selectedCustomerId ? Number(selectedCustomerId) : null,
        discountAmount: Number(discountAmount || 0),
        notes: saleNotes,
        lines: cartItems.map((item) => ({
          productId: item.product.id,
          unitId: item.unitId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          discountAmount: item.discountAmount,
        })),
      };

      let res;
      if (activeSale && activeSale.status === 'draft') {
        res = await salesApi.update(activeSale.id, payload);
      } else {
        res = await salesApi.create(payload);
      }

      const savedSale = res.data?.sale;
      setActiveSale(savedSale);
      setSuccessMessage(`Draft sale ${savedSale.sale_number} saved.`);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save draft sale');
    } finally {
      setIsLoading(false);
    }
  }

  // Handle Move to Payment Pending
  async function handlePaymentPending() {
    setIsLoading(true);
    setErrorMessage('');
    try {
      let currentSale = activeSale;
      if (!currentSale || currentSale.status === 'draft') {
        // Create/update first
        const payload = {
          organizationId: user.organization_id || 1,
          branchId: Number(selectedBranchId),
          customerId: selectedCustomerId ? Number(selectedCustomerId) : null,
          discountAmount: Number(discountAmount || 0),
          notes: saleNotes,
          lines: cartItems.map((item) => ({
            productId: item.product.id,
            unitId: item.unitId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            discountAmount: item.discountAmount,
          })),
        };
        const res = currentSale ? await salesApi.update(currentSale.id, payload) : await salesApi.create(payload);
        currentSale = res.data?.sale;
        // Confirm first if required by transition
        const confRes = await salesApi.confirm(currentSale.id);
        currentSale = confRes.data?.sale;
      }

      const pendingRes = await salesApi.paymentPending(currentSale.id);
      setActiveSale(pendingRes.data?.sale);
      setSuccessMessage(`Sale ${pendingRes.data?.sale.sale_number} is now Payment Pending.`);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to move sale to payment pending');
    } finally {
      setIsLoading(false);
    }
  }

  // Handle Complete Sale (Instant Direct Checkout)
  async function handleCompleteSale() {
    if (cartItems.length === 0) {
      setErrorMessage('Cart is empty. Add at least one product.');
      return;
    }

    setIsLoading(true);
    setErrorMessage('');
    try {
      let currentSale = activeSale;
      if (!currentSale || currentSale.status === 'draft') {
        const payload = {
          organizationId: user.organization_id || 1,
          branchId: Number(selectedBranchId),
          customerId: selectedCustomerId ? Number(selectedCustomerId) : null,
          discountAmount: Number(discountAmount || 0),
          notes: saleNotes,
          lines: cartItems.map((item) => ({
            productId: item.product.id,
            unitId: item.unitId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            discountAmount: item.discountAmount,
          })),
        };
        const res = currentSale ? await salesApi.update(currentSale.id, payload) : await salesApi.create(payload);
        currentSale = res.data?.sale;
        const confRes = await salesApi.confirm(currentSale.id);
        currentSale = confRes.data?.sale;
      }

      // Complete sale atomically with inventory deduction
      const compRes = await salesApi.complete(currentSale.id);
      const completedSale = compRes.data?.sale;
      setActiveSale(completedSale);

      // Load receipt data
      const receiptRes = await salesApi.getReceipt(completedSale.id);
      setReceiptData(receiptRes.data?.receipt);
      setShowReceiptModal(true);
      setSuccessMessage(`Sale ${completedSale.sale_number} completed successfully!`);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to complete sale');
    } finally {
      setIsLoading(false);
    }
  }

  // Open Task 13 Checkout / Payment Modal
  async function openCheckoutModal() {
    if (cartItems.length === 0) {
      setErrorMessage('Cart is empty. Add at least one product.');
      return;
    }
    setCheckoutError('');
    setPaymentAmountPaid(finalTotal.toFixed(2));
    setPaymentMode('immediate');
    setPaymentMethod('cash');
    setCreditDueDate('');
    setCreditOverrideReason('');
    setChapaTx(null);
    setChapaVerifying(false);
    setTelebirrTx(null);
    setTelebirrVerifying(false);

    // Auto-fill customer info if selected
    const cust = customers.find((c) => String(c.id) === String(selectedCustomerId));
    setChapaEmail(cust?.email || '');
    setChapaPhone(cust?.phone || '');
    setTelebirrPhone(cust?.phone || '');

    setShowCheckoutModal(true);

    if (selectedCustomerId) {
      setLoadingCreditSummary(true);
      try {
        const res = await receivablesApi.getCustomerSummary(selectedCustomerId);
        setCustomerCreditSummary(res.data?.summary);
      } catch (err) {
        console.warn('Could not load credit summary:', err);
        setCustomerCreditSummary(null);
      } finally {
        setLoadingCreditSummary(false);
      }
    } else {
      setCustomerCreditSummary(null);
    }
  }

  // Ensure active sale is persisted and confirmed before gateway payment
  async function ensureSavedAndConfirmedSale() {
    let currentSale = activeSale;
    if (!currentSale || currentSale.status === 'draft') {
      const payload = {
        organizationId: user.organization_id || 1,
        branchId: Number(selectedBranchId),
        customerId: selectedCustomerId ? Number(selectedCustomerId) : null,
        discountAmount: Number(discountAmount || 0),
        notes: saleNotes,
        lines: cartItems.map((item) => ({
          productId: item.product.id,
          unitId: item.unitId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          discountAmount: item.discountAmount,
        })),
      };
      const res = currentSale ? await salesApi.update(currentSale.id, payload) : await salesApi.create(payload);
      currentSale = res.data?.sale;
      const confRes = await salesApi.confirm(currentSale.id);
      currentSale = confRes.data?.sale;
      setActiveSale(currentSale);
    }
    return currentSale;
  }

  // Initialize online Chapa transaction
  async function handleInitializeChapa() {
    setChapaLoading(true);
    setCheckoutError('');
    try {
      const emailTrim = chapaEmail.trim();
      if (emailTrim && !/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(emailTrim)) {
        throw new Error('Please enter a valid email address (e.g. name@gmail.com)');
      }

      const currentSale = await ensureSavedAndConfirmedSale();
      const paidAmount = parseFloat(paymentAmountPaid);
      if (isNaN(paidAmount) || paidAmount <= 0) {
        throw new Error('Please enter a valid payment amount greater than 0.');
      }

      const res = await chapaApi.initialize({
        referenceType: 'sale',
        referenceId: currentSale.id,
        amount: paidAmount,
        customerEmail: emailTrim || undefined,
        customerPhone: chapaPhone.trim() || undefined,
        returnUrl: `${window.location.origin}/payments/chapa/success`,
      });

      const txData = res.data?.data || res.data;
      setChapaTx(txData);

      if (txData?.checkoutUrl) {
        window.open(txData.checkoutUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setCheckoutError(err?.response?.data?.error?.message || err.message || 'Failed to initialize Chapa gateway');
    } finally {
      setChapaLoading(false);
    }
  }

  // Verify online Chapa transaction
  async function handleVerifyChapaPayment(overrideTxRef) {
    const txRefToVerify = overrideTxRef || chapaTx?.txRef;
    if (!txRefToVerify) {
      setCheckoutError('No active Chapa transaction reference to verify.');
      return;
    }
    setChapaVerifying(true);
    setCheckoutError('');
    try {
      const res = await chapaApi.verify(txRefToVerify);
      const data = res.data?.data || res.data;
      if (data?.verified && data?.payment) {
        const currentSaleId = data.payment.allocations?.[0]?.reference_id || activeSale?.id;
        if (currentSaleId) {
          const completedSaleRes = await salesApi.get(currentSaleId);
          setActiveSale(completedSaleRes.data?.sale);
          const receiptRes = await salesApi.getReceipt(currentSaleId);
          setReceiptData(receiptRes.data?.receipt);
        }
        setShowCheckoutModal(false);
        setShowReceiptModal(true);
        setSuccessMessage(`Chapa payment (${txRefToVerify}) confirmed! Sale completed.`);
      } else {
        setCheckoutError(data?.message || 'Payment has not been completed yet. Please finish checkout and click verify again.');
      }
    } catch (err) {
      setCheckoutError(err?.response?.data?.error?.message || err.message || 'Verification failed');
    } finally {
      setChapaVerifying(false);
    }
  }

  // Auto-poll Chapa transaction while checkout modal is waiting for customer payment
  useEffect(() => {
    if (!showCheckoutModal || !chapaTx?.txRef || chapaVerifying) return;

    const pollTimer = setInterval(async () => {
      try {
        const res = await chapaApi.verify(chapaTx.txRef);
        const data = res.data?.data || res.data;
        if (data?.verified && data?.payment) {
          clearInterval(pollTimer);
          const currentSaleId = data.payment.allocations?.[0]?.reference_id || activeSale?.id;
          if (currentSaleId) {
            const completedSaleRes = await salesApi.get(currentSaleId);
            setActiveSale(completedSaleRes.data?.sale);
            const receiptRes = await salesApi.getReceipt(currentSaleId);
            setReceiptData(receiptRes.data?.receipt);
          }
          setShowCheckoutModal(false);
          setShowReceiptModal(true);
          setSuccessMessage(`Chapa payment confirmed! Sale completed.`);
          setChapaTx(null);
        }
      } catch {
        // Silently continue polling
      }
    }, 3500);

    return () => clearInterval(pollTimer);
  }, [showCheckoutModal, chapaTx?.txRef, chapaVerifying, activeSale?.id]);

  // Initialize online Telebirr transaction
  async function handleInitializeTelebirr() {
    setTelebirrLoading(true);
    setCheckoutError('');
    try {
      const currentSale = await ensureSavedAndConfirmedSale();
      const paidAmount = parseFloat(paymentAmountPaid);
      if (isNaN(paidAmount) || paidAmount <= 0) {
        throw new Error('Please enter a valid payment amount greater than 0.');
      }

      const res = await telebirrApi.initialize({
        referenceType: 'sale',
        referenceId: currentSale.id,
        amount: paidAmount,
        customerPhone: telebirrPhone.trim() || undefined,
        returnUrl: `${window.location.origin}/payments/telebirr/success`,
      });

      const txData = res.data?.data || res.data;
      setTelebirrTx(txData);

      if (txData?.checkoutUrl) {
        window.open(txData.checkoutUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setCheckoutError(err?.response?.data?.error?.message || err.message || 'Failed to initialize Telebirr gateway');
    } finally {
      setTelebirrLoading(false);
    }
  }

  // Verify online Telebirr transaction
  async function handleVerifyTelebirrPayment(overrideOrderId) {
    const orderIdToVerify = overrideOrderId || telebirrTx?.merchOrderId;
    if (!orderIdToVerify) {
      setCheckoutError('No active Telebirr order reference to verify.');
      return;
    }
    setTelebirrVerifying(true);
    setCheckoutError('');
    try {
      const res = await telebirrApi.verify(orderIdToVerify);
      const data = res.data?.data || res.data;
      if (data?.verified && data?.payment) {
        const currentSaleId = data.payment.allocations?.[0]?.reference_id || activeSale?.id;
        if (currentSaleId) {
          const completedSaleRes = await salesApi.get(currentSaleId);
          setActiveSale(completedSaleRes.data?.sale);
          const receiptRes = await salesApi.getReceipt(currentSaleId);
          setReceiptData(receiptRes.data?.receipt);
        }
        setShowCheckoutModal(false);
        setShowReceiptModal(true);
        setSuccessMessage(`Telebirr payment (${orderIdToVerify}) confirmed! Sale completed.`);
      } else {
        setCheckoutError(data?.message || 'Payment has not been completed yet in Telebirr app. Please confirm on your mobile and click verify again.');
      }
    } catch (err) {
      setCheckoutError(err?.response?.data?.error?.message || err.message || 'Verification failed');
    } finally {
      setTelebirrVerifying(false);
    }
  }

  // Auto-poll Telebirr transaction while modal is open waiting for customer payment
  useEffect(() => {
    if (!showCheckoutModal || !telebirrTx?.merchOrderId || telebirrVerifying) return;

    const pollTimer = setInterval(async () => {
      try {
        const res = await telebirrApi.verify(telebirrTx.merchOrderId);
        const data = res.data?.data || res.data;
        if (data?.verified && data?.payment) {
          clearInterval(pollTimer);
          const currentSaleId = data.payment.allocations?.[0]?.reference_id || activeSale?.id;
          if (currentSaleId) {
            const completedSaleRes = await salesApi.get(currentSaleId);
            setActiveSale(completedSaleRes.data?.sale);
            const receiptRes = await salesApi.getReceipt(currentSaleId);
            setReceiptData(receiptRes.data?.receipt);
          }
          setShowCheckoutModal(false);
          setShowReceiptModal(true);
          setSuccessMessage(`Telebirr payment confirmed! Sale completed.`);
          setTelebirrTx(null);
        }
      } catch {
        // Silently continue polling
      }
    }, 4000);

    return () => clearInterval(pollTimer);
  }, [showCheckoutModal, telebirrTx?.merchOrderId, telebirrVerifying, activeSale?.id]);

  // Load and open Daily Shift / Register Summary (Z-Report)
  async function handleOpenShiftSummary() {
    setShowShiftModal(true);
    setShiftSummaryLoading(true);
    try {
      const todayStr = new Date().toISOString().slice(0, 10);
      const [salesRes, paymentsRes] = await Promise.all([
        salesApi.list({ branchId: selectedBranchId, limit: 100 }),
        paymentsApi.list({ branchId: selectedBranchId, limit: 100 }),
      ]);

      const allSales = salesRes.data?.items || salesRes.data?.sales || [];
      const allPayments = paymentsRes.data?.items || paymentsRes.data?.payments || [];

      // Filter to today's operations
      const todaySales = allSales.filter((s) => {
        const sDate = s.sale_date ? new Date(s.sale_date).toISOString().slice(0, 10) : '';
        return sDate === todayStr;
      });

      const todayPayments = allPayments.filter((p) => {
        const pDate = p.payment_date ? new Date(p.payment_date).toISOString().slice(0, 10) : '';
        return pDate === todayStr;
      });

      const completedSales = todaySales.filter((s) => s.status === 'completed');
      const totalSalesAmount = completedSales.reduce((acc, s) => acc + Number(s.total_amount || 0), 0);

      let cashTotal = 0;
      let chapaTotal = 0;
      let telebirrTotal = 0;
      let cardTotal = 0;
      let otherTotal = 0;

      todayPayments.forEach((p) => {
        const amt = Number(p.amount || 0);
        if (p.payment_method === 'cash') cashTotal += amt;
        else if (p.payment_method === 'chapa') chapaTotal += amt;
        else if (p.payment_method === 'telebirr') telebirrTotal += amt;
        else if (p.payment_method === 'card') cardTotal += amt;
        else otherTotal += amt;
      });

      setShiftData({
        date: new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric' }),
        branchName: branches.find((b) => String(b.id) === String(selectedBranchId))?.name || user?.branch_name || 'Kombolcha City Pharmacy',
        cashierName: user?.name || 'Current Cashier',
        completedCount: completedSales.length,
        totalSalesAmount,
        cashTotal,
        chapaTotal,
        telebirrTotal,
        cardTotal,
        otherTotal,
        totalCollected: cashTotal + chapaTotal + telebirrTotal + cardTotal + otherTotal,
        sales: completedSales.slice(0, 15),
      });
    } catch (err) {
      console.error('Failed to load shift summary', err);
    } finally {
      setShiftSummaryLoading(false);
    }
  }

  // Handle Execute Checkout with Payment or Customer Credit
  async function handleExecuteCheckout(e) {
    if (e) e.preventDefault();
    setIsLoading(true);
    setCheckoutError('');
    try {
      let currentSale = activeSale;
      if (!currentSale || currentSale.status === 'draft') {
        const payload = {
          organizationId: user.organization_id || 1,
          branchId: Number(selectedBranchId),
          customerId: selectedCustomerId ? Number(selectedCustomerId) : null,
          discountAmount: Number(discountAmount || 0),
          notes: saleNotes,
          lines: cartItems.map((item) => ({
            productId: item.product.id,
            unitId: item.unitId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            discountAmount: item.discountAmount,
          })),
        };
        const res = currentSale ? await salesApi.update(currentSale.id, payload) : await salesApi.create(payload);
        currentSale = res.data?.sale;
        const confRes = await salesApi.confirm(currentSale.id);
        currentSale = confRes.data?.sale;
      }

      if (paymentMode === 'immediate') {
        if (paymentMethod === 'chapa' && chapaTx) {
          await handleVerifyChapaPayment();
          return;
        }
        if (paymentMethod === 'telebirr' && telebirrTx) {
          await handleVerifyTelebirrPayment();
          return;
        }

        const paidAmount = parseFloat(paymentAmountPaid);
        if (isNaN(paidAmount) || paidAmount <= 0) {
          throw new Error('Please enter a valid payment amount greater than 0.');
        }

        const payRes = await paymentsApi.create({
          referenceType: 'sale',
          referenceId: currentSale.id,
          amount: paidAmount,
          paymentMethod: paymentMethod,
          notes: saleNotes || undefined,
        });

        // The sale is now completed atomically by paymentService
        const completedSaleRes = await salesApi.get(currentSale.id);
        setActiveSale(completedSaleRes.data?.sale);

        // Load receipt data
        const receiptRes = await salesApi.getReceipt(currentSale.id);
        setReceiptData(receiptRes.data?.receipt);
        setShowCheckoutModal(false);
        setShowReceiptModal(true);
        setSuccessMessage(`Sale ${currentSale.sale_number} completed and payment recorded!`);
      } else {
        // Customer Credit Sale
        if (!selectedCustomerId) {
          throw new Error('Customer credit sales require a registered customer.');
        }

        await receivablesApi.creditSale({
          saleId: currentSale.id,
          customerId: Number(selectedCustomerId),
          dueDate: creditDueDate || undefined,
          overrideReason: creditOverrideReason.trim() || undefined,
          notes: saleNotes || undefined,
        });

        const completedSaleRes = await salesApi.get(currentSale.id);
        setActiveSale(completedSaleRes.data?.sale);

        const receiptRes = await salesApi.getReceipt(currentSale.id);
        setReceiptData(receiptRes.data?.receipt);
        setShowCheckoutModal(false);
        setShowReceiptModal(true);
        setSuccessMessage(`Credit sale ${currentSale.sale_number} recorded in Accounts Receivable!`);
      }
    } catch (err) {
      setCheckoutError(err?.response?.data?.error?.message || err.message || 'Failed to complete checkout');
    } finally {
      setIsLoading(false);
    }
  }

  // Handle Cancel
  async function handleCancelSale() {
    if (!activeSale) {
      resetPos();
      setShowCancelDialog(false);
      return;
    }

    setIsLoading(true);
    try {
      await salesApi.cancel(activeSale.id, 'Cancelled by cashier');
      setSuccessMessage(`Sale ${activeSale.sale_number} cancelled.`);
      resetPos();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to cancel sale');
    } finally {
      setIsLoading(false);
      setShowCancelDialog(false);
    }
  }

  if (!canOperatePos) {
    return (
      <div className="max-w-xl mx-auto my-12 p-8 bg-white rounded-2xl border border-slate-200/90 text-center shadow-xs">
        <div className="w-12 h-12 mx-auto rounded-full bg-rose-50 text-rose-600 flex items-center justify-center font-bold text-xl mb-4 select-none">
          !
        </div>
        <h2 className="text-lg font-bold text-slate-900">POS Terminal Restricted</h2>
        <p className="text-sm text-slate-500 mt-2">
          Your active account does not have authorization to operate the Point of Sale terminal.
          POS operations require Cashier or Branch Manager permissions.
        </p>
        <div className="mt-6">
          <Link to="/dashboard" className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-sm shadow-xs transition">
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 -m-4 sm:-m-5 lg:-m-6 min-h-[calc(100vh-4rem)]">
      {/* Top Bar: Branch Selector, Status, Reset */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white border-b border-slate-200 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 font-bold text-lg flex-shrink-0">
            POS
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-800">Pharmacy Point of Sale</h1>
            <p className="text-xs text-slate-500">Fast barcode lookup, FEFO batch allocation & receipt</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2">
            <label htmlFor="pos-branch-select" className="text-xs font-medium text-slate-600 hidden sm:block">Branch:</label>
            <select
              id="pos-branch-select"
              value={selectedBranchId}
              onChange={(e) => {
                setSelectedBranchId(e.target.value);
                resetPos();
              }}
              className="px-2 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 max-w-[180px] sm:max-w-xs"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
              ))}
            </select>
          </div>

          {activeSale && (
            <div className="flex items-center gap-2 px-3 py-1 bg-slate-100 rounded-lg border border-slate-200">
              <span className="text-xs text-slate-500 font-mono">{activeSale.sale_number}</span>
              <StatusBadge status={activeSale.status} />
            </div>
          )}

          <button
            onClick={resetPos}
            type="button"
            className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
          >
            <span className="hidden sm:inline">New Sale (Esc)</span>
            <span className="sm:hidden">New Sale</span>
          </button>

          <button
            onClick={handleOpenShiftSummary}
            type="button"
            className="hidden sm:block px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition"
            title="View Daily Register Closing Summary"
          >
            Register Closing Summary
          </button>
        </div>
      </div>

      {/* Alert Messages */}
      {errorMessage && (
        <div className="mx-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-lg flex items-center justify-between">
          <span>{errorMessage}</span>
          <button onClick={() => setErrorMessage('')} className="text-rose-500 font-bold hover:text-rose-800 ml-2 flex-shrink-0">✕</button>
        </div>
      )}
      {successMessage && (
        <div className="mx-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm rounded-lg flex items-center justify-between">
          <span>{successMessage}</span>
          <button onClick={() => setSuccessMessage('')} className="text-emerald-500 font-bold hover:text-emerald-800 ml-2 flex-shrink-0">✕</button>
        </div>
      )}

      {/* Main 2-Column POS Layout */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-12 gap-0 xl:gap-4 overflow-hidden px-4 pb-4 xl:px-4">
        {/* Left Column: Product Search & Cart Lines */}
        <div className="xl:col-span-8 flex flex-col bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden min-h-[400px] xl:min-h-0 xl:h-full mb-4 xl:mb-0">
          {/* Barcode & Search Input Area */}
          <div className="p-4 border-b border-slate-200 bg-slate-50/50 relative">
            <div className="relative">
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Scan barcode or type medicine name / SKU..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchResults.length > 0) {
                    addToCart(searchResults[0]);
                  }
                }}
                className="w-full pl-10 pr-4 py-3 text-base bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
                autoFocus
              />
              <svg className="w-5 h-5 absolute left-3.5 top-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              {isSearching && (
                <span className="absolute right-3.5 top-3.5 text-xs text-slate-400 animate-pulse">Searching...</span>
              )}
            </div>

            {/* Product card grid — shown when search has results */}
            {searchResults.length > 0 && (
              <div className="absolute left-4 right-4 top-[4.5rem] bg-white border border-slate-200 rounded-2xl shadow-2xl z-20 overflow-hidden">
                <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-slate-100">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    {searchResults.length} result{searchResults.length !== 1 ? 's' : ''} found
                  </span>
                  <button
                    type="button"
                    onClick={() => setSearchResults([])}
                    className="text-slate-400 hover:text-slate-600 text-sm font-bold leading-none"
                  >
                    ✕
                  </button>
                </div>
                <div className="max-h-80 overflow-y-auto p-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {searchResults.map((item) => {
                    const isOutOfStock = item.availableQuantity <= 0;
                    const imgSrc = resolveProductImageUrl(item.image_url);
                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          if (isOutOfStock) {
                            setErrorMessage(`Cannot add "${item.name}": item is out of stock.`);
                          } else {
                            addToCart(item);
                            setSearchResults([]);
                            setSearchQuery('');
                          }
                        }}
                        className={`relative flex flex-col rounded-xl border transition cursor-pointer select-none ${
                          isOutOfStock
                            ? 'border-slate-200 bg-slate-50 opacity-55 cursor-not-allowed'
                            : 'border-slate-200 bg-white hover:border-emerald-400 hover:shadow-md hover:-translate-y-0.5'
                        }`}
                      >
                        {/* Product image / placeholder */}
                        <div className="flex items-center justify-center h-24 rounded-t-xl bg-slate-50 overflow-hidden border-b border-slate-100">
                          {imgSrc ? (
                            <img
                              src={imgSrc}
                              alt={item.name}
                              className="h-full w-full object-contain p-1"
                            />
                          ) : (
                            <ProductImagePlaceholder className="w-14 h-14 opacity-70" />
                          )}
                        </div>

                        {/* Rx badge */}
                        {item.prescription_classification === 'prescription' && (
                          <span className="absolute top-1.5 left-1.5 text-[9px] px-1.5 py-0.5 rounded-md bg-amber-500 text-white font-bold leading-none shadow">
                            Rx
                          </span>
                        )}

                        {/* Info */}
                        <div className="p-2 flex flex-col gap-0.5 flex-1">
                          <p className="text-xs font-semibold text-slate-800 leading-tight line-clamp-2">{item.name}</p>
                          {item.generic_name && (
                            <p className="text-[10px] text-slate-400 truncate">{item.generic_name}</p>
                          )}
                          <div className="mt-auto pt-1.5 flex items-center justify-between">
                            <span className="text-sm font-black text-emerald-600">
                              ETB {Number(item.selling_price).toFixed(2)}
                            </span>
                            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                              isOutOfStock
                                ? 'bg-rose-100 text-rose-600'
                                : item.availableQuantity <= 10
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}>
                              {isOutOfStock ? 'Out' : `${item.availableQuantity}`}
                            </span>
                          </div>
                        </div>

                        {/* Add overlay on hover */}
                        {!isOutOfStock && (
                          <div className="absolute inset-0 rounded-xl flex items-center justify-center opacity-0 hover:opacity-100 transition bg-emerald-600/10">
                            <span className="bg-emerald-600 text-white text-xs font-bold px-3 py-1 rounded-full shadow">
                              + Add
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Cart Table Area OR Quick-Pick Product Grid */}
          <div className="flex-1 overflow-y-auto">
            {cartItems.length === 0 ? (
              /* ── Quick-Pick Grid ─────────────────────────────────── */
              <div className="h-full flex flex-col">
                {/* Category filter tabs */}
                <div className="px-4 pt-3 pb-2 border-b border-slate-100 flex items-center gap-2 overflow-x-auto scrollbar-none flex-shrink-0">
                  {[
                    { key: 'all',     label: 'All' },
                    { key: 'otc',     label: 'OTC' },
                    { key: 'prescription', label: ' Rx' },
                    { key: 'instock', label: 'In Stock' },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveCategory(tab.key)}
                      className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                        activeCategory === tab.key
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                  <span className="ml-auto text-xs text-slate-400 flex-shrink-0">
                    {quickPickProducts.length} products
                  </span>
                </div>

                {/* Product cards */}
                <div className="flex-1 overflow-y-auto p-4">
                  {quickPickLoading ? (
                    <div className="flex items-center justify-center h-32">
                      <svg className="animate-spin w-6 h-6 text-emerald-500" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
                      </svg>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
                      {quickPickProducts
                        .filter((p) => {
                          if (activeCategory === 'otc') return p.prescription_classification === 'otc';
                          if (activeCategory === 'prescription') return p.prescription_classification === 'prescription';
                          if (activeCategory === 'instock') return p.availableQuantity > 0;
                          return true;
                        })
                        .map((product) => {
                          const isOut = product.availableQuantity <= 0;
                          const imgSrc = resolveProductImageUrl(product.image_url);
                          const isInCart = cartItems.some((c) => c.product.id === product.id);
                          return (
                            <div
                              key={product.id}
                              onClick={() => {
                                if (!isOut) {
                                  addToCart(product);
                                } else {
                                  setErrorMessage(`"${product.name}" is out of stock.`);
                                }
                              }}
                              className={`relative flex flex-col rounded-xl border transition-all cursor-pointer select-none group ${
                                isOut
                                  ? 'border-slate-200 bg-slate-50 opacity-50 cursor-not-allowed'
                                  : isInCart
                                  ? 'border-emerald-400 bg-emerald-50 shadow-sm ring-1 ring-emerald-300'
                                  : 'border-slate-200 bg-white hover:border-emerald-400 hover:shadow-md hover:-translate-y-0.5'
                              }`}
                            >
                              {/* Image */}
                              <div className="flex items-center justify-center h-24 bg-slate-50 rounded-t-xl overflow-hidden border-b border-slate-100">
                                {imgSrc ? (
                                  <img src={imgSrc} alt={product.name} className="h-full w-full object-contain p-1.5" />
                                ) : (
                                  <ProductImagePlaceholder className="w-14 h-14 opacity-60" />
                                )}
                              </div>

                              {/* Badges */}
                              {product.prescription_classification === 'prescription' && (
                                <span className="absolute top-1.5 left-1.5 text-[9px] px-1.5 py-0.5 rounded bg-amber-500 text-white font-bold shadow leading-none">Rx</span>
                              )}
                              {isInCart && (
                                <span className="absolute top-1.5 right-1.5 w-4 h-4 bg-emerald-500 rounded-full flex items-center justify-center">
                                  <svg className="w-2.5 h-2.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7"/>
                                  </svg>
                                </span>
                              )}

                              {/* Info */}
                              <div className="p-2 flex flex-col gap-0.5 flex-1">
                                <p className="text-xs font-semibold text-slate-800 leading-tight line-clamp-2 min-h-[2.5rem]">
                                  {product.name}
                                </p>
                                {product.generic_name && (
                                  <p className="text-[10px] text-slate-400 truncate">{product.generic_name}</p>
                                )}
                                <div className="mt-auto pt-1.5 flex items-center justify-between gap-1">
                                  <span className="text-sm font-black text-emerald-600 leading-none">
                                    ETB {Number(product.selling_price).toFixed(2)}
                                  </span>
                                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none ${
                                    isOut
                                      ? 'bg-rose-100 text-rose-600'
                                      : product.availableQuantity <= 15
                                      ? 'bg-amber-100 text-amber-700'
                                      : 'bg-emerald-100 text-emerald-700'
                                  }`}>
                                    {isOut ? 'Out' : product.availableQuantity}
                                  </span>
                                </div>
                              </div>

                              {/* Hover add overlay */}
                              {!isOut && !isInCart && (
                                <div className="absolute inset-0 rounded-xl flex items-end justify-center pb-2 opacity-0 group-hover:opacity-100 transition pointer-events-none">
                                  <span className="bg-emerald-600 text-white text-xs font-bold px-4 py-1 rounded-full shadow-lg">
                                    + Add to Cart
                                  </span>
                                </div>
                              )}
                              {/* Already in cart: tap to add more */}
                              {!isOut && isInCart && (
                                <div className="absolute inset-0 rounded-xl flex items-end justify-center pb-2 opacity-0 group-hover:opacity-100 transition pointer-events-none">
                                  <span className="bg-emerald-700 text-white text-xs font-bold px-4 py-1 rounded-full shadow-lg">
                                    + Add More
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-4">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2 px-3">Medicine</th>
                    <th className="py-2 px-3 w-36">Quantity</th>
                    <th className="py-2 px-3 w-28 text-right">Unit Price</th>
                    <th className="py-2 px-3 w-28 text-right">Discount</th>
                    <th className="py-2 px-3 w-28 text-right">Total</th>
                    <th className="py-2 px-2 w-10 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {cartItems.map((item, idx) => (
                    <tr key={item.product.id} className="hover:bg-slate-50/50">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          {/* Product thumbnail */}
                          <div className="w-9 h-9 rounded-lg border border-slate-100 bg-slate-50 flex items-center justify-center overflow-hidden flex-shrink-0">
                            {item.product.image_url ? (
                              <img
                                src={resolveProductImageUrl(item.product.image_url)}
                                alt={item.product.name}
                                className="w-full h-full object-contain p-0.5"
                              />
                            ) : (
                              <ProductImagePlaceholder className="w-6 h-6 opacity-60" />
                            )}
                          </div>
                          <div>
                            <div className="font-medium text-slate-800">{item.product.name}</div>
                            <div className="text-xs text-slate-400 flex items-center gap-2">
                              <span>{item.product.code}</span>
                              <span className="text-emerald-600">Avail: {item.product.availableQuantity}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateQuantity(idx, item.quantity - 1)}
                            className="w-7 h-7 rounded border border-slate-300 flex items-center justify-center font-bold text-slate-600 hover:bg-slate-100"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min="1"
                            max={item.product.availableQuantity}
                            value={item.quantity}
                            onChange={(e) => updateQuantity(idx, e.target.value)}
                            className="w-14 text-center py-1 text-sm border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-emerald-500 font-semibold"
                          />
                          <button
                            type="button"
                            onClick={() => updateQuantity(idx, item.quantity + 1)}
                            className="w-7 h-7 rounded border border-slate-300 flex items-center justify-center font-bold text-slate-600 hover:bg-slate-100"
                          >
                            +
                          </button>
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono text-slate-700">
                        {item.unitPrice.toFixed(2)}
                      </td>

                      <td className="py-3 px-3 text-right">
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={item.discountAmount}
                          onChange={(e) => updateLineDiscount(idx, e.target.value)}
                          className="w-20 text-right py-1 px-1.5 text-xs border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                        />
                      </td>

                      <td className="py-3 px-3 text-right font-bold text-slate-900 font-mono">
                        {item.lineTotal.toFixed(2)}
                      </td>

                      <td className="py-3 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeFromCart(idx)}
                          className="text-slate-400 hover:text-rose-600 text-base"
                          title="Remove item"
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Customer & Checkout Summary */}
        <div className="xl:col-span-4 flex flex-col gap-4">
          {/* Customer Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <label htmlFor="pos-customer-select" className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-2">
              Customer
            </label>
            <select
              id="pos-customer-select"
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Walk-in Customer (Anonymous)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.telephone ? `(${c.telephone})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Sale Notes Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <label htmlFor="pos-notes-input" className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-2">
              Sale Notes / Dispense Remarks
            </label>
            <input
              id="pos-notes-input"
              type="text"
              placeholder="Optional sale notes..."
              value={saleNotes}
              onChange={(e) => setSaleNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Totals & Payment Summary Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex-1 flex flex-col justify-between">
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-800 border-b border-slate-100 pb-2">
                Order Summary
              </h2>

              <div className="flex justify-between text-sm text-slate-600">
                <span>Items Count:</span>
                <span className="font-semibold text-slate-800">{cartItems.reduce((acc, i) => acc + i.quantity, 0)} units</span>
              </div>

              <div className="flex justify-between text-sm text-slate-600">
                <span>Subtotal:</span>
                <span className="font-mono font-medium">ETB {subtotal.toFixed(2)}</span>
              </div>

              <div className="flex items-center justify-between text-sm text-slate-600">
                <div className="flex items-center gap-1.5">
                  <span>Order Discount:</span>
                  {isHighDiscount && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold" title=">15% requires manager authorization">
                      Manager Auth
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-slate-400">ETB</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-20 text-right py-1 px-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                  />
                </div>
              </div>

              {overallDiscount > 0 && (
                <div className="flex justify-between text-xs text-emerald-600 font-medium">
                  <span>Total Discount Applied:</span>
                  <span>- ETB {overallDiscount.toFixed(2)} ({discountPercent.toFixed(1)}%)</span>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex justify-between items-baseline">
                <span className="text-base font-bold text-slate-900">Total Payable:</span>
                <span className="text-2xl font-black text-emerald-600 font-mono">
                  ETB {finalTotal.toFixed(2)}
                </span>
              </div>
            </div>

            {/* POS Primary Action Buttons */}
            <div className="space-y-2 pt-4">
              <button
                type="button"
                onClick={handleCompleteSale}
                disabled={isLoading || cartItems.length === 0}
                className="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl shadow-xs transition flex items-center justify-center gap-2 text-base"
              >
                <span>Complete Sale & Dispense</span>
              </button>

              <button
                type="button"
                onClick={openCheckoutModal}
                disabled={isLoading || cartItems.length === 0}
                className="w-full py-2.5 px-4 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 disabled:opacity-50 font-semibold rounded-xl shadow-xs transition flex items-center justify-center gap-2 text-sm"
              >
                <span>Payment & Customer Credit</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={isLoading || cartItems.length === 0}
                  className="py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs rounded-lg transition"
                >
                  Save Draft
                </button>

                <button
                  type="button"
                  onClick={handlePaymentPending}
                  disabled={isLoading || cartItems.length === 0}
                  className="py-2 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-medium text-xs rounded-lg transition"
                >
                  Pending Payment
                </button>
              </div>

              {cartItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowCancelDialog(true)}
                  className="w-full py-1.5 text-xs text-rose-600 hover:text-rose-800 font-medium"
                >
                  Cancel Sale
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Dialog for Cancel */}
      {showCancelDialog && (
        <ConfirmationDialog
          isOpen={showCancelDialog}
          title="Cancel Sale"
          message="Are you sure you want to cancel the current sale? All cart items will be cleared."
          confirmLabel="Cancel Sale"
          onConfirm={handleCancelSale}
          onCancel={() => setShowCancelDialog(false)}
        />
      )}

      {/* Task 13: Checkout Payment & Settlement Modal */}
      {showCheckoutModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-4 max-h-[95vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h3 className="font-bold text-lg text-slate-900">Payment & Settlement</h3>
                <p className="text-xs text-slate-500">
                  Select payment method or authorized customer credit.
                </p>
              </div>
              <button
                onClick={() => setShowCheckoutModal(false)}
                className="text-slate-400 hover:text-slate-600 text-xl font-bold"
              >
                &times;
              </button>
            </div>

            {/* Total Payable Banner */}
            <div className="bg-slate-50 p-4 rounded-xl flex justify-between items-center">
              <span className="text-sm font-semibold text-slate-600">Total Payable Amount:</span>
              <span className="text-2xl font-black text-emerald-600 font-mono">
                {finalTotal.toFixed(2)} ETB
              </span>
            </div>

            {checkoutError && (
              <div className="p-3 bg-red-50 text-red-700 border border-red-200 rounded-lg text-xs">
                {checkoutError}
              </div>
            )}

            {/* Settlement Type Selector */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setPaymentMode('immediate')}
                className={`py-2 text-xs font-bold rounded-md transition ${
                  paymentMode === 'immediate'
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Immediate Payment
              </button>
              <button
                type="button"
                onClick={() => setPaymentMode('credit')}
                className={`py-2 text-xs font-bold rounded-md transition ${
                  paymentMode === 'credit'
                    ? 'bg-white text-purple-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Customer Credit (A/R)
              </button>
            </div>

            {/* Mode 1: Immediate Payment Form */}
            {paymentMode === 'immediate' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="cash">Cash</option>
                    <option value="card">Debit / Credit Card</option>
                    <option value="bank_transfer">Bank Transfer (Manual)</option>
                    <option value="mobile_money">Mobile Money (CBEBirr / Other)</option>
                    <option value="chapa">Chapa Gateway (Online / Telebirr / Cards)</option>
                    <option value="telebirr">Telebirr Gateway (Direct Ethio Telecom)</option>
                  </select>
                </div>

                {/* Chapa Payment Integration UI */}
                {paymentMethod === 'chapa' && (
                  <div className="p-3.5 bg-gradient-to-br from-emerald-50 via-teal-50 to-emerald-100/40 border border-emerald-200 rounded-xl space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-600 text-white font-black text-xs shadow-xs">
                          CP
                        </span>
                        <div>
                          <span className="text-xs font-bold text-slate-800 block">Chapa Payment Gateway</span>
                          <span className="text-[10px] text-slate-500">Telebirr • CBEBirr • Awash • Visa/Mastercard</span>
                        </div>
                      </div>
                      <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-emerald-200/80 text-emerald-800">
                        Secure Live Checkout
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-0.5">Customer Email</label>
                        <input
                          type="email"
                          value={chapaEmail}
                          onChange={(e) => setChapaEmail(e.target.value)}
                          placeholder="customer@email.com"
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-0.5">Phone Number</label>
                        <input
                          type="tel"
                          value={chapaPhone}
                          onChange={(e) => setChapaPhone(e.target.value)}
                          placeholder="0911223344"
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>

                    {chapaTx ? (
                      <div className="bg-white p-3 rounded-lg border border-emerald-300 space-y-2">
                        <div className="flex justify-between items-center text-xs">
                          <span className="text-slate-500">Transaction Ref:</span>
                          <span className="font-mono font-bold text-slate-800 text-[11px]">{chapaTx.txRef}</span>
                        </div>
                        <p className="text-[11px] text-slate-600">
                          Chapa checkout window opened. Customer can complete via Telebirr or Card on their device.
                        </p>
                        <div className="flex items-center gap-2 pt-1">
                          {chapaTx.checkoutUrl && (
                            <a
                              href={chapaTx.checkoutUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-blue-600 hover:text-blue-800 underline font-medium"
                            >
                              Re-open Checkout Link ↗
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => handleVerifyChapaPayment()}
                            disabled={chapaVerifying}
                            className="ml-auto px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs"
                          >
                            {chapaVerifying ? 'Checking Status...' : 'Verify Payment Now'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={handleInitializeChapa}
                          disabled={chapaLoading}
                          className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs transition flex items-center justify-center gap-2 shadow-xs"
                        >
                          {chapaLoading ? 'Initializing Gateway...' : 'Pay with Chapa (Open Secure Window)'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Telebirr Direct Payment Integration UI */}
                {paymentMethod === 'telebirr' && (
                  <div className="p-3.5 bg-gradient-to-br from-blue-50 via-cyan-50 to-blue-100/50 border border-blue-200 rounded-xl space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#005cb9] text-white font-black text-xs shadow-xs">
                          tb
                        </span>
                        <div>
                          <span className="text-xs font-bold text-slate-800 block">Telebirr SuperApp Gateway</span>
                          <span className="text-[10px] text-slate-500">Ethio Telecom Mobile Money • H5 PayGate</span>
                        </div>
                      </div>
                      <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                        Official Gateway
                      </span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-0.5">Customer Mobile Number</label>
                      <input
                        type="tel"
                        value={telebirrPhone}
                        onChange={(e) => setTelebirrPhone(e.target.value)}
                        placeholder="0911223344"
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    {telebirrTx ? (
                      <div className="bg-white p-3 rounded-lg border border-blue-300 space-y-2">
                        <div className="flex justify-between items-center text-xs">
                          <span className="text-slate-500">Order ID:</span>
                          <span className="font-mono font-bold text-slate-800 text-[11px]">{telebirrTx.merchOrderId}</span>
                        </div>
                        {telebirrTx.prepayId && (
                          <div className="flex justify-between items-center text-xs">
                            <span className="text-slate-500">Prepay ID:</span>
                            <span className="font-mono text-slate-600 text-[10px]">{telebirrTx.prepayId}</span>
                          </div>
                        )}
                        <p className="text-[11px] text-slate-600">
                          Telebirr checkout window opened. Customer can complete payment in Telebirr app or USSD.
                        </p>
                        <div className="flex items-center gap-2 pt-1">
                          {telebirrTx.checkoutUrl && (
                            <a
                              href={telebirrTx.checkoutUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-blue-600 hover:text-blue-800 underline font-medium"
                            >
                              Re-open Checkout Link ↗
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => handleVerifyTelebirrPayment()}
                            disabled={telebirrVerifying}
                            className="ml-auto px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs"
                          >
                            {telebirrVerifying ? 'Checking Status...' : 'Verify Payment Now'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={handleInitializeTelebirr}
                          disabled={telebirrLoading}
                          className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-xs transition flex items-center justify-center gap-2 shadow-xs"
                        >
                          {telebirrLoading ? 'Connecting to Ethio Telecom...' : 'Pay with Telebirr (Open PayGate)'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Amount Tendered / Paid (ETB)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={paymentAmountPaid}
                    onChange={(e) => setPaymentAmountPaid(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500 font-mono font-bold"
                  />

                  {/* ── Change-due calculator ── */}
                  {(() => {
                    const tendered = Number(paymentAmountPaid) || 0;
                    const change   = tendered - finalTotal;
                    if (tendered <= 0) return null;
                    if (change > 0) return (
                      <div className="mt-2 flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5">
                        <span className="text-xs font-semibold text-emerald-700">Change Due</span>
                        <span className="text-2xl font-black text-emerald-700 font-mono tracking-tight">
                          ETB {change.toFixed(2)}
                        </span>
                      </div>
                    );
                    if (change === 0) return (
                      <div className="mt-2 flex items-center justify-between bg-blue-50 border border-blue-200 rounded-xl px-4 py-2">
                        <span className="text-xs font-semibold text-blue-700">Exact Amount</span>
                        <span className="text-sm font-black text-blue-700">✓ No change required</span>
                      </div>
                    );
                    // change < 0 — partial payment
                    return (
                      <p className="text-[11px] text-amber-600 mt-1 font-medium">
                        Partial payment — <strong>ETB {Math.abs(change).toFixed(2)}</strong> will remain outstanding on account.
                      </p>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* Mode 2: Customer Credit Form */}
            {paymentMode === 'credit' && (
              <div className="space-y-3">
                {!selectedCustomerId ? (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                    <strong>Notice:</strong> Customer credit requires selecting a registered customer from
                    the Customer dropdown on the POS sidebar. Walk-in credit is not permitted.
                  </div>
                ) : (
                  <>
                    {/* Customer Credit Profile Status */}
                    {loadingCreditSummary ? (
                      <div className="text-xs text-slate-400">Loading customer credit summary...</div>
                    ) : customerCreditSummary ? (
                      <div className="p-3 bg-purple-50/50 border border-purple-200 rounded-lg text-xs space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-600">Credit Limit:</span>
                          <span className="font-semibold text-slate-800">
                            {Number(customerCreditSummary.creditLimit || 0).toFixed(2)} ETB
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">Current Outstanding:</span>
                          <span className="font-semibold text-rose-600">
                            {Number(customerCreditSummary.currentBalance || 0).toFixed(2)} ETB
                          </span>
                        </div>
                        <div className="flex justify-between pt-1 border-t border-purple-200">
                          <span className="font-bold text-slate-700">Available Credit:</span>
                          <span
                            className={`font-black ${
                              Number(customerCreditSummary.availableCredit || 0) >= finalTotal
                                ? 'text-emerald-700'
                                : 'text-rose-700'
                            }`}
                          >
                            {Number(customerCreditSummary.availableCredit || 0).toFixed(2)} ETB
                          </span>
                        </div>

                        {finalTotal > customerCreditSummary.availableCredit && (
                          <div className="pt-1 text-[11px] text-rose-600 font-medium">
                            Warning: Sale total exceeds customer available credit limit! Manager override
                            authorization is required.
                          </div>
                        )}
                      </div>
                    ) : null}

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Payment Due Date (Optional)
                      </label>
                      <input
                        type="date"
                        value={creditDueDate}
                        onChange={(e) => setCreditDueDate(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    {customerCreditSummary &&
                      finalTotal > customerCreditSummary.availableCredit && (
                        <div>
                          <label className="block text-xs font-semibold text-rose-700 mb-1">
                            Credit Override Reason (Requires credit_sale.authorize permission)
                          </label>
                          <textarea
                            rows="2"
                            value={creditOverrideReason}
                            onChange={(e) => setCreditOverrideReason(e.target.value)}
                            placeholder="Reason for authorizing credit limit excess..."
                            className="w-full border border-rose-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-rose-500"
                            required
                          />
                        </div>
                      )}
                  </>
                )}
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setShowCheckoutModal(false)}
                className="px-4 py-2 border border-slate-300 rounded-lg text-sm text-slate-600 hover:bg-slate-100"
              >
                Back to POS
              </button>
              <button
                type="button"
                onClick={handleExecuteCheckout}
                disabled={isLoading || (paymentMode === 'credit' && !selectedCustomerId)}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-sm font-semibold shadow-xs transition"
              >
                {isLoading ? 'Processing...' : 'Confirm & Complete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Itemized Receipt Modal */}
      {showReceiptModal && receiptData && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 print:bg-transparent print:inset-auto print:p-0 print:block">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 flex flex-col max-h-[90vh] print:shadow-none print:rounded-none print:max-h-none print:max-w-none print:w-full print:p-4 receipt-printable">
            <div className="border-b border-dashed border-slate-300 pb-4 text-center">
              <h3 className="font-black text-xl text-slate-800 tracking-wide">ETHIOCODES PHARMACY</h3>
              <p className="text-xs text-slate-500 mt-1">{receiptData.branch.name} • {receiptData.branch.code}</p>
              <p className="text-xs text-slate-400 mt-0.5 font-mono">Receipt #{receiptData.saleNumber}</p>
              <p className="text-xs text-slate-400">{new Date(receiptData.saleDate).toLocaleString()}</p>
            </div>

            <div className="py-3 text-xs text-slate-600 border-b border-dashed border-slate-300 flex justify-between">
              <div>
                <span>Cashier: <strong>{receiptData.cashier.name}</strong></span>
              </div>
              <div>
                <span>Customer: <strong>{receiptData.customer.name}</strong></span>
              </div>
            </div>

            {/* Receipt Line Items */}
            <div className="flex-1 overflow-y-auto py-3 space-y-2 text-xs print:overflow-visible">
              {receiptData.lines.map((line, idx) => (
                <div key={idx} className="border-b border-slate-100 pb-1.5">
                  <div className="flex justify-between font-medium text-slate-800">
                    <span>{line.productName}</span>
                    <span className="font-mono">ETB {Number(line.lineTotal || 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-500 text-[11px]">
                    <span>{line.quantity} {line.unitName} @ ETB {Number(line.unitPrice || 0).toFixed(2)}</span>
                    {Number(line.discountAmount || 0) > 0 && <span className="text-emerald-600">Disc: -{Number(line.discountAmount || 0).toFixed(2)}</span>}
                  </div>
                  {line.batches?.length > 0 && (
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Batches: {line.batches.map((b) => `${b.batchNumber} (Exp: ${new Date(b.expiryDate).toLocaleDateString()})`).join(', ')}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Receipt Totals */}
            <div className="border-t border-dashed border-slate-300 pt-3 space-y-1 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal:</span>
                <span className="font-mono">ETB {Number(receiptData.subtotal || 0).toFixed(2)}</span>
              </div>
              {Number(receiptData.discountAmount || 0) > 0 && (
                <div className="flex justify-between text-emerald-600 font-medium">
                  <span>Discount:</span>
                  <span className="font-mono">- ETB {Number(receiptData.discountAmount || 0).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-slate-900 pt-1 border-t border-slate-200">
                <span>TOTAL PAID:</span>
                <span className="font-mono text-emerald-600">ETB {Number(receiptData.totalAmount || 0).toFixed(2)}</span>
              </div>
              <div className="text-center pt-3 text-[11px] text-slate-400">
                Thank you for your visit. Keep receipt for returns/warranty.
              </div>
            </div>

            {/* Close / Print actions — hidden when printing */}
            <div className="mt-4 pt-3 border-t border-slate-200 flex gap-2 print:hidden">
              <button
                type="button"
                onClick={() => {
                  window.print();
                }}
                className="flex-1 py-2 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-xl transition"
              >
                🖨️ Print Receipt
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowReceiptModal(false);
                  resetPos();
                }}
                className="flex-1 py-2 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm rounded-xl shadow-xs transition"
              >
                Done / Next Sale
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Daily Register / Shift Summary Modal (Z-Report) */}
      {showShiftModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full p-6 flex flex-col max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex justify-between items-start border-b border-dashed border-slate-300 pb-3 text-center w-full">
              <div className="w-full text-center">
                <h3 className="font-black text-xl text-slate-900 tracking-wide">ETHIOCODES PHARMACY</h3>
                <p className="text-xs text-slate-500 font-semibold uppercase mt-0.5 tracking-wider">
                  Daily Register Closing • Shift Z-Report
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {shiftData?.branchName || 'Branch'} • {shiftData?.date || new Date().toDateString()}
                </p>
                <p className="text-[11px] text-slate-400">Cashier: <strong>{shiftData?.cashierName || user?.name}</strong></p>
              </div>
            </div>

            {shiftSummaryLoading ? (
              <div className="py-12 text-center text-xs text-slate-500">
                <div className="animate-spin h-6 w-6 border-2 border-blue-600 border-t-transparent rounded-full mx-auto mb-2"></div>
                Aggregating daily register transactions...
              </div>
            ) : shiftData ? (
              <div className="space-y-4 text-xs">
                {/* Gross Summary KPI Cards */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 text-center">
                    <span className="text-[11px] text-slate-500 block">Total Completed Sales</span>
                    <span className="text-xl font-black text-slate-900 font-mono mt-0.5 block">
                      {shiftData.completedCount}
                    </span>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-center">
                    <span className="text-[11px] text-emerald-700 block font-medium">Gross Revenue Today</span>
                    <span className="text-xl font-black text-emerald-700 font-mono mt-0.5 block">
                      ETB {Number(shiftData.totalSalesAmount || 0).toFixed(2)}
                    </span>
                  </div>
                </div>

                {/* Collections by Payment Method */}
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2">
                  <span className="font-bold text-slate-800 text-xs block border-b border-slate-100 pb-1.5">
                    Tendered Collections Breakdown
                  </span>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between items-center py-0.5">
                      <span className="text-slate-600">Cash in Drawer:</span>
                      <span className="font-mono font-bold text-slate-800">
                        ETB {Number(shiftData.cashTotal || 0).toFixed(2)}
                      </span>
                    </div>

                    <div className="flex justify-between items-center py-0.5">
                      <span className="text-slate-600">Chapa (Telebirr / CBE / Cards):</span>
                      <span className="font-mono font-bold text-emerald-600">
                        ETB {Number(shiftData.chapaTotal || 0).toFixed(2)}
                      </span>
                    </div>

                    <div className="flex justify-between items-center py-0.5">
                      <span className="text-slate-600">POS Debit / Credit Cards:</span>
                      <span className="font-mono font-bold text-slate-800">
                        ETB {Number(shiftData.cardTotal || 0).toFixed(2)}
                      </span>
                    </div>

                    <div className="flex justify-between items-center pt-2 border-t border-dashed border-slate-200 font-bold text-slate-900 text-sm">
                      <span>Total Tendered:</span>
                      <span className="font-mono text-emerald-600">
                        ETB {Number(shiftData.totalCollected || 0).toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Recent Shift Transactions */}
                {shiftData.sales?.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="font-bold text-slate-700 text-xs block">
                      Today's Completed Sales Register ({shiftData.sales.length})
                    </span>
                    <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                      {shiftData.sales.map((s) => (
                        <div key={s.id} className="p-2 bg-slate-50 border border-slate-100 rounded-lg flex justify-between items-center text-[11px]">
                          <span className="font-mono font-medium text-slate-700">{s.sale_number}</span>
                          <span className="text-slate-500">{new Date(s.sale_date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          <span className="font-mono font-bold text-slate-900">ETB {Number(s.total_amount).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            {/* Actions */}
            <div className="pt-3 border-t border-slate-200 flex gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition"
              >
                Print Register Report
              </button>
              <button
                type="button"
                onClick={() => setShowShiftModal(false)}
                className="flex-1 py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-xl transition"
              >
                Close Summary
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
