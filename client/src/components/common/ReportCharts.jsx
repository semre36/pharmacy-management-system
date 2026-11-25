/**
 * Reusable chart components for the Reports page.
 * Built on Recharts v3. Designed to match the app's visual language:
 * slate/indigo palette, rounded containers, responsive.
 */
import {
  ResponsiveContainer,
  BarChart, Bar,
  LineChart, Line,
  AreaChart, Area,
  PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid,
  Tooltip, Legend,
} from 'recharts';

/* ─── Shared palette ──────────────────────────────────────────────────────── */
export const COLORS = {
  blue:    '#3b82f6',
  indigo:  '#6366f1',
  emerald: '#10b981',
  amber:   '#f59e0b',
  rose:    '#f43f5e',
  slate:   '#64748b',
  violet:  '#8b5cf6',
  cyan:    '#06b6d4',
};

const PIE_PALETTE = [
  COLORS.blue, COLORS.emerald, COLORS.amber,
  COLORS.rose, COLORS.violet, COLORS.cyan, COLORS.indigo,
];

/* ─── Shared tooltip ─────────────────────────────────────────────────────── */
function ChartTooltip({ active, payload, label, formatter }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-lg px-3 py-2 text-xs space-y-1">
      {label !== undefined && (
        <p className="font-bold text-slate-800 mb-1">{label}</p>
      )}
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: p.color }} />
          <span className="text-slate-600">{p.name}:</span>
          <span className="font-semibold text-slate-900">
            {formatter ? formatter(p.value, p.name) : p.value}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ─── Chart card wrapper ─────────────────────────────────────────────────── */
export function ChartCard({ title, subtitle, children, className = '' }) {
  return (
    <div className={`bg-white rounded-xl border border-slate-200/80 p-5 shadow-sm ${className}`}>
      {title && (
        <div className="mb-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">{title}</h3>
          {subtitle && <p className="text-[11px] text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
      )}
      {children}
    </div>
  );
}

/* ─── 1. Sales Bar Chart ──────────────────────────────────────────────────── */
/**
 * @param {Array} data  — [{ month:'Jan', revenue:1200, discount:100 }, ...]
 * @param {Function} formatCurrency
 */
export function SalesBarChart({ data = [], formatCurrency }) {
  if (!data.length) return <EmptyChartState />;
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 4, right: 8, left: 8, bottom: 4 }} barCategoryGap="30%">
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
        <YAxis
          tick={{ fontSize: 11, fill: '#94a3b8' }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v) => formatCurrency ? formatCurrency(v).split(' ')[0] : v}
        />
        <Tooltip
          content={(props) => (
            <ChartTooltip
              {...props}
              formatter={(v, name) => formatCurrency ? formatCurrency(v) : v}
            />
          )}
        />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
        <Bar dataKey="revenue" name="Net Revenue" fill={COLORS.blue} radius={[4, 4, 0, 0]} />
        <Bar dataKey="discount" name="Discounts" fill={COLORS.amber} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/* ─── 2. Revenue Area/Line Chart (trend) ─────────────────────────────────── */
/**
 * @param {Array} data — [{ label:'Week 1', value:4500 }, ...]
 * @param {Function} formatCurrency
 */
export function RevenueTrendChart({ data = [], formatCurrency }) {
  if (!data.length) return <EmptyChartState />;
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ top: 4, right: 8, left: 8, bottom: 4 }}>
        <defs>
          <linearGradient id="revenueGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={COLORS.blue} stopOpacity={0.18} />
            <stop offset="95%" stopColor={COLORS.blue} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
        <YAxis
          tick={{ fontSize: 11, fill: '#94a3b8' }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v) => formatCurrency ? formatCurrency(v).replace('ETB ', '') : v}
        />
        <Tooltip
          content={(props) => (
            <ChartTooltip
              {...props}
              formatter={(v) => formatCurrency ? formatCurrency(v) : v}
            />
          )}
        />
        <Area
          type="monotone"
          dataKey="value"
          name="Revenue"
          stroke={COLORS.blue}
          strokeWidth={2.5}
          fill="url(#revenueGrad)"
          dot={{ r: 3, fill: COLORS.blue }}
          activeDot={{ r: 5 }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/* ─── 3. Top Products Bar Chart (horizontal) ─────────────────────────────── */
/**
 * @param {Array} data — [{ name:'Amoxicillin 500mg', revenue:12000 }, ...]
 * @param {Function} formatCurrency
 */
export function TopProductsChart({ data = [], formatCurrency }) {
  if (!data.length) return <EmptyChartState />;
  const truncated = data.slice(0, 7).map((d) => ({
    ...d,
    shortName: d.name?.length > 20 ? d.name.slice(0, 18) + '…' : d.name,
  }));
  return (
    <ResponsiveContainer width="100%" height={Math.max(180, truncated.length * 42)}>
      <BarChart
        data={truncated}
        layout="vertical"
        margin={{ top: 4, right: 50, left: 8, bottom: 4 }}
        barCategoryGap="25%"
      >
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
        <XAxis
          type="number"
          tick={{ fontSize: 11, fill: '#94a3b8' }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v) => formatCurrency ? formatCurrency(v).replace(' ETB', '') : v}
        />
        <YAxis
          type="category"
          dataKey="shortName"
          tick={{ fontSize: 11, fill: '#475569' }}
          width={130}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          content={(props) => (
            <ChartTooltip
              {...props}
              formatter={(v) => formatCurrency ? formatCurrency(v) : v}
            />
          )}
        />
        <Bar dataKey="revenue" name="Revenue" fill={COLORS.indigo} radius={[0, 4, 4, 0]}>
          {truncated.map((_, i) => (
            <Cell key={i} fill={i % 2 === 0 ? COLORS.blue : COLORS.indigo} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/* ─── 4. Payment Method Pie Chart ────────────────────────────────────────── */
/**
 * @param {Array} data — [{ payment_method:'cash', total_amount:5000, count:12 }, ...]
 * @param {Function} formatCurrency
 */
export function PaymentMethodPieChart({ data = [], formatCurrency }) {
  if (!data.length) return <EmptyChartState />;
  const pieData = data.map((d) => ({
    name: d.payment_method?.replace(/_/g, ' ') || d.name,
    value: Number(d.total_amount || d.value || 0),
  }));

  const renderLabel = ({ name, percent }) =>
    `${name} (${(percent * 100).toFixed(0)}%)`;

  return (
    <ResponsiveContainer width="100%" height={240}>
      <PieChart>
        <Pie
          data={pieData}
          cx="50%"
          cy="50%"
          outerRadius={90}
          innerRadius={50}
          dataKey="value"
          label={renderLabel}
          labelLine={{ stroke: '#cbd5e1', strokeWidth: 1 }}
        >
          {pieData.map((_, i) => (
            <Cell key={i} fill={PIE_PALETTE[i % PIE_PALETTE.length]} />
          ))}
        </Pie>
        <Tooltip
          content={(props) => (
            <ChartTooltip
              {...props}
              formatter={(v) => formatCurrency ? formatCurrency(v) : v}
            />
          )}
        />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

/* ─── 5. Inventory Status Donut ──────────────────────────────────────────── */
/**
 * @param {Object} summary — { availableQuantity, reservedQuantity, quarantinedQuantity, expiredQuantity }
 * @param {Function} formatNumber
 */
export function InventoryStatusDonut({ summary = {}, formatNumber }) {
  const data = [
    { name: 'Available',   value: Number(summary.availableQuantity   || 0) },
    { name: 'Reserved',    value: Number(summary.reservedQuantity    || 0) },
    { name: 'Quarantined', value: Number(summary.quarantinedQuantity || 0) },
    { name: 'Expired',     value: Number(summary.expiredQuantity     || 0) },
  ].filter((d) => d.value > 0);

  if (!data.length) return <EmptyChartState label="No inventory data" />;

  const statusColors = {
    Available:   COLORS.emerald,
    Reserved:    COLORS.blue,
    Quarantined: COLORS.amber,
    Expired:     COLORS.rose,
  };

  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie
          data={data}
          cx="50%"
          cy="50%"
          outerRadius={80}
          innerRadius={48}
          dataKey="value"
          paddingAngle={3}
        >
          {data.map((d, i) => (
            <Cell key={i} fill={statusColors[d.name] || PIE_PALETTE[i]} />
          ))}
        </Pie>
        <Tooltip
          content={(props) => (
            <ChartTooltip
              {...props}
              formatter={(v) => formatNumber ? formatNumber(v) + ' units' : v}
            />
          )}
        />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

/* ─── 6. Procurement Fulfillment Bar ─────────────────────────────────────── */
/**
 * @param {Array} data — [{ supplier_name:'...', total_spend:9000, order_count:4 }, ...]
 * @param {Function} formatCurrency
 */
export function SupplierSpendChart({ data = [], formatCurrency }) {
  if (!data.length) return <EmptyChartState />;
  const chart = data.slice(0, 7).map((d) => ({
    name: d.supplier_name?.length > 16 ? d.supplier_name.slice(0, 14) + '…' : d.supplier_name,
    spend: Number(d.total_spend || 0),
    orders: Number(d.order_count || 0),
  }));
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={chart} margin={{ top: 4, right: 8, left: 8, bottom: 28 }} barCategoryGap="30%">
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} angle={-20} textAnchor="end" />
        <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false}
          tickFormatter={(v) => formatCurrency ? formatCurrency(v).replace(' ETB', '') : v} />
        <Tooltip
          content={(props) => (
            <ChartTooltip
              {...props}
              formatter={(v, name) => name === 'Spend' && formatCurrency ? formatCurrency(v) : v}
            />
          )}
        />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
        <Bar dataKey="spend" name="Spend" fill={COLORS.indigo} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/* ─── 7. Dispensing Status Bar ───────────────────────────────────────────── */
/**
 * @param {Array} data — [{ status:'completed', count:40, total_amount:8000 }, ...]
 * @param {Function} formatCurrency
 */
export function DispensingStatusChart({ data = [], formatCurrency }) {
  if (!data.length) return <EmptyChartState />;
  const chart = data.map((d) => ({
    status: d.status?.replace(/_/g, ' '),
    count: Number(d.count || 0),
    amount: Number(d.total_amount || 0),
  }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={chart} margin={{ top: 4, right: 8, left: 8, bottom: 4 }} barCategoryGap="30%">
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="status" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
        <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
        <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false}
          tickFormatter={(v) => formatCurrency ? formatCurrency(v).replace(' ETB', '') : v} />
        <Tooltip
          content={(props) => (
            <ChartTooltip
              {...props}
              formatter={(v, name) => name === 'Amount (ETB)' && formatCurrency ? formatCurrency(v) : v}
            />
          )}
        />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
        <Bar yAxisId="left"  dataKey="count"  name="Count"       fill={COLORS.blue}    radius={[4, 4, 0, 0]} />
        <Bar yAxisId="right" dataKey="amount" name="Amount (ETB)" fill={COLORS.emerald} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/* ─── 8. Expiry Timeline Bar ─────────────────────────────────────────────── */
/**
 * @param {Array} data — [{ label:'0-30 days', count:3 }, ...]
 */
export function ExpiryTimelineChart({ data = [] }) {
  if (!data.length) return <EmptyChartState label="No expiry data for selected horizon" />;
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} margin={{ top: 4, right: 8, left: 8, bottom: 4 }} barCategoryGap="30%">
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
        <Tooltip content={(props) => <ChartTooltip {...props} />} />
        <Bar dataKey="count" name="Batches" radius={[4, 4, 0, 0]}>
          {data.map((d, i) => (
            <Cell
              key={i}
              fill={
                d.label?.includes('Expired') ? COLORS.rose
                : d.label?.includes('30')    ? COLORS.rose
                : d.label?.includes('60')    ? COLORS.amber
                :                              COLORS.blue
              }
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/* ─── Empty state ────────────────────────────────────────────────────────── */
function EmptyChartState({ label = 'No chart data available for the selected filters' }) {
  return (
    <div className="h-48 flex items-center justify-center text-slate-400 text-xs text-center px-4">
      <div>
        <svg className="w-8 h-8 mx-auto mb-2 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
            d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
        {label}
      </div>
    </div>
  );
}
