import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { LicensingController } from './licensing.controller';
import { LicensingGuard } from './licensing.guard';
import { LicensingService } from './licensing.service';

@Module({
  controllers: [LicensingController],
  providers: [
    LicensingService,
    {
      provide: APP_GUARD,
      useClass: LicensingGuard,
    },
  ],
  exports: [LicensingService],
})
export class LicensingModule {}
