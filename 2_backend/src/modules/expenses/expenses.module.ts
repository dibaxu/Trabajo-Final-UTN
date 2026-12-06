import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import {
  ExpenseCategoriesController,
  ExpensesController,
} from './expenses.controller.js';
import { ExpensesService } from './expenses.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [ExpenseCategoriesController, ExpensesController],
  providers: [ExpensesService],
})
export class ExpensesModule {}
