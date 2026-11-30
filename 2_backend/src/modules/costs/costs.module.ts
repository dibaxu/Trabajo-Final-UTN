import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import {
  CostEstimatesController,
  CostSettingsController,
} from './costs.controller.js';
import { CostsService } from './costs.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [CostSettingsController, CostEstimatesController],
  providers: [CostsService],
  exports: [CostsService],
})
export class CostsModule {}
