import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrorDto, ApiErrors } from '../../common/api-errors.js';
import { AdminOnly, CurrentUser } from '../auth/auth.http.js';
import type { AccessUser } from '../auth/auth.types.js';
import {
  CreateExpenseDto,
  ExpenseCategoryDto,
  ExpenseDto,
  ExpenseFiltersDto,
  ExpenseIdDto,
  UpdateExpenseDto,
  VoidExpenseDto,
} from './expenses.dto.js';
import { ExpensesService } from './expenses.service.js';

@ApiTags('Expenses')
@ApiBearerAuth()
@ApiErrors(401, 403, 429, 500, 503)
@AdminOnly()
@Controller('expense-categories')
export class ExpenseCategoriesController {
  constructor(
    @Inject(ExpensesService) private readonly expenses: ExpensesService,
  ) {}

  @Get()
  @ApiOperation({
    operationId: 'expenseCategoriesList',
    summary: 'Lista categorías de gastos',
    description:
      'Requiere administrador. Incluye categorías activas e inactivas para conservar las referencias históricas. Las categorías iniciales son Insumos, Servicios, Transporte, Feria y Otros.',
  })
  @ApiOkResponse({
    type: [ExpenseCategoryDto],
    description: 'Categorías ordenadas por nombre e identificador.',
  })
  list() {
    return this.expenses.listCategories();
  }
}

@ApiTags('Expenses')
@ApiBearerAuth()
@ApiErrors(400, 401, 403, 429, 500, 503)
@AdminOnly()
@Controller('expenses')
export class ExpensesController {
  constructor(
    @Inject(ExpensesService) private readonly expenses: ExpensesService,
  ) {}

  @Get()
  @ApiOperation({
    operationId: 'expensesList',
    summary: 'Consulta gastos por período, categoría y estado',
    description:
      'Requiere administrador. from y to incluyen ambos días de calendario. Sin filtro de estado incluye ACTIVO y ANULADO. Los gastos se ordenan por fecha e identificador descendentes.',
  })
  @ApiOkResponse({
    type: [ExpenseDto],
    description: 'Lista completa de gastos que cumplen los filtros.',
  })
  list(@Query() filters: ExpenseFiltersDto) {
    return this.expenses.list(filters);
  }

  @Get(':id')
  @ApiOperation({
    operationId: 'expensesGet',
    summary: 'Consulta un gasto',
    description:
      'Requiere administrador. Devuelve el gasto, su categoría y los datos de creación y anulación.',
  })
  @ApiOkResponse({ type: ExpenseDto, description: 'Gasto encontrado.' })
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'El gasto no existe.',
  })
  get(@Param() params: ExpenseIdDto) {
    return this.expenses.get(params.id);
  }

  @Post()
  @ApiOperation({
    operationId: 'expensesCreate',
    summary: 'Registra un gasto operativo',
    description:
      'Requiere administrador, categoría activa, fecha de calendario e importe positivo de hasta dos decimales. La fecha de registro y el responsable se asignan en el servidor. Cada POST confirmado crea un gasto nuevo.',
  })
  @ApiCreatedResponse({
    type: ExpenseDto,
    description: 'Gasto registrado como ACTIVO.',
  })
  create(@Body() input: CreateExpenseDto, @CurrentUser() actor: AccessUser) {
    return this.expenses.create(input, actor.id);
  }

  @Patch(':id')
  @ApiOperation({
    operationId: 'expensesUpdate',
    summary: 'Edita un gasto activo',
    description:
      'Requiere administrador. Conserva los campos omitidos y el responsable de creación. description acepta null para quitarla. Permite conservar una categoría histórica inactiva y asignar otra cuando está activa.',
  })
  @ApiOkResponse({ type: ExpenseDto, description: 'Gasto actualizado.' })
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'El gasto no existe.',
  })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'El gasto está anulado.',
  })
  update(@Param() params: ExpenseIdDto, @Body() input: UpdateExpenseDto) {
    return this.expenses.update(params.id, input);
  }

  @Post(':id/void')
  @HttpCode(200)
  @ApiBody({
    type: VoidExpenseDto,
    required: false,
    description:
      'Cuerpo vacío. El usuario y la fecha de anulación se asignan en el servidor.',
  })
  @ApiOperation({
    operationId: 'expensesVoid',
    summary: 'Anula un gasto activo',
    description:
      'Requiere administrador. Conserva la fecha, categoría, importe, descripción y responsable original. Registra usuario y fecha de anulación. Una segunda anulación devuelve 409.',
  })
  @ApiOkResponse({
    type: ExpenseDto,
    description: 'Gasto anulado conservando sus datos.',
  })
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'El gasto no existe.',
  })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'El gasto ya está anulado.',
  })
  void(
    @Param() params: ExpenseIdDto,
    @Body() _input: VoidExpenseDto,
    @CurrentUser() actor: AccessUser,
  ) {
    return this.expenses.void(params.id, actor.id);
  }
}
