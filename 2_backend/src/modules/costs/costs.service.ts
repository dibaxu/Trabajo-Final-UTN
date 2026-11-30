import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service.js';
import type {
  CalculateEstimateDto,
  CalculatedEstimateDto,
  CostEstimateDto,
  CostSettingDto,
  CreateCostSettingDto,
  CreateEstimateDto,
  EstimateFiltersDto,
  SuggestedPriceDto,
} from './costs.dto.js';
import { calculateCost } from './costs.calculation.js';

type QueryClient = Pick<DatabaseService, 'query'>;
type SettingRow = Omit<
  CostSettingDto,
  | 'id'
  | 'filamentPricePerKg'
  | 'electricityPricePerKwh'
  | 'wearCostPerHour'
  | 'laborCostPerHour'
  | 'effectiveFrom'
  | 'createdAt'
> & {
  id: string;
  filamentPricePerKg: string;
  electricityPricePerKwh: string;
  wearCostPerHour: string;
  laborCostPerHour: string;
  effectiveFrom: Date;
  createdAt: Date;
};
type EstimateDecimalColumn =
  | 'weight_grams'
  | 'power_watts'
  | 'labor_hours'
  | 'filament_price_per_kg'
  | 'electricity_price_per_kwh'
  | 'wear_cost_per_hour'
  | 'labor_cost_per_hour'
  | 'extra_cost'
  | 'material_cost'
  | 'electricity_cost'
  | 'wear_cost'
  | 'labor_cost'
  | 'extras_cost'
  | 'total_cost';
type EstimateRow = Record<EstimateDecimalColumn, string> & {
  id: string;
  product_id: string;
  cost_setting_id: string | null;
  print_duration_minutes: number;
  is_current: boolean;
  created_by: string;
  created_at: Date;
  product_name: string;
  created_by_name: string;
  suggested_prices: SuggestedPriceDto[];
};

export interface CurrentProductCost {
  estimateId: number;
  totalCost: number;
}
export interface SaleEstimateSelection {
  productId: number;
  estimateId: number;
}

const settingQuery = `SELECT s.id, s.filament_price_per_kg AS "filamentPricePerKg",
  s.electricity_price_per_kwh AS "electricityPricePerKwh", s.wear_cost_per_hour AS "wearCostPerHour",
  s.labor_cost_per_hour AS "laborCostPerHour", s.effective_from AS "effectiveFrom",
  s.created_at AS "createdAt", s.created_by AS "createdBy", p.display_name AS "createdByName"
  FROM public.cost_settings s JOIN public.profiles p ON p.id = s.created_by`;
const estimateQuery = `SELECT e.*, p.name AS product_name, actor.display_name AS created_by_name
  FROM public.cost_estimates e JOIN public.products p ON p.id = e.product_id
  JOIN public.profiles actor ON actor.id = e.created_by`;

function idNumber(value: string): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1)
    throw new RangeError('Identificador de costos fuera del rango seguro.');
  return id;
}

function settingView(row: SettingRow): CostSettingDto {
  return {
    ...row,
    id: idNumber(row.id),
    effectiveFrom: row.effectiveFrom.toISOString(),
    createdAt: row.createdAt.toISOString(),
    filamentPricePerKg: Number(row.filamentPricePerKg),
    electricityPricePerKwh: Number(row.electricityPricePerKwh),
    wearCostPerHour: Number(row.wearCostPerHour),
    laborCostPerHour: Number(row.laborCostPerHour),
  };
}

function estimateView(row: EstimateRow): CostEstimateDto {
  return {
    id: idNumber(row.id),
    productId: idNumber(row.product_id),
    productName: row.product_name,
    costSettingId:
      row.cost_setting_id === null ? null : idNumber(row.cost_setting_id),
    isCurrent: row.is_current,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    createdAt: row.created_at.toISOString(),
    params: {
      weightGrams: Number(row.weight_grams),
      filamentPricePerKg: Number(row.filament_price_per_kg),
      printHours: Math.floor(row.print_duration_minutes / 60),
      printMinutes: row.print_duration_minutes % 60,
      powerWatts: Number(row.power_watts),
      kwhCost: Number(row.electricity_price_per_kwh),
      wearPerHour: Number(row.wear_cost_per_hour),
      laborHours: Number(row.labor_hours),
      laborRate: Number(row.labor_cost_per_hour),
      extras: Number(row.extra_cost),
    },
    result: {
      timeHours: row.print_duration_minutes / 60,
      total: Number(row.total_cost),
      suggestedPrices: row.suggested_prices,
      breakdown: {
        material: Number(row.material_cost),
        electricity: Number(row.electricity_cost),
        wear: Number(row.wear_cost),
        labor: Number(row.labor_cost),
        extras: Number(row.extras_cost),
      },
    },
  };
}

@Injectable()
export class CostsService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  currentSetting(): Promise<CostSettingDto | null> {
    return this.findSetting(undefined, this.db);
  }

  async listSettings(): Promise<CostSettingDto[]> {
    const { rows } = await this.db.query<SettingRow>(
      `${settingQuery} ORDER BY s.effective_from DESC, s.id DESC`,
    );
    return rows.map(settingView);
  }

  createSetting(
    input: CreateCostSettingDto,
    actorId: string,
  ): Promise<CostSettingDto> {
    const effectiveFrom =
      input.effectiveFrom === undefined
        ? undefined
        : new Date(input.effectiveFrom);
    if (
      effectiveFrom &&
      (!Number.isFinite(effectiveFrom.getTime()) ||
        effectiveFrom.getUTCFullYear() < 1 ||
        effectiveFrom.getUTCFullYear() > 9999)
    ) {
      throw new BadRequestException('La fecha de vigencia no es válida.');
    }
    return this.db.transaction(async (client) => {
      const {
        rows: [row],
      } = await client.query<{ id: string }>(
        `INSERT INTO public.cost_settings
           (filament_price_per_kg, electricity_price_per_kwh, wear_cost_per_hour, labor_cost_per_hour, effective_from, created_by)
         VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, clock_timestamp()), $6) RETURNING id`,
        [
          input.filamentPricePerKg,
          input.electricityPricePerKwh,
          input.wearCostPerHour,
          input.laborCostPerHour,
          effectiveFrom?.toISOString(),
          actorId,
        ],
      );
      return (await this.findSetting(idNumber(row.id), client))!;
    });
  }

  preview(input: CalculateEstimateDto): Promise<CalculatedEstimateDto> {
    return this.calculate(input, this.db);
  }

  createEstimate(
    input: CreateEstimateDto,
    actorId: string,
  ): Promise<CostEstimateDto> {
    return this.db.transaction(async (client) => {
      await this.lockProduct(client, input.productId);
      const calculated = await this.calculate(input, client);
      const p = calculated.params;
      const b = calculated.result.breakdown;
      const {
        rows: [row],
      } = await client.query<{ id: string; is_current: boolean }>(
        `INSERT INTO public.cost_estimates (
           product_id, cost_setting_id, weight_grams, print_duration_minutes, power_watts, labor_hours,
           filament_price_per_kg, electricity_price_per_kwh, wear_cost_per_hour, labor_cost_per_hour, extra_cost,
           material_cost, electricity_cost, wear_cost, labor_cost, extras_cost, total_cost, suggested_prices, is_current, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18::jsonb,
           NOT EXISTS (SELECT 1 FROM public.cost_estimates WHERE product_id = $1 AND is_current), $19)
         RETURNING id, is_current`,
        [
          input.productId,
          calculated.costSettingId,
          p.weightGrams,
          p.printHours * 60 + p.printMinutes,
          p.powerWatts,
          p.laborHours,
          p.filamentPricePerKg,
          p.kwhCost,
          p.wearPerHour,
          p.laborRate,
          p.extras,
          b.material,
          b.electricity,
          b.wear,
          b.labor,
          b.extras,
          calculated.result.total,
          JSON.stringify(calculated.result.suggestedPrices),
          actorId,
        ],
      );
      if (row.is_current)
        await client.query(
          'UPDATE public.products SET updated_at = now() WHERE id = $1',
          [input.productId],
        );
      return this.findEstimate(idNumber(row.id), client);
    });
  }

  async listEstimates(filters: EstimateFiltersDto): Promise<CostEstimateDto[]> {
    const { rows } = await this.db.query<EstimateRow>(
      `${estimateQuery} WHERE ($1::bigint IS NULL OR e.product_id = $1) ORDER BY e.created_at DESC, e.id DESC`,
      [filters.productId],
    );
    return rows.map(estimateView);
  }

  setCurrent(id: number): Promise<CostEstimateDto> {
    return this.db.transaction(async (client) => {
      const estimate = await this.findEstimate(id, client);
      await this.lockProduct(client, estimate.productId);
      await client.query(
        'UPDATE public.cost_estimates SET is_current = false WHERE product_id = $1 AND is_current AND id <> $2',
        [estimate.productId, id],
      );
      await client.query(
        'UPDATE public.cost_estimates SET is_current = true WHERE id = $1',
        [id],
      );
      await client.query(
        'UPDATE public.products SET updated_at = now() WHERE id = $1',
        [estimate.productId],
      );
      return this.findEstimate(id, client);
    });
  }

  async getCurrentCosts(
    productIds: readonly number[],
    client: QueryClient = this.db,
  ): Promise<Map<number, CurrentProductCost>> {
    if (!productIds.length) return new Map();
    const { rows } = await client.query<{
      id: string;
      product_id: string;
      total_cost: string;
    }>(
      'SELECT id, product_id, total_cost FROM public.cost_estimates WHERE product_id = ANY($1::bigint[]) AND is_current',
      [productIds],
    );
    return new Map(
      rows.map((row) => [
        idNumber(row.product_id),
        { estimateId: idNumber(row.id), totalCost: Number(row.total_cost) },
      ]),
    );
  }

  async getCostsForSale(
    selections: readonly SaleEstimateSelection[],
    client: QueryClient,
  ): Promise<Map<number, number>> {
    if (!selections.length) return new Map();
    const { rows } = await client.query<{
      id: string;
      product_id: string;
      total_cost: string;
    }>(
      'SELECT id, product_id, total_cost FROM public.cost_estimates WHERE id = ANY($1::bigint[])',
      [selections.map(({ estimateId }) => estimateId)],
    );
    const estimates = new Map(rows.map((row) => [idNumber(row.id), row]));
    for (const selection of selections) {
      const estimate = estimates.get(selection.estimateId);
      if (!estimate || idNumber(estimate.product_id) !== selection.productId) {
        throw new BadRequestException(
          'La estimación seleccionada no pertenece al producto vendido.',
        );
      }
    }
    return new Map(
      rows.map((row) => [idNumber(row.id), Number(row.total_cost)]),
    );
  }

  private async calculate(
    input: CalculateEstimateDto,
    client: QueryClient,
  ): Promise<CalculatedEstimateDto> {
    const setting = await this.findSetting(input.costSettingId, client);
    const requested = input.params;
    const params = {
      weightGrams: requested.weightGrams ?? 0,
      printHours: requested.printHours ?? 0,
      printMinutes: requested.printMinutes ?? 0,
      powerWatts: requested.powerWatts ?? 0,
      laborHours: requested.laborHours ?? 0,
      extras: requested.extras ?? 0,
      filamentPricePerKg:
        requested.filamentPricePerKg ?? setting?.filamentPricePerKg ?? 0,
      kwhCost: requested.kwhCost ?? setting?.electricityPricePerKwh ?? 0,
      wearPerHour: requested.wearPerHour ?? setting?.wearCostPerHour ?? 0,
      laborRate: requested.laborRate ?? setting?.laborCostPerHour ?? 0,
    };
    return {
      costSettingId: setting?.id ?? null,
      params,
      result: calculateCost(params),
    };
  }

  private async findSetting(
    id: number | null | undefined,
    client: QueryClient,
  ): Promise<CostSettingDto | null> {
    if (id === null) return null;
    const {
      rows: [row],
    } = await client.query<SettingRow>(
      id === undefined
        ? `${settingQuery} WHERE s.effective_from <= clock_timestamp() ORDER BY s.effective_from DESC, s.id DESC LIMIT 1`
        : `${settingQuery} WHERE s.id = $1`,
      id === undefined ? [] : [id],
    );
    if (!row && id !== undefined)
      throw new NotFoundException('Configuración de costos no encontrada.');
    return row ? settingView(row) : null;
  }

  private async findEstimate(
    id: number,
    client: QueryClient,
  ): Promise<CostEstimateDto> {
    const {
      rows: [row],
    } = await client.query<EstimateRow>(`${estimateQuery} WHERE e.id = $1`, [
      id,
    ]);
    if (!row) throw new NotFoundException('Estimación no encontrada.');
    return estimateView(row);
  }

  private async lockProduct(client: QueryClient, id: number): Promise<void> {
    const { rows } = await client.query(
      'SELECT id FROM public.products WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!rows.length) throw new NotFoundException('Producto no encontrado.');
  }
}
