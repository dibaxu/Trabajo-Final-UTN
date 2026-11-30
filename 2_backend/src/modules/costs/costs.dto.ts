import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsDefined,
  IsInt,
  IsObject,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { IsDecimalNumber } from '../../common/decimal-number.js';

export const maxCostParameter = 9_999_999.999999;
const idSchema = {
  type: 'integer',
  minimum: 1,
  maximum: Number.MAX_SAFE_INTEGER,
  example: 1,
} as const;

function CostParameter() {
  return applyDecorators(
    ApiProperty({
      type: Number,
      minimum: 0,
      maximum: maxCostParameter,
      multipleOf: 0.000001,
      example: 0,
    }),
    IsDecimalNumber(6),
    Min(0),
    Max(maxCostParameter),
  );
}

export class CostSettingValuesDto {
  @CostParameter()
  filamentPricePerKg: number;
  @CostParameter()
  electricityPricePerKwh: number;
  @CostParameter()
  wearCostPerHour: number;
  @CostParameter()
  laborCostPerHour: number;
}

export class CreateCostSettingDto extends CostSettingValuesDto {
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    example: '2026-11-28T03:00:00.000Z',
    description:
      'Fecha de vigencia con zona horaria. Por defecto se usa el instante del registro.',
  })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsDateString({ strict: true })
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/i)
  effectiveFrom?: string;
}

export class CostSettingDto extends CostSettingValuesDto {
  @ApiProperty(idSchema)
  id: number;
  @ApiProperty({ type: String, format: 'date-time' })
  effectiveFrom: string;
  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: string;
  @ApiProperty({ type: String, format: 'uuid' })
  createdBy: string;
  @ApiProperty({ example: 'Pedro' })
  createdByName: string;
}

export class EstimateParametersDto {
  @CostParameter()
  weightGrams: number;
  @CostParameter()
  filamentPricePerKg: number;
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 35_791_394, example: 2 })
  @IsInt()
  @Min(0)
  @Max(35_791_394)
  printHours: number;
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 59, example: 30 })
  @IsInt()
  @Min(0)
  @Max(59)
  printMinutes: number;
  @CostParameter()
  powerWatts: number;
  @CostParameter()
  kwhCost: number;
  @CostParameter()
  wearPerHour: number;
  @CostParameter()
  laborHours: number;
  @CostParameter()
  laborRate: number;
  @CostParameter()
  extras: number;
}

export class EstimateParamsDto extends PartialType(EstimateParametersDto, {
  skipNullProperties: false,
}) {}

export class CalculateEstimateDto {
  @ApiProperty({
    type: EstimateParamsDto,
    description:
      'Parámetros particulares. Las tarifas omitidas heredan la configuración elegida; los demás valores omitidos valen cero.',
  })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => EstimateParamsDto)
  params: EstimateParamsDto;

  @ApiPropertyOptional({
    ...idSchema,
    nullable: true,
    description:
      'Omitido elige la configuración vigente. null indica cálculo manual sin configuración. Un ID permite usar una configuración histórica o futura.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  costSettingId?: number | null;
}

export class CreateEstimateDto extends CalculateEstimateDto {
  @ApiProperty(idSchema)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  productId: number;
}

export class CostIdDto {
  @ApiProperty(idSchema)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  )
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  id: number;
}

export class EstimateFiltersDto {
  @ApiPropertyOptional(idSchema)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  )
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  productId?: number;
}

export class CostBreakdownDto {
  @ApiProperty({ example: 2000 })
  material: number;
  @ApiProperty({ example: 50 })
  electricity: number;
  @ApiProperty({ example: 125 })
  wear: number;
  @ApiProperty({ example: 2000 })
  labor: number;
  @ApiProperty({ example: 300 })
  extras: number;
}

export class SuggestedPriceDto {
  @ApiProperty({ example: 'mayorista' })
  id: string;
  @ApiProperty({ example: 'Mayorista' })
  label: string;
  @ApiProperty({ example: 2 })
  multiplier: number;
  @ApiProperty({ example: 8950 })
  price: number;
  @ApiProperty({ example: 4475 })
  profit: number;
}

export class EstimateResultDto {
  @ApiProperty({ example: 2.5 })
  timeHours: number;
  @ApiProperty({ type: CostBreakdownDto })
  breakdown: CostBreakdownDto;
  @ApiProperty({ minimum: 0, maximum: 9_999_999_999.99, example: 4475 })
  total: number;
  @ApiProperty({ type: [SuggestedPriceDto] })
  suggestedPrices: SuggestedPriceDto[];
}

export class CalculatedEstimateDto {
  @ApiProperty({ ...idSchema, nullable: true })
  costSettingId: number | null;
  @ApiProperty({ type: EstimateParametersDto })
  params: EstimateParametersDto;
  @ApiProperty({ type: EstimateResultDto })
  result: EstimateResultDto;
}

export class CostEstimateDto extends CalculatedEstimateDto {
  @ApiProperty(idSchema)
  id: number;
  @ApiProperty(idSchema)
  productId: number;
  @ApiProperty({ example: 'Maceta geométrica' })
  productName: string;
  @ApiProperty({ example: true })
  isCurrent: boolean;
  @ApiProperty({ type: String, format: 'uuid' })
  createdBy: string;
  @ApiProperty({ example: 'Pedro' })
  createdByName: string;
  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: string;
}
