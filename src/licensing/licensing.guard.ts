import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { LicensingService } from './licensing.service';

const LICENSE_EXEMPT_PATHS = new Set([
  '/api/v1/health/live',
  '/api/v1/health/ready',
  '/api/v1/admin/licensing/status',
  '/api/v1/admin/licensing/activate',
  '/api/v1/public/branding',
]);

@Injectable()
export class LicensingGuard implements CanActivate {
  constructor(private readonly licensing: LicensingService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const path = request.path.split('?')[0];

    if (LICENSE_EXEMPT_PATHS.has(path)) return true;
    await this.licensing.assertLicensed();
    return true;
  }
}
