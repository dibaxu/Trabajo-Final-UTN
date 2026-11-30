import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiExtraModels,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiNotFoundResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { ApiErrors, ApiErrorDto } from '../../common/api-errors.js';
import { AdminOnly, CurrentUser } from '../auth/auth.http.js';
import type { AccessUser } from '../auth/auth.types.js';
import {
  CalculateEstimateDto,
  CalculatedEstimateDto,
  CostEstimateDto,
  CostIdDto,
  CostSettingDto,
  CreateCostSettingDto,
  CreateEstimateDto,
  EstimateFiltersDto,
} from './costs.dto.js';
import { CostsService } from './costs.service.js';

@ApiTags('Costs')
@ApiBearerAuth()
@ApiErrors(400, 401, 403, 429, 500, 503)
@ApiExtraModels(CostSettingDto)
@Controller('cost-settings')
export class CostSettingsController {
  constructor(@Inject(CostsService) private readonly costs: CostsService) {}

  @Get('current')
  @ApiOperation({
    operationId: 'costSettingsCurrent',
    summary: 'Consulta las tarifas vigentes',
    description:
      'Elige la configuración con fecha de vigencia más reciente que ya comenzó. En empates elige el ID mayor. Devuelve null cuando todavía no existe una configuración aplicable.',
  })
  @ApiOkResponse({
    description: 'Configuración vigente o null.',
    schema: {
      oneOf: [
        { $ref: getSchemaPath(CostSettingDto) },
        { type: 'object', nullable: true, enum: [null] },
      ],
    },
  })
  async current(@Res() response: Response): Promise<void> {
    // El adaptador HTTP de Nest transforma null en cuerpo vacío si no se serializa explícitamente.
    response.json(await this.costs.currentSetting());
  }

  @Get()
  @AdminOnly()
  @ApiOperation({
    operationId: 'costSettingsList',
    summary: 'Lista el historial de tarifas',
    description:
      'Requiere administrador. Incluye configuraciones pasadas, presentes y futuras ordenadas por vigencia e identificador descendentes.',
  })
  @ApiOkResponse({
    type: [CostSettingDto],
    description: 'Historial completo de configuraciones.',
  })
  list() {
    return this.costs.listSettings();
  }

  @Post()
  @AdminOnly()
  @ApiOperation({
    operationId: 'costSettingsCreate',
    summary: 'Registra una configuración de tarifas',
    description:
      'Requiere administrador. Crea un registro histórico con fecha de vigencia. Las estimaciones anteriores conservan las tarifas que utilizaron.',
  })
  @ApiCreatedResponse({
    type: CostSettingDto,
    description: 'Configuración registrada.',
  })
  create(
    @Body() input: CreateCostSettingDto,
    @CurrentUser() actor: AccessUser,
  ) {
    return this.costs.createSetting(input, actor.id);
  }
}

@ApiTags('Costs')
@ApiBearerAuth()
@ApiErrors(400, 401, 403, 429, 500, 503)
@ApiNotFoundResponse({
  type: ApiErrorDto,
  description: 'El producto, la configuración o la estimación no existen.',
})
@Controller('cost-estimates')
export class CostEstimatesController {
  constructor(@Inject(CostsService) private readonly costs: CostsService) {}

  @Post('preview')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'costEstimatesPreview',
    summary: 'Calcula una estimación',
    description:
      'Calcula el desglose y los precios sugeridos. Cada componente se redondea a dos decimales, mitad hacia arriba, y el total suma los componentes redondeados. La vista previa se devuelve sin guardar un registro.',
  })
  @ApiOkResponse({
    type: CalculatedEstimateDto,
    description:
      'Parámetros completos, configuración utilizada y resultado calculado por el servidor.',
  })
  preview(@Body() input: CalculateEstimateDto) {
    return this.costs.preview(input);
  }

  @Get()
  @ApiOperation({
    operationId: 'costEstimatesList',
    summary: 'Consulta el historial de estimaciones',
    description:
      'Permite filtrar por producto. Incluye productos inactivos y devuelve los parámetros, componentes y precios guardados, ordenados por fecha e identificador descendentes.',
  })
  @ApiOkResponse({
    type: [CostEstimateDto],
    description: 'Historial completo de estimaciones que cumplen el filtro.',
  })
  list(@Query() filters: EstimateFiltersDto) {
    return this.costs.listEstimates(filters);
  }

  @Post()
  @ApiOperation({
    operationId: 'costEstimatesCreate',
    summary: 'Guarda una estimación de un producto',
    description:
      'Recalcula el resultado en el servidor y conserva la configuración, los valores particulares, el desglose y los precios sugeridos. La primera estimación queda vigente. Cada POST confirmado crea una estimación nueva.',
  })
  @ApiCreatedResponse({
    type: CostEstimateDto,
    description: 'Estimación guardada con su historial.',
  })
  create(@Body() input: CreateEstimateDto, @CurrentUser() actor: AccessUser) {
    return this.costs.createEstimate(input, actor.id);
  }

  @Post(':id/current')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'costEstimatesSetCurrent',
    summary: 'Selecciona la estimación vigente',
    description:
      'Conserva los valores históricos y selecciona una única estimación vigente por producto. Las ventas anteriores mantienen su costo aplicado.',
  })
  @ApiOkResponse({
    type: CostEstimateDto,
    description: 'Estimación seleccionada como vigente.',
  })
  setCurrent(@Param() params: CostIdDto) {
    return this.costs.setCurrent(params.id);
  }
}
