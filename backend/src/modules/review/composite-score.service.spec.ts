import { Prisma } from '@prisma/client';
import { CompositeScoreService } from './composite-score.service';

function make(before: { compositeScore: Prisma.Decimal | null; reviewCount: number } | null, count = 3, avg = 4) {
  const prisma = {
    review: {
      aggregate: jest
        .fn()
        .mockResolvedValueOnce({ _avg: { overallRating: avg }, _count: { _all: count } })
        .mockResolvedValueOnce({ _avg: { overallRating: 3.5 } }),
      findFirst: jest.fn().mockResolvedValue({ createdAt: new Date() }),
    },
    restaurantStatus: {
      findUnique: jest.fn().mockResolvedValue(before),
      update: jest.fn().mockResolvedValue({}),
    },
    restaurant: { findUnique: jest.fn().mockResolvedValue({ slug: 'pho-hoa' }) },
  };
  const web = { revalidate: jest.fn().mockResolvedValue(undefined) };
  const service = new CompositeScoreService(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    prisma as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { add: jest.fn() } as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { regenerateIfNeeded: jest.fn() } as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { get: jest.fn().mockResolvedValue({ minVotesThreshold: 5 }) } as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    web as any,
  );
  return { service, web, prisma };
}

const flush = () => new Promise((r) => setImmediate(r));
// v=3, R=4, C=3.5, m=5 → (3/8)*4 + (5/8)*3.5 = 3.6875 → "3.69"
const SAME = { compositeScore: new Prisma.Decimal('3.69'), reviewCount: 3 };

describe('CompositeScoreService web revalidation', () => {
  it('event-driven recompute always refreshes the restaurant pages (review list changed)', async () => {
    const { service, web } = make(SAME);
    await service.recompute('r1');
    await flush();
    expect(web.revalidate).toHaveBeenCalledWith(['restaurants', 'restaurant:r1', 'restaurant:pho-hoa']);
  });

  it('scheduled sweep skips unchanged restaurants', async () => {
    const { service, web } = make(SAME);
    await service.recompute('r1', { revalidate: false });
    await flush();
    expect(web.revalidate).not.toHaveBeenCalled();
  });

  it('scheduled sweep still refreshes when the count or score moved', async () => {
    const { service, web } = make({ compositeScore: new Prisma.Decimal('3.60'), reviewCount: 2 });
    await service.recompute('r1', { revalidate: false });
    await flush();
    expect(web.revalidate).toHaveBeenCalledTimes(1);
  });
});
