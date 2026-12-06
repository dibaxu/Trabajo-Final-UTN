import { BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service.js';
import { ReportsService } from './reports.service.js';

describe('Resumen económico', () => {
  const query = vi.fn();
  const reports = new ReportsService({ query } as unknown as DatabaseService);
  const empty = { by_type: [], by_product: [], expenses_by_category: [] };

  beforeEach(() => {
    query.mockReset().mockResolvedValue({ rows: [empty] });
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-06T12:00:00Z'));
  });

  afterEach(() => vi.useRealTimers());

  it('devuelve todos los indicadores y ambos tipos en cero cuando no hay operaciones', async () => {
    const result = await reports.summary({});
    expect(result).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-06',
      saleType: null,
      revenue: 0,
      cogs: 0,
      grossMargin: 0,
      expenses: 0,
      netResult: 0,
      units: 0,
      salesCount: 0,
      byType: {
        MAYORISTA: {
          revenue: 0,
          cogs: 0,
          grossMargin: 0,
          units: 0,
          salesCount: 0,
        },
        MINORISTA: {
          revenue: 0,
          cogs: 0,
          grossMargin: 0,
          units: 0,
          salesCount: 0,
        },
      },
      byProduct: [],
      expensesByCategory: [],
    });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('usa el calendario de Buenos Aires al cambiar el día y el año en UTC', async () => {
    vi.setSystemTime(new Date('2027-01-01T01:30:00Z'));
    expect(await reports.summary({})).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(query).toHaveBeenLastCalledWith(expect.any(String), [
      '2026-12-01',
      '2026-12-31',
      null,
    ]);
  });

  it('completa límites omitidos y conserva el filtro de tipo', async () => {
    expect(await reports.summary({ to: '2024-02-29' })).toMatchObject({
      from: '2024-02-01',
      to: '2024-02-29',
    });
    expect(
      await reports.summary({ from: '2026-11-01', saleType: 'MAYORISTA' }),
    ).toMatchObject({
      from: '2026-11-01',
      to: '2026-12-06',
      saleType: 'MAYORISTA',
    });
    expect(query).toHaveBeenLastCalledWith(expect.any(String), [
      '2026-11-01',
      '2026-12-06',
      'MAYORISTA',
    ]);
  });

  it('rechaza rangos invertidos antes de consultar la base', async () => {
    await expect(
      reports.summary({ from: '2026-12-07', to: '2026-12-06' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(query).not.toHaveBeenCalled();
  });

  it('suma centavos exactamente y permite resultados negativos', async () => {
    query.mockResolvedValueOnce({
      rows: [
        {
          by_type: [
            {
              saleType: 'MAYORISTA',
              revenue: '0.10',
              cogs: '0.05',
              units: '1',
              salesCount: '1',
            },
            {
              saleType: 'MINORISTA',
              revenue: '0.20',
              cogs: '0.10',
              units: '1',
              salesCount: '1',
            },
          ],
          by_product: [
            {
              productId: '1',
              productName: 'Pieza',
              units: '2',
              revenue: '0.30',
              cogs: '0.15',
            },
          ],
          expenses_by_category: [{ name: 'Otros', amount: '0.40' }],
        },
      ],
    });
    expect(await reports.summary({})).toMatchObject({
      revenue: 0.3,
      cogs: 0.15,
      grossMargin: 0.15,
      expenses: 0.4,
      netResult: -0.25,
      units: 2,
      salesCount: 2,
      byProduct: [
        { productId: 1, units: 2, revenue: 0.3, cogs: 0.15, grossMargin: 0.15 },
      ],
      expensesByCategory: [{ name: 'Otros', amount: 0.4 }],
    });
  });

  it.each(['90071992547409.91', '90071992547410.00'])(
    'rechaza importes que perderían precisión en JSON (%s)',
    async (revenue) => {
      query.mockResolvedValueOnce({
        rows: [
          {
            ...empty,
            by_type: [
              {
                saleType: 'MAYORISTA',
                revenue,
                cogs: '0',
                units: '1',
                salesCount: '1',
              },
            ],
          },
        ],
      });
      await expect(reports.summary({})).rejects.toBeInstanceOf(
        BadRequestException,
      );
    },
  );
});
