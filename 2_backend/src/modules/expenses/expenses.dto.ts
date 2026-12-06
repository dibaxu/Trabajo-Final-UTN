import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsDecimalNumber } from '../../common/decimal-number.js';

const idSchema = {
  type: 'integer',
  minimum: 1,
  maximum: Number.MAX_SAFE_INTEGER,
  example: 1,
} as const;
const datePattern = /^(?!0000)\d{4}-\d{2}-\d{2}$/;
// eslint-disable-next-line no-control-regex -- PostgreSQL no admite NUL en valores text.
const postgresText = /^[^\u0000]*$/;
export const expenseStatuses = ['ACTIVO', 'ANULADO'] as const;

function queryId(value: unknown): unknown {
  return typeof value === 'string' && /^\d+$/.test(value)
    ? Number(value)
    : value;
}

export class ExpenseIdDto {
  @ApiProperty(idSchema)
  @Transform(({ value }: { value: unknown }) => queryId(value))
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  id: number;
}

export class ExpenseFiltersDto {
  @ApiPropertyOptional({
    type: String,
    format: 'date',
    example: '2026-12-01',
    description: 'Primer día incluido.',
  })
  @IsOptional()
  @Matches(datePattern)
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    example: '2026-12-31',
    description: 'Último día incluido.',
  })
  @IsOptional()
  @Matches(datePattern)
  @IsDateString({ strict: true })
  to?: string;

  @ApiPropertyOptional(idSchema)
  @Transform(({ value }: { value: unknown }) => queryId(value))
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  categoryId?: number;

  @ApiPropertyOptional({ enum: expenseStatuses })
  @IsOptional()
  @IsIn(expenseStatuses)
  status?: (typeof expenseStatuses)[number];
}

export class CreateExpenseDto {
  @ApiProperty(idSchema)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  categoryId: number;

  @ApiProperty({
    type: String,
    format: 'date',
    example: '2026-12-06',
    description: 'Fecha de calendario del gasto, en formato YYYY-MM-DD.',
  })
  @Matches(datePattern)
  @IsDateString({ strict: true })
  incurredOn: string;

  @ApiProperty({
    type: Number,
    minimum: 0.01,
    maximum: 9_999_999_999.99,
    multipleOf: 0.01,
    example: 1500.5,
  })
  @IsDecimalNumber(2)
  @Min(0.01)
  @Max(9_999_999_999.99)
  amount: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 200,
    example: 'Traslado a la feria.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @Matches(postgresText)
  @MaxLength(200)
  description?: string | null;
}

export class UpdateExpenseDto extends PartialType(CreateExpenseDto, {
  skipNullProperties: false,
}) {}

export class VoidExpenseDto {}

export class ExpenseCategoryDto {
  @ApiProperty(idSchema)
  id: number;
  @ApiProperty({ example: 'Transporte' })
  name: string;
  @ApiProperty({ example: true })
  isActive: boolean;
}

export class ExpenseDto {
  @ApiProperty(idSchema)
  id: number;
  @ApiProperty(idSchema)
  categoryId: number;
  @ApiProperty({ example: 'Transporte' })
  categoryName: string;
  @ApiProperty({ type: String, format: 'date', example: '2026-12-06' })
  incurredOn: string;
  @ApiProperty({
    minimum: 0.01,
    maximum: 9_999_999_999.99,
    multipleOf: 0.01,
    example: 1500.5,
  })
  amount: number;
  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Traslado a la feria.',
  })
  description: string | null;
  @ApiProperty({ enum: expenseStatuses })
  status: (typeof expenseStatuses)[number];
  @ApiProperty({ type: String, format: 'uuid' })
  createdBy: string;
  @ApiProperty({ example: 'Pedro' })
  createdByName: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  voidedBy: string | null;
  @ApiProperty({ type: String, nullable: true, example: null })
  voidedByName: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  voidedAt: string | null;
  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: string;
  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: string;
}
