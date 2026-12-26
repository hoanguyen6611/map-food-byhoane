import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type {
  FeedResponse,
  MyReviewListResponse,
  ReviewDto,
  ReviewListResponse,
  ReviewReplyDto,
  ReviewReplyListResponse,
  ToggleHelpfulResponse,
} from '@foodmap/shared-types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RateLimitGuard } from '../auth/guards/rate-limit.guard';
import { RateLimit } from '../auth/decorators/rate-limit.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload, RequestUser } from '../auth/auth.types';
import { ReviewService } from './review.service';
import { CreateReviewDto } from './dto/create-review.dto';
import { UpdateReviewDto } from './dto/update-review.dto';
import { ReviewListQueryDto } from './dto/review-list-query.dto';
import { MyReviewListQueryDto } from './dto/my-review-list-query.dto';
import { CreateReviewReplyDto } from './dto/create-review-reply.dto';

@ApiTags('Reviews')
@ApiBearerAuth('access-token')
@Controller('reviews')
export class ReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  // Rate-limited per docs/09-testing-plan.md §4 Security Checklist ("review
  // submission" is explicitly listed) — 10/hour per IP is generous for a
  // real user, tight enough to blunt a review-spam script.
  @Post()
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ limit: 10, windowSeconds: 3600, keyPrefix: 'review-create' })
  create(
    @Body() dto: CreateReviewDto,
    @CurrentUser() user: RequestUser,
  ): Promise<ReviewDto> {
    return this.reviewService.create(dto, user.id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateReviewDto,
    @CurrentUser() user: RequestUser,
  ): Promise<ReviewDto> {
    return this.reviewService.update(id, dto, user.id);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<void> {
    await this.reviewService.remove(id, user.id);
  }

  @Post(':id/helpful')
  @UseGuards(JwtAuthGuard)
  toggleHelpful(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<ToggleHelpfulResponse> {
    return this.reviewService.toggleHelpful(id, user.id);
  }

  @Get(':id/replies')
  listReplies(@Param('id') id: string): Promise<ReviewReplyListResponse> {
    return this.reviewService.listReplies(id);
  }

  @Post(':id/replies')
  @UseGuards(JwtAuthGuard)
  createReply(
    @Param('id') id: string,
    @Body() dto: CreateReviewReplyDto,
    @CurrentUser() user: RequestUser,
  ): Promise<ReviewReplyDto> {
    return this.reviewService.createReply(id, user.id, dto.body);
  }

  @Delete(':id/replies/:replyId')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeReply(
    @Param('id') id: string,
    @Param('replyId') replyId: string,
    @CurrentUser() user: RequestUser,
  ): Promise<void> {
    await this.reviewService.removeReply(id, replyId, user.id);
  }
}

// Separate controller (not nested under RestaurantController) so
// RestaurantModule doesn't need to depend on ReviewModule for this one
// route — public, no auth required. A bearer token is optional and only
// personalizes `viewerHasMarkedHelpful`.
@ApiTags('Reviews')
@Controller('restaurants/:restaurantId/reviews')
export class RestaurantReviewController {
  constructor(
    private readonly reviewService: ReviewService,
    private readonly jwt: JwtService,
  ) {}

  @Get()
  list(
    @Param('restaurantId') restaurantId: string,
    @Query() query: ReviewListQueryDto,
    @Headers('authorization') authHeader?: string,
  ): Promise<ReviewListResponse> {
    return this.reviewService.listForRestaurant(
      restaurantId,
      query,
      this.extractViewerId(authHeader),
    );
  }

  // Unlike the other optional-auth routes, a token that IS sent but no longer
  // verifies gets a 401 instead of a silent "anonymous" answer: that would
  // show the viewer's own votes as not cast, and their next tap would remove
  // the vote. The 401 makes clients refresh the 15-minute token and retry.
  private extractViewerId(authHeader?: string): string | undefined {
    if (!authHeader?.startsWith('Bearer ')) return undefined;
    try {
      return this.jwt.verify<JwtPayload>(authHeader.slice('Bearer '.length))
        .sub;
    } catch {
      throw new UnauthorizedException('Phiên đăng nhập đã hết hạn');
    }
  }
}

// Separate controller (not nested under `reviews`) for the same reason
// FavoriteController/NotificationController live at `me/...` paths — this
// is a profile-scoped route, not a review-resource route.
@ApiTags('My Reviews')
@ApiBearerAuth('access-token')
@Controller('me/reviews')
@UseGuards(JwtAuthGuard)
export class MyReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  @Get()
  listMine(
    @CurrentUser() user: RequestUser,
    @Query() query: MyReviewListQueryDto,
  ): Promise<MyReviewListResponse> {
    return this.reviewService.listMine(user.id, query.page, query.pageSize);
  }
}

// Separate controller (not nested under `me/reviews`) for the same reason
// MyReviewController itself isn't nested under `reviews` — `me/feed` is its
// own profile-scoped resource, not a review-resource route.
@ApiTags('Feed')
@ApiBearerAuth('access-token')
@Controller('me/feed')
@UseGuards(JwtAuthGuard)
export class FeedController {
  constructor(private readonly reviewService: ReviewService) {}

  @Get()
  listFeed(
    @CurrentUser() user: RequestUser,
    @Query() query: MyReviewListQueryDto,
  ): Promise<FeedResponse> {
    return this.reviewService.listFeedForUser(user.id, query.page, query.pageSize);
  }
}
