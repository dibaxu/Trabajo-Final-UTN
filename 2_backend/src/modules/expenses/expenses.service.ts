import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service.js';
import type {
  CreateExpenseDto,
  ExpenseCategoryDto,
  ExpenseDto,
  ExpenseFiltersDto,
  UpdateExpenseDto,
} from './expenses.dto.js';

type QueryClient = Pick<DatabaseService, 'query'>;
type ExpenseRow = Omit<
  ExpenseDto,
  'id' | 'categoryId' | 'amount' | 'voidedAt' | 'createdAt' | 'updatedAt'
> & {
  id: string;
  categoryId: string;
  amount: string;
  voidedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const expenseQuery = `SELECT e.id, e.category_id AS "categoryId", c.name AS "categoryName",
  to_char(e.incurred_on, 'YYYY-MM-DD') AS "incurredOn", e.amount, e.description, e.status,
  e.created_by AS "createdBy", actor.display_name AS "createdByName",
  e.voided_by AS "voidedBy", voider.display_name AS "voidedByName", e.voided_at AS "voidedAt",
  e.created_at AS "createdAt", e.updated_at AS "updatedAt"
  FROM public.expenses e JOIN public.expense_categories c ON c.id = e.category_id
  JOIN public.profiles actor ON actor.id = e.created_by
  LEFT JOIN public.profiles voider ON voider.id = e.voided_by`;

function expenseId(value: string): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1)
    throw new RangeError('Identificador de gasto fuera del rango seguro.');
  return id;
}

function expenseView(row: ExpenseRow): ExpenseDto {
  return {
    ...row,
    id: expenseId(row.id),
    categoryId: expenseId(row.categoryId),
    amount: Number(row.amount),
    voidedAt: row.voidedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class ExpensesService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  async listCategories(): Promise<ExpenseCategoryDto[]> {
    const { rows } = await this.db.query<{
      id: string;
      name: string;
      isActive: boolean;
    }>(
      'SELECT id, name, is_active AS "isActive" FROM public.expense_categories ORDER BY lower(name), id',
    );
    return rows.map((row) => ({ ...row, id: expenseId(row.id) }));
  }

  async list(filters: ExpenseFiltersDto): Promise<ExpenseDto[]> {
    if (filters.from && filters.to && filters.from > filters.to) {
      throw new BadRequestException(
        'La fecha inicial debe ser anterior o igual a la final.',
      );
    }
    const { rows } = await this.db.query<ExpenseRow>(
      `${expenseQuery} WHERE ($1::date IS NULL OR e.incurred_on >= $1)
         AND ($2::date IS NULL OR e.incurred_on <= $2)
         AND ($3::bigint IS NULL OR e.category_id = $3)
         AND ($4::text IS NULL OR e.status = $4)
       ORDER BY e.incurred_on DESC, e.id DESC`,
      [filters.from, filters.to, filters.categoryId, filters.status],
    );
    return rows.map(expenseView);
  }

  get(id: number): Promise<ExpenseDto> {
    return this.findExpense(this.db, id);
  }

  create(input: CreateExpenseDto, actorId: string): Promise<ExpenseDto> {
    return this.db.transaction(async (client) => {
      await this.requireActiveCategory(client, input.categoryId);
      const {
        rows: [row],
      } = await client.query<{ id: string }>(
        `INSERT INTO public.expenses (category_id, incurred_on, amount, description, created_by)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [
          input.categoryId,
          input.incurredOn,
          input.amount,
          input.description?.trim() || null,
          actorId,
        ],
      );
      return this.findExpense(client, expenseId(row.id));
    });
  }

  async update(id: number, input: UpdateExpenseDto): Promise<ExpenseDto> {
    if (Object.values(input).every((value) => value === undefined)) {
      throw new BadRequestException(
        'Indicá al menos un campo para actualizar.',
      );
    }
    return this.db.transaction(async (client) => {
      const current = await this.lockActiveExpense(client, id);
      if (
        input.categoryId !== undefined &&
        String(input.categoryId) !== current.category_id
      ) {
        await this.requireActiveCategory(client, input.categoryId);
      }
      await client.query(
        `UPDATE public.expenses SET category_id = COALESCE($2, category_id), incurred_on = COALESCE($3::date, incurred_on),
         amount = COALESCE($4, amount), description = CASE WHEN $5::boolean THEN $6::text ELSE description END,
         updated_at = clock_timestamp() WHERE id = $1`,
        [
          id,
          input.categoryId,
          input.incurredOn,
          input.amount,
          input.description !== undefined,
          input.description?.trim() || null,
        ],
      );
      return this.findExpense(client, id);
    });
  }

  void(id: number, actorId: string): Promise<ExpenseDto> {
    return this.db.transaction(async (client) => {
      await this.lockActiveExpense(client, id);
      await client.query(
        `UPDATE public.expenses SET status = 'ANULADO', voided_by = $2, voided_at = clock_timestamp(),
         updated_at = clock_timestamp() WHERE id = $1`,
        [id, actorId],
      );
      return this.findExpense(client, id);
    });
  }

  private async lockActiveExpense(
    client: QueryClient,
    id: number,
  ): Promise<{ category_id: string }> {
    // Serializa edición y anulación para que un gasto anulado conserve su estado.
    const {
      rows: [row],
    } = await client.query<{
      category_id: string;
      status: ExpenseDto['status'];
    }>(
      'SELECT category_id, status FROM public.expenses WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!row) throw new NotFoundException('Gasto no encontrado.');
    if (row.status !== 'ACTIVO')
      throw new ConflictException('El gasto está anulado.');
    return row;
  }

  private async requireActiveCategory(
    client: QueryClient,
    id: number,
  ): Promise<void> {
    const {
      rows: [row],
    } = await client.query<{ is_active: boolean }>(
      'SELECT is_active FROM public.expense_categories WHERE id = $1 FOR SHARE',
      [id],
    );
    if (!row)
      throw new BadRequestException('La categoría seleccionada no existe.');
    if (!row.is_active)
      throw new BadRequestException('La categoría seleccionada está inactiva.');
  }

  private async findExpense(
    client: QueryClient,
    id: number,
  ): Promise<ExpenseDto> {
    const {
      rows: [row],
    } = await client.query<ExpenseRow>(`${expenseQuery} WHERE e.id = $1`, [id]);
    if (!row) throw new NotFoundException('Gasto no encontrado.');
    return expenseView(row);
  }
}
