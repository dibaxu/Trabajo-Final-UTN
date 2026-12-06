import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsIn, IsOptional, Matches } from 'class-validator';
import { saleTypes } from '../sales/sales.dto.js';

const calendarDate = /^(?!0000)\d{4}-\d{2}-\d{2}$/;

export class ReportFiltersDto {
  @ApiPropertyOptional({
    type: String,
    format: 'date',
    example: '2026-12-01',
    description:
      'Primer día incluido. Por defecto usa el primer día del mes de to.',
  })
  @IsOptional()
  @Matches(calendarDate)
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    example: '2026-12-31',
    description:
      'Último día incluido. Por defecto usa hoy en America/Argentina/Buenos_Aires.',
  })
  @IsOptional()
  @Matches(calendarDate)
  @IsDateString({ strict: true })
  to?: string;

  @ApiPropertyOptional({
    enum: saleTypes,
    description:
      'Limita las ventas y los productos al tipo elegido. Los gastos corresponden al período completo.',
  })
  @IsOptional()
  @IsIn(saleTypes)
  saleType?: (typeof saleTypes)[number];
}

export class ReportMetricsDto {
  @ApiProperty({ minimum: 0, example: 3000 })
  revenue: number;
  @ApiProperty({ minimum: 0, example: 2000 })
  cogs: number;
  @ApiProperty({ example: 1000 })
  grossMargin: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 2 })
  units: number;
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    example: 1,
    description:
      'Ventas confirmadas no anuladas, incluidas las totalmente devueltas.',
  })
  salesCount: number;
}

export class ReportByTypeDto {
  @ApiProperty({ type: ReportMetricsDto })
  MAYORISTA: ReportMetricsDto;
  @ApiProperty({ type: ReportMetricsDto })
  MINORISTA: ReportMetricsDto;
}

export class ProductReportDto {
  @ApiProperty({ type: 'integer', minimum: 1, example: 1 })
  productId: number;
  @ApiProperty({ example: 'Maceta geométrica' })
  productName: string;
  @ApiProperty({ type: 'integer', minimum: 0, example: 2 })
  units: number;
  @ApiProperty({ minimum: 0, example: 3000 })
  revenue: number;
  @ApiProperty({ minimum: 0, example: 2000 })
  cogs: number;
  @ApiProperty({ example: 1000 })
  grossMargin: number;
}

export class ExpenseCategoryReportDto {
  @ApiProperty({ example: 'Transporte' })
  name: string;
  @ApiProperty({ minimum: 0, example: 500 })
  amount: number;
}

export class DashboardDto extends ReportMetricsDto {
  @ApiProperty({ type: String, format: 'date', example: '2026-12-01' })
  from: string;
  @ApiProperty({ type: String, format: 'date', example: '2026-12-06' })
  to: string;
  @ApiProperty({ type: String, enum: saleTypes, nullable: true, example: null })
  saleType: (typeof saleTypes)[number] | null;
  @ApiProperty({ minimum: 0, example: 500 })
  expenses: number;
  @ApiProperty({
    example: 500,
    description:
      'Ingresos menos costo vendido y gastos operativos del período.',
  })
  netResult: number;
  @ApiProperty({ type: ReportByTypeDto })
  byType: ReportByTypeDto;
  @ApiProperty({ type: [ProductReportDto] })
  byProduct: ProductReportDto[];
  @ApiProperty({ type: [ExpenseCategoryReportDto] })
  expensesByCategory: ExpenseCategoryReportDto[];
}
