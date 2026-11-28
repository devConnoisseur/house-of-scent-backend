import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let controller: HealthController;
  const prismaMock = {
    $queryRaw: jest.fn(),
  };

  beforeEach(async () => {
    prismaMock.$queryRaw.mockReset();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: PrismaService, useValue: prismaMock }],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('reports that the API process is alive', () => {
    const result = controller.live();

    expect(result.status).toBe('ok');
    expect(result.service).toBe('house-of-scent-backend');
    expect(result.timestamp).toBeDefined();
  });

  it('reports database readiness when PostgreSQL responds', async () => {
    prismaMock.$queryRaw.mockResolvedValueOnce([{ '?column?': 1 }]);

    const result = await controller.ready();

    expect(result.status).toBe('ok');
    expect(result.database).toBe('connected');
  });

  it('returns a service unavailable error when PostgreSQL is down', async () => {
    prismaMock.$queryRaw.mockRejectedValueOnce(new Error('database unavailable'));

    await expect(controller.ready()).rejects.toMatchObject({
      status: 503,
    });
  });
});
