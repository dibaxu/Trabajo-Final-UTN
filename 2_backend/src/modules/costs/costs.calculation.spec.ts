import { BadRequestException } from '@nestjs/common';
import { calculateCost } from './costs.calculation.js';
import type { EstimateParametersDto } from './costs.dto.js';

const zero = {
  weightGrams: 0,
  filamentPricePerKg: 0,
  printHours: 0,
  printMinutes: 0,
  powerWatts: 0,
  kwhCost: 0,
  wearPerHour: 0,
  laborHours: 0,
  laborRate: 0,
  extras: 0,
} satisfies EstimateParametersDto;

describe('Cálculo decimal de costos', () => {
  it('usa el tiempo completo y conserva el desglose y los multiplicadores acordados', () => {
    const result = calculateCost({
      weightGrams: 100,
      filamentPricePerKg: 20000,
      printHours: 2,
      printMinutes: 30,
      powerWatts: 200,
      kwhCost: 100,
      wearPerHour: 50,
      laborHours: 0.5,
      laborRate: 4000,
      extras: 300,
    });
    expect(result).toMatchObject({
      timeHours: 2.5,
      total: 4475,
      breakdown: {
        material: 2000,
        electricity: 50,
        wear: 125,
        labor: 2000,
        extras: 300,
      },
    });
    expect(result.suggestedPrices.map(({ price }) => price)).toEqual([
      8950, 13425, 17900, 22375,
    ]);
    expect(result.suggestedPrices[3].profit).toBe(17900);
  });

  it.each([
    [1.005, 1.01],
    [2.675, 2.68],
    [0.005, 0.01],
  ])('redondea extras %s a %s con mitad hacia arriba', (extras, total) => {
    expect(calculateCost({ ...zero, extras }).total).toBe(total);
  });

  it('redondea componentes antes de sumar y resuelve fracciones de minutos exactamente', () => {
    expect(
      calculateCost({
        ...zero,
        weightGrams: 1,
        filamentPricePerKg: 5,
        extras: 0.005,
      }).total,
    ).toBe(0.02);
    expect(
      calculateCost({ ...zero, printMinutes: 1, wearPerHour: 0.3 }).breakdown
        .wear,
    ).toBe(0.01);
    expect(
      calculateCost({ ...zero, laborHours: 0.1, laborRate: 0.05 }).breakdown
        .labor,
    ).toBe(0.01);
    expect(
      calculateCost({ ...zero, printMinutes: 30, powerWatts: 1000, kwhCost: 1 })
        .breakdown.electricity,
    ).toBe(0.5);
  });

  it('admite valores en cero y rechaza negativos, precisión excesiva y desbordamientos', () => {
    expect(calculateCost(zero).total).toBe(0);
    for (const params of [
      { ...zero, weightGrams: -1 },
      { ...zero, printMinutes: 60 },
      { ...zero, laborHours: 0.0000001 },
      { ...zero, printHours: 35_791_394, printMinutes: 59 },
      { ...zero, weightGrams: 9_999_999, filamentPricePerKg: 9_999_999 },
    ]) {
      expect(() => calculateCost(params)).toThrow(BadRequestException);
    }
  });
});
