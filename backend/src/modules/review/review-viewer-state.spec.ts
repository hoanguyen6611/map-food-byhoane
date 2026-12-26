import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { PrismaService } from '../../prisma/prisma.service';
import { RestaurantReviewController } from './review.controller';
import { ReviewService } from './review.service';

describe('viewerHasMarkedHelpful on GET /restaurants/:id/reviews', () => {
  const jwt = new JwtService({ secret: 'test-secret' });

  function makeController() {
    const listForRestaurant = jest.fn().mockResolvedValue({ items: [] });
    const controller = new RestaurantReviewController(
      { listForRestaurant } as unknown as ReviewService,
      jwt,
    );
    return { controller, listForRestaurant };
  }

  it('passes no viewer for a signed-out request', async () => {
    const { controller, listForRestaurant } = makeController();
    await controller.list('r1', {});
    expect(listForRestaurant).toHaveBeenCalledWith('r1', {}, undefined);
  });

  it('passes the token owner as the viewer', async () => {
    const { controller, listForRestaurant } = makeController();
    await controller.list('r1', {}, `Bearer ${jwt.sign({ sub: 'user-1' })}`);
    expect(listForRestaurant).toHaveBeenCalledWith('r1', {}, 'user-1');
  });

  it('answers 401 for an expired token so clients refresh and retry', () => {
    const { controller, listForRestaurant } = makeController();
    const expired = jwt.sign({ sub: 'user-1' }, { expiresIn: -10 });
    expect(() => controller.list('r1', {}, `Bearer ${expired}`)).toThrow(
      UnauthorizedException,
    );
    expect(listForRestaurant).not.toHaveBeenCalled();
  });

  it("marks only the viewer's own votes", async () => {
    const row = (id: string) => ({
      id,
      restaurantId: 'r1',
      userId: 'author',
      user: { id: 'author', profile: null },
      ratings: [],
      dishesOrdered: [],
      overallRating: 5,
      status: 'published',
      createdAt: new Date(),
      visitedAt: null,
      editedAt: null,
    });
    const findVotes = jest.fn().mockResolvedValue([{ reviewId: 'a' }]);
    const prisma = {
      review: {
        findMany: jest.fn().mockResolvedValue([row('a'), row('b')]),
        count: jest.fn().mockResolvedValue(2),
      },
      reviewCriteria: { findMany: jest.fn().mockResolvedValue([]) },
      reviewRating: {
        findMany: jest.fn().mockResolvedValue([]),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      photo: { findMany: jest.fn().mockResolvedValue([]) },
      reviewHelpfulVote: {
        groupBy: jest.fn().mockResolvedValue([
          { reviewId: 'a', _count: { _all: 2 } },
          { reviewId: 'b', _count: { _all: 1 } },
        ]),
        findMany: findVotes,
      },
      reviewReply: { groupBy: jest.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;
    const service = Object.create(ReviewService.prototype) as ReviewService;
    Object.assign(service, { prisma });

    const forViewer = await service.listForRestaurant('r1', {}, 'user-1');
    expect(forViewer.items.map((i) => i.viewerHasMarkedHelpful)).toEqual([
      true,
      false,
    ]);
    expect(forViewer.items.map((i) => i.helpfulCount)).toEqual([2, 1]);

    findVotes.mockClear();
    const anonymous = await service.listForRestaurant('r1', {});
    expect(anonymous.items.some((i) => i.viewerHasMarkedHelpful)).toBe(false);
    expect(findVotes).not.toHaveBeenCalled();
  });
});
