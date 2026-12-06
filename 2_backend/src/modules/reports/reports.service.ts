import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service.js';
import type {
  DashboardDto,
  ReportFiltersDto,
  ReportMetricsDto,
} from './reports.dto.js';

type SaleType = NonNullable<ReportFiltersDto['saleType']>;
type ReportRow = {
  by_type: {
    saleType: SaleType;
    revenue: string;
    cogs: string;
    units: string;
    salesCount: string;
  }[];
  by_product: {
    productId: string;
    productName: string;
    units: string;
    revenue: string;
    cogs: string;
  }[];
  expenses_by_category: { name: string; amount: string }[];
};
type ExactMetrics = {
  revenue: bigint;
  cogs: bigint;
  units: bigint;
  salesCount: bigint;
};

// Los tres desgloses comparten la misma instantánea y conservan numeric como texto hasta convertir a centavos.
const reportQuery = `WITH scoped_sales AS MATERIALIZED (
    SELECT id, sale_type FROM public.sales
    WHERE status IN ('CONFIRMADA', 'PARCIALMENTE_DEVUELTA', 'DEVUELTA')
      AND sold_at >= ($1::date::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires')
      AND sold_at < (($2::date + 1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires')
      AND ($3::text IS NULL OR sale_type = $3)
  ), returned_units AS (
    SELECT ri.sale_item_id, SUM(ri.quantity) AS units
    FROM public.sale_return_items ri
    JOIN public.sale_items i ON i.id = ri.sale_item_id
    JOIN scoped_sales s ON s.id = i.sale_id
    GROUP BY ri.sale_item_id
  ), net_items AS MATERIALIZED (
    SELECT i.product_id, s.sale_type,
      i.quantity - COALESCE(r.units, 0) AS units,
      (i.quantity - COALESCE(r.units, 0)) * i.unit_price AS revenue,
      (i.quantity - COALESCE(r.units, 0)) * i.unit_cost AS cogs
    FROM public.sale_items i JOIN scoped_sales s ON s.id = i.sale_id
    LEFT JOIN returned_units r ON r.sale_item_id = i.id
  ), sale_counts AS (
    SELECT sale_type, COUNT(*) AS sales_count FROM scoped_sales GROUP BY sale_type
  ), type_amounts AS (
    SELECT sale_type, SUM(units) AS units, SUM(revenue) AS revenue, SUM(cogs) AS cogs
    FROM net_items WHERE units > 0 GROUP BY sale_type
  ), product_amounts AS (
    SELECT product_id, SUM(units) AS units, SUM(revenue) AS revenue, SUM(cogs) AS cogs
    FROM net_items WHERE units > 0 GROUP BY product_id
  ), expense_amounts AS (
    SELECT e.category_id, c.name, SUM(e.amount) AS amount
    FROM public.expenses e JOIN public.expense_categories c ON c.id = e.category_id
    WHERE e.status = 'ACTIVO' AND e.incurred_on >= $1::date AND e.incurred_on <= $2::date
    GROUP BY e.category_id, c.name
  )
  SELECT
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'saleType', s.sale_type, 'salesCount', s.sales_count::text,
        'units', COALESCE(t.units, 0)::text, 'revenue', COALESCE(t.revenue, 0)::text,
        'cogs', COALESCE(t.cogs, 0)::text
      )) FROM sale_counts s LEFT JOIN type_amounts t ON t.sale_type = s.sale_type
    ), '[]'::jsonb) AS by_type,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'productId', p.id::text, 'productName', p.name, 'units', a.units::text,
        'revenue', a.revenue::text, 'cogs', a.cogs::text
      ) ORDER BY a.revenue DESC, p.id)
      FROM product_amounts a JOIN public.products p ON p.id = a.product_id
    ), '[]'::jsonb) AS by_product,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object('name', name, 'amount', amount::text)
        ORDER BY amount DESC, category_id) FROM expense_amounts
    ), '[]'::jsonb) AS expenses_by_category`;

const moneyPattern = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;

function minorUnits(value: string): bigint {
  const match = moneyPattern.exec(value);
  if (!match) throw new Error('Importe inconsistente en el reporte.');
  const cents =
    BigInt(match[2]) * 100n + BigInt((match[3] ?? '').padEnd(2, '0'));
  return match[1] ? -cents : cents;
}

function money(value: bigint): number {
  const result = Number(value) / 100;
  const encoded = String(result);
  if (
    value > BigInt(Number.MAX_SAFE_INTEGER) ||
    value < -BigInt(Number.MAX_SAFE_INTEGER) ||
    !moneyPattern.test(encoded) ||
    minorUnits(encoded) !== value
  ) {
    throw new BadRequestException(
      'Los importes del reporte superan la precisión numérica permitida. Acotá el período.',
    );
  }
  return result;
}

function integer(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new BadRequestException(
      'Las cantidades del reporte superan el rango permitido. Acotá el período.',
    );
  }
  return Number(value);
}

function metricsView(metrics: ExactMetrics): ReportMetricsDto {
  return {
    revenue: money(metrics.revenue),
    cogs: money(metrics.cogs),
    grossMargin: money(metrics.revenue - metrics.cogs),
    units: integer(metrics.units),
    salesCount: integer(metrics.salesCount),
  };
}

function reportRange(filters: ReportFiltersDto): { from: string; to: string } {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const local = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  const to = filters.to ?? `${local.year}-${local.month}-${local.day}`;
  const from = filters.from ?? `${to.slice(0, 7)}-01`;
  if (from > to)
    throw new BadRequestException(
      'La fecha inicial debe ser anterior o igual a la final.',
    );
  return { from, to };
}

@Injectable()
export class ReportsService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  async summary(filters: ReportFiltersDto): Promise<DashboardDto> {
    const range = reportRange(filters);
    const {
      rows: [row],
    } = await this.db.query<ReportRow>(reportQuery, [
      range.from,
      range.to,
      filters.saleType ?? null,
    ]);
    const byType: Record<SaleType, ExactMetrics> = {
      MAYORISTA: { revenue: 0n, cogs: 0n, units: 0n, salesCount: 0n },
      MINORISTA: { revenue: 0n, cogs: 0n, units: 0n, salesCount: 0n },
    };
    for (const bucket of row.by_type) {
      byType[bucket.saleType] = {
        revenue: minorUnits(bucket.revenue),
        cogs: minorUnits(bucket.cogs),
        units: BigInt(bucket.units),
        salesCount: BigInt(bucket.salesCount),
      };
    }
    const totals: ExactMetrics = {
      revenue: byType.MAYORISTA.revenue + byType.MINORISTA.revenue,
      cogs: byType.MAYORISTA.cogs + byType.MINORISTA.cogs,
      units: byType.MAYORISTA.units + byType.MINORISTA.units,
      salesCount: byType.MAYORISTA.salesCount + byType.MINORISTA.salesCount,
    };
    const expenses = row.expenses_by_category.reduce(
      (total, category) => total + minorUnits(category.amount),
      0n,
    );
    const overview = metricsView(totals);
    return {
      ...range,
      saleType: filters.saleType ?? null,
      revenue: overview.revenue,
      cogs: overview.cogs,
      grossMargin: overview.grossMargin,
      units: overview.units,
      salesCount: overview.salesCount,
      expenses: money(expenses),
      netResult: money(totals.revenue - totals.cogs - expenses),
      byType: {
        MAYORISTA: metricsView(byType.MAYORISTA),
        MINORISTA: metricsView(byType.MINORISTA),
      },
      byProduct: row.by_product.map((product) => {
        const revenue = minorUnits(product.revenue);
        const cogs = minorUnits(product.cogs);
        return {
          productId: integer(BigInt(product.productId)),
          productName: product.productName,
          units: integer(BigInt(product.units)),
          revenue: money(revenue),
          cogs: money(cogs),
          grossMargin: money(revenue - cogs),
        };
      }),
      expensesByCategory: row.expenses_by_category.map((category) => ({
        name: category.name,
        amount: money(minorUnits(category.amount)),
      })),
    };
  }
}
