import { Controller, Get, Inject, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrors } from '../../common/api-errors.js';
import { AdminOnly } from '../auth/auth.http.js';
import { DashboardDto, ReportFiltersDto } from './reports.dto.js';
import { ReportsService } from './reports.service.js';

@ApiTags('Reports')
@ApiBearerAuth()
@ApiErrors(400, 401, 403, 429, 500, 503)
@AdminOnly()
@Controller('reports')
export class ReportsController {
  constructor(
    @Inject(ReportsService) private readonly reports: ReportsService,
  ) {}

  @Get('dashboard')
  @ApiOperation({
    operationId: 'reportsDashboard',
    summary: 'Consulta los indicadores del dashboard',
    description:
      'Requiere administrador. Por defecto consulta el mes actual hasta hoy en Buenos Aires. Incluye ingresos, costos históricos, margen, gastos activos y resultado neto, con desgloses por tipo, producto y categoría de gasto. Las devoluciones se descuentan de la venta original y las ventas anuladas se excluyen. saleType limita las ventas y conserva todos los gastos del período.',
  })
  @ApiOkResponse({
    type: DashboardDto,
    description:
      'Indicadores calculados sobre una misma instantánea. Sin operaciones devuelve valores cero y listas vacías.',
  })
  dashboard(@Query() filters: ReportFiltersDto) {
    return this.reports.summary(filters);
  }

  @Get('summary')
  @ApiOperation({
    operationId: 'reportsSummary',
    summary: 'Consulta el reporte económico del período',
    description:
      'Requiere administrador. Comparte el cálculo del dashboard, con filtros de fechas inclusivas y tipo de venta. Los gastos corresponden al período completo. Las ventas totalmente devueltas conservan su conteo y aportan cero unidades e importes netos.',
  })
  @ApiOkResponse({
    type: DashboardDto,
    description: 'Resumen económico y desgloses del período solicitado.',
  })
  summary(@Query() filters: ReportFiltersDto) {
    return this.reports.summary(filters);
  }
}
