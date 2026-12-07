import { ExecutionContext } from '@nestjs/common';
import { LicensingGuard } from './licensing.guard';

describe('LicensingGuard', () => {
  const licensing = { assertLicensed: jest.fn() };
  const guard = new LicensingGuard(licensing as any);

  const contextFor = (path: string) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ path }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => jest.clearAllMocks());

  it('allows the public branding endpoint before license activation', async () => {
    await expect(guard.canActivate(contextFor('/api/v1/public/branding'))).resolves.toBe(true);
    expect(licensing.assertLicensed).not.toHaveBeenCalled();
  });

  it('still enforces the license for protected application endpoints', async () => {
    licensing.assertLicensed.mockResolvedValue(undefined);
    await expect(guard.canActivate(contextFor('/api/v1/admin/products'))).resolves.toBe(true);
    expect(licensing.assertLicensed).toHaveBeenCalledTimes(1);
  });
});
