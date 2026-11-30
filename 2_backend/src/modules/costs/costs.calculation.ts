import { BadRequestException } from '@nestjs/common';
import { maxCostParameter } from './costs.dto.js';
import type { EstimateParametersDto, EstimateResultDto } from './costs.dto.js';

const scale = 1_000_000n;
const priceRules = [
  { id: 'mayorista', label: 'Mayorista', multiplier: 2 },
  { id: 'media', label: 'Ganancia media', multiplier: 3 },
  { id: 'estandar', label: 'Estándar', multiplier: 4 },
  { id: 'minorista', label: 'Minorista', multiplier: 5 },
] as const;

function scaled(value: number): bigint {
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    value > maxCostParameter ||
    Number(value.toFixed(6)) !== value
  ) {
    throw new BadRequestException(
      'Los parámetros deben ser no negativos y tener hasta seis decimales.',
    );
  }
  return BigInt(value.toFixed(6).replace('.', ''));
}

/** Redondeo decimal exacto a centavos, mitad hacia arriba. */
function rounded(numerator: bigint, denominator: bigint): bigint {
  return (2n * numerator + denominator) / (2n * denominator);
}

export function calculateCost(
  params: EstimateParametersDto,
): EstimateResultDto {
  const duration = params.printHours * 60 + params.printMinutes;
  if (
    !Number.isInteger(params.printHours) ||
    params.printHours < 0 ||
    !Number.isInteger(params.printMinutes) ||
    params.printMinutes < 0 ||
    params.printMinutes > 59 ||
    !Number.isSafeInteger(duration) ||
    duration > 2_147_483_647
  ) {
    throw new BadRequestException(
      'El tiempo de impresión debe ser válido y estar dentro del rango permitido.',
    );
  }
  const material = rounded(
    scaled(params.weightGrams) * scaled(params.filamentPricePerKg) * 100n,
    1000n * scale * scale,
  );
  const electricity = rounded(
    scaled(params.powerWatts) *
      scaled(params.kwhCost) *
      BigInt(duration) *
      100n,
    1000n * 60n * scale * scale,
  );
  const wear = rounded(
    scaled(params.wearPerHour) * BigInt(duration) * 100n,
    60n * scale,
  );
  const labor = rounded(
    scaled(params.laborHours) * scaled(params.laborRate) * 100n,
    scale * scale,
  );
  const extras = rounded(scaled(params.extras) * 100n, scale);
  const total = material + electricity + wear + labor + extras;
  if (total > 999_999_999_999n) {
    throw new BadRequestException(
      'El costo total supera el máximo permitido de 9999999999.99.',
    );
  }
  const amount = (cents: bigint) => Number(cents) / 100;
  return {
    timeHours: duration / 60,
    breakdown: {
      material: amount(material),
      electricity: amount(electricity),
      wear: amount(wear),
      labor: amount(labor),
      extras: amount(extras),
    },
    total: amount(total),
    suggestedPrices: priceRules.map((rule) => ({
      ...rule,
      price: amount(total * BigInt(rule.multiplier)),
      profit: amount(total * BigInt(rule.multiplier - 1)),
    })),
  };
}
