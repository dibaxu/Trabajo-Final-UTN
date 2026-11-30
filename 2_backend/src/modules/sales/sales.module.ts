import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { CostsModule } from '../costs/costs.module.js';
import { SalesController } from './sales.controller.js';
import { SalesService } from './sales.service.js';

@Module({
  imports: [DatabaseModule, InventoryModule, CostsModule],
  controllers: [SalesController],
  providers: [SalesService],
})
export class SalesModule {}
