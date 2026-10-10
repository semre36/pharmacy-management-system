import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { AuthContext } from '../features/auth/AuthContext.jsx';
import { purchaseOrdersApi } from '../features/procurement/api.js';
import PurchaseOrdersPage from '../pages/PurchaseOrdersPage.jsx';
import PurchaseOrderDetailPage from '../pages/PurchaseOrderDetailPage.jsx';

vi.mock('../features/procurement/api.js', () => ({
  purchaseOrdersApi: {
    list: vi.fn().mockResolvedValue({
      data: {
        items: [
          { id: 1, organization_id: 1, branch_id: 1, supplier_id: 1, po_number: 'PO-1-20261008-1234', order_date: '2026-10-08T00:00:00Z', expected_delivery_date: null, status: 'draft', currency: 'ETB', total_amount: 100, supplier_name: 'MedSupply', branch_name: 'Piassa' },
        ],
        total: 1,
      },
    }),
    get: vi.fn().mockResolvedValue({
      data: {
        purchaseOrder: {
          id: 1,
          po_number: 'PO-1-20261008-1234',
          organization_id: 1,
          branch_id: 1,
          branch_name: 'Main Branch',
          supplier_id: 1,
          supplier_name: 'PharmaCore Ltd',
          status: 'draft',
          order_date: '2026-10-10T00:00:00Z',
          expected_delivery_date: '2026-10-15T00:00:00Z',
          currency: 'ETB',
          total_amount: 500,
          notes: 'Urgent antibiotics stock order',
          lines: [
            { id: 101, product_name: 'Amoxicillin 500mg', unit_name: 'Box', ordered_quantity: 10, unit_price: 50, line_total: 500 },
          ],
        },
      },
    }),
    create: vi.fn(),
    update: vi.fn(),
    submit: vi.fn(),
    approve: vi.fn(),
    reject: vi.fn(),
    cancel: vi.fn(),
  },
}));

vi.mock('../features/partners/api.js', () => ({
  suppliersApi: { list: vi.fn().mockResolvedValue({ data: { items: [{ id: 1, name: 'PharmaCore Ltd' }], total: 1 } }) },
  customersApi: { list: vi.fn().mockResolvedValue({ data: { items: [], total: 0 } }) },
}));

vi.mock('../features/products/api.js', () => ({
  productsApi: { list: vi.fn().mockResolvedValue({ data: { items: [{ id: 10, name: 'Amoxicillin 500mg' }], total: 1 } }) },
}));

vi.mock('../pages/productMasterApis.js', () => ({
  unitsApi: { list: vi.fn().mockResolvedValue({ data: { items: [{ id: 1, name: 'Box' }], total: 1 } }) },
}));

vi.mock('../features/organizations/api.js', () => ({
  organizationsApi: { list: vi.fn().mockResolvedValue({ data: { organizations: [], total: 0 } }) },
  branchesApi: { list: vi.fn().mockResolvedValue({ data: { branches: [{ id: 1, name: 'Main Branch' }], total: 1 } }) },
  warehousesApi: { list: vi.fn().mockResolvedValue({ data: { warehouses: [], total: 0 } }) },
}));

beforeEach(() => {
  purchaseOrdersApi.list.mockResolvedValue({
    data: {
      items: [
        { id: 1, organization_id: 1, branch_id: 1, supplier_id: 1, po_number: 'PO-1-20261008-1234', order_date: '2026-10-08T00:00:00Z', expected_delivery_date: null, status: 'draft', currency: 'ETB', total_amount: 100, supplier_name: 'MedSupply', branch_name: 'Piassa' },
      ],
      total: 1,
    },
  });
});

test('purchase orders page renders API rows and gates New button', async () => {
  render(
    <AuthContext.Provider value={{ status: 'authenticated', user: { permissions: ['purchase_order.view', 'purchase_order.create'] } }}>
      <MemoryRouter>
        <PurchaseOrdersPage />
      </MemoryRouter>
    </AuthContext.Provider>,
  );

  expect(await screen.findByText('PO-1-20261008-1234')).toBeInTheDocument();
  expect(screen.getByText('MedSupply')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /New Purchase Order/i })).toBeInTheDocument();
});

test('clicking New Purchase Order opens the modal dialog and can be cancelled', async () => {
  render(
    <AuthContext.Provider value={{ status: 'authenticated', user: { permissions: ['purchase_order.view', 'purchase_order.create'] } }}>
      <MemoryRouter>
        <PurchaseOrdersPage />
      </MemoryRouter>
    </AuthContext.Provider>,
  );

  const newBtn = await screen.findByRole('button', { name: /New Purchase Order/i });
  fireEvent.click(newBtn);

  expect(screen.getByRole('heading', { name: /Create Purchase Order/i })).toBeInTheDocument();
  expect(screen.getByText(/Order Line Items/i)).toBeInTheDocument();

  // Clicking cancel closes the modal
  const cancelBtn = screen.getByRole('button', { name: /Cancel/i });
  fireEvent.click(cancelBtn);

  expect(screen.queryByRole('heading', { name: /Create Purchase Order/i })).not.toBeInTheDocument();
});

test('purchase orders page hides New button for view-only users', async () => {
  purchaseOrdersApi.list.mockResolvedValue({ data: { items: [], total: 0 } });

  render(
    <AuthContext.Provider value={{ status: 'authenticated', user: { permissions: ['purchase_order.view'] } }}>
      <MemoryRouter>
        <PurchaseOrdersPage />
      </MemoryRouter>
    </AuthContext.Provider>,
  );

  expect(await screen.findByText('No purchase orders found.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /New Purchase Order/i })).not.toBeInTheDocument();
});

test('purchase order detail page renders header, lines, and lifecycle action buttons', async () => {
  render(
    <AuthContext.Provider
      value={{
        status: 'authenticated',
        user: { permissions: ['purchase_order.view', 'purchase_order.submit', 'purchase_order.cancel'] },
      }}
    >
      <MemoryRouter initialEntries={['/procurement/purchase-orders/1']}>
        <Routes>
          <Route path="/procurement/purchase-orders/:id" element={<PurchaseOrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );

  expect(await screen.findByRole('heading', { name: /PO-1-20261008-1234/i })).toBeInTheDocument();
  expect((await screen.findAllByText('PharmaCore Ltd')).length).toBeGreaterThanOrEqual(1);
  expect(screen.getByText('Amoxicillin 500mg')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Submit for Approval/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Cancel Order/i })).toBeInTheDocument();
});

