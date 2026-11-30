import { ValidateBy } from 'class-validator';

/** Valida precisión decimal también cuando JavaScript representa el número con un exponente. */
export function IsDecimalNumber(places: number): PropertyDecorator {
  return ValidateBy({
    name: 'isDecimalNumber',
    constraints: [places],
    validator: {
      validate(value: unknown): boolean {
        return (
          typeof value === 'number' &&
          Number.isFinite(value) &&
          Number(value.toFixed(places)) === value
        );
      },
      defaultMessage: () =>
        '$property must be a finite number with at most $constraint1 decimal places',
    },
  });
}
