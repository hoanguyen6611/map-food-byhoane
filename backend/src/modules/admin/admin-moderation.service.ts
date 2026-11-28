import { CompositeScoreService } from '../review/composite-score.service';
import { WebRevalidationService } from '../revalidation/web-revalidation.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, ModerationResult } from '@prisma/client';
import type {
  AdminModerationDetailDto,
  AdminModerationQueueItemDto,
  ModerationDecision,
  NotificationDeepLink,
  NotificationType,
  Paginated,
  ReportDto,
} from '@foodmap/shared-types';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { ReportService } from '../moderation/report.service';
import { ContributionFinalizeService } from '../contribution/contribution-finalize.service';
import { S3Service } from '../media/s3.service';
import { assertDecisionAllowed } from '../moderation/moderation-decision.util';
import { AuditLogService } from './audit-log.service';
import type { AdminModerationQueryDto } from './dto/admin-moderation-query.dto';
import type { ModerationDecisionDto } from './dto/moderation-decision.dto';

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;

const CONTENT_KIND_LABELS: Record<string, string> = {
  review: 'Đánh giá',
  new_restaurant: 'Quán mới',
  edit_suggestion: 'Chỉnh sửa',
  status_update: 'Cập nhật trạng thái',
  closure_report: 'Báo cáo đóng cửa',
  owner_claim: 'Yêu cầu làm chủ quán',
  photo: 'Ảnh',
  video: 'Video',
  restaurant: 'Nhà hàng bị báo cáo',
};

// User-facing notification copy for a contribution decision, one entry per
// `ContributionType` — every type used to share one generic "Nội dung của
// bạn..." template (decisionTitle/decisionDefaultBody below), which reads
// the same whether you submitted a whole new restaurant, an edit, a
// status update, or a closure report. `subject` becomes the notification
// title's subject clause (see decisionTitle); the three body fields are the
// notification body per decision.
const CONTRIBUTION_NOTIFICATION_COPY: Record<
  string,
  {
    subject: (restaurantName: string) => string;
    approvedBody: (restaurantName: string) => string;
    rejectedBody: (restaurantName: string) => string;
    editRequestedBody: (restaurantName: string) => string;
  }
> = {
  new_restaurant: {
    subject: (name) => `Quán "${name}" bạn đóng góp`,
    approvedBody: (name) => `${name} đã được duyệt và hiển thị công khai trên Bản Đồ Ẩm Thực.`,
    rejectedBody: (name) => `Quán "${name}" bạn gửi không đáp ứng tiêu chuẩn cộng đồng.`,
    editRequestedBody: (name) => `Vui lòng bổ sung/chỉnh sửa thông tin quán "${name}" và gửi lại.`,
  },
  edit_suggestion: {
    subject: (name) => `Đề xuất chỉnh sửa của bạn về ${name}`,
    approvedBody: (name) => `Thông tin bạn cập nhật cho ${name} đã được áp dụng.`,
    rejectedBody: (name) => `Đề xuất chỉnh sửa cho ${name} không được áp dụng.`,
    editRequestedBody: (name) => `Vui lòng chỉnh sửa đề xuất của bạn về ${name} và gửi lại.`,
  },
  status_update: {
    subject: (name) => `Cập nhật trạng thái của bạn về ${name}`,
    approvedBody: (name) => `Cập nhật trạng thái bạn gửi cho ${name} đã được áp dụng.`,
    rejectedBody: (name) => `Cập nhật trạng thái cho ${name} không được áp dụng.`,
    editRequestedBody: (name) => `Vui lòng chỉnh sửa cập nhật trạng thái của bạn về ${name} và gửi lại.`,
  },
  closure_report: {
    subject: (name) => `Báo cáo đóng cửa của bạn về ${name}`,
    approvedBody: (name) => `Cảm ơn bạn đã báo cáo — ${name} đã được cập nhật trạng thái đóng cửa.`,
    rejectedBody: (name) => `Báo cáo đóng cửa về ${name} không được xác nhận.`,
    editRequestedBody: (name) => `Vui lòng bổ sung thông tin cho báo cáo đóng cửa về ${name} và gửi lại.`,
  },
  owner_claim: {
    subject: (name) => `Yêu cầu làm chủ quán "${name}"`,
    approvedBody: (name) =>
      `Yêu cầu làm chủ quán "${name}" đã được duyệt. Vui lòng đăng xuất và đăng nhập lại vào Admin Portal để quản lý quán của bạn.`,
    rejectedBody: (name) => `Yêu cầu làm chủ quán "${name}" không được chấp nhận.`,
    editRequestedBody: (name) => `Vui lòng bổ sung thông tin xác minh cho yêu cầu làm chủ quán "${name}" và gửi lại.`,
  },
};

@Injectable()
export class AdminModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly notificationService: NotificationService,
    private readonly reportService: ReportService,
    private readonly contributionFinalizeService: ContributionFinalizeService,
    private readonly s3: S3Service,
    private readonly compositeScoreService: CompositeScoreService,
    private readonly webRevalidation: WebRevalidationService,
  ) {}

  async list(
    query: AdminModerationQueryDto,
  ): Promise<Paginated<AdminModerationQueueItemDto>> {
    const page = query.page ?? DEFAULT_PAGE;
    const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
    // Defaults to 'pending' — the queue's whole point is surfacing
    // undecided items; an explicit `decision` filter opts into history.
    const where: Prisma.ModerationResultWhereInput = {
      ...(query.targetType ? { targetType: query.targetType } : {}),
      decision: query.decision ?? 'pending',
    };

    if (query.hasReports) {
      // Report has no FK to ModerationResult — the two are linked only by
      // matching (targetType, targetId) (ReportService.ensureQueueVisible),
      // so "narrow to reported rows" means resolving that match ourselves:
      // fetch which targets currently have an open report, group their ids
      // by type, then OR those groups into the queue's own where-clause.
      const reportedTargets = await this.prisma.report.findMany({
        where: { status: { in: ['open', 'escalated'] } },
        select: { targetType: true, targetId: true },
        distinct: ['targetType', 'targetId'],
      });
      const idsByType = new Map<string, string[]>();
      for (const { targetType, targetId } of reportedTargets) {
        const ids = idsByType.get(targetType) ?? [];
        ids.push(targetId);
        idsByType.set(targetType, ids);
      }
      where.OR = Array.from(idsByType.entries()).map(([targetType, targetIds]) => ({
        targetType: targetType as AdminModerationQueryDto['targetType'],
        targetId: { in: targetIds },
      }));
      // No open reports at all — short-circuit rather than let an empty OR
      // array (which Prisma treats as "match nothing" anyway, but relying on
      // that would be a subtle, undocumented behavior to depend on).
      if (where.OR.length === 0) {
        return { items: [], total: 0, page, pageSize };
      }
    }

    const [rows, total] = await Promise.all([
      this.prisma.moderationResult.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.moderationResult.count({ where }),
    ]);

    const items = await Promise.all(
      rows.map((row) => this.buildQueueItem(row)),
    );
    return { items, total, page, pageSize };
  }

  /**
   * "Xem chi tiết" — the full submission behind a queue row's one-line
   * `contentSummary`, fetched only when an admin actually opens it (not
   * bundled into `list()`, which stays cheap for a page of 20 rows).
   */
  async getDetail(moderationResultId: string): Promise<AdminModerationDetailDto> {
    const moderationResult = await this.prisma.moderationResult.findUnique({
      where: { id: moderationResultId },
    });
    if (!moderationResult) {
      throw new NotFoundException('Không tìm thấy mục kiểm duyệt');
    }

    switch (moderationResult.targetType) {
      case 'contribution': {
        const contribution = await this.prisma.contribution.findUnique({
          where: { id: moderationResult.targetId },
          include: { targetRestaurant: true, editSuggestion: true },
        });
        if (!contribution) {
          throw new NotFoundException('Không tìm thấy nội dung đóng góp');
        }
        const payload = (contribution.payload ?? {}) as Record<string, unknown>;
        const photoIds = Array.isArray(payload.photoIds) ? (payload.photoIds as string[]) : [];
        // owner_claim's proof photos use their own key name (clearer intent
        // for whoever reviews the claim) rather than reusing `photoUrls` —
        // both are the same "externally-hosted photo URL" shape, so both
        // feed the same generic `photos` array below.
        const photoUrls = [
          ...(Array.isArray(payload.photoUrls) ? (payload.photoUrls as string[]) : []),
          ...(Array.isArray(payload.proofPhotoUrls) ? (payload.proofPhotoUrls as string[]) : []),
        ];
        const attachedPhotos = photoIds.length
          ? await this.prisma.photo.findMany({ where: { id: { in: photoIds } } })
          : [];
        return {
          kind: 'contribution',
          contributionType: contribution.type,
          targetRestaurantId: contribution.targetRestaurantId,
          targetRestaurantName: contribution.targetRestaurant?.name ?? null,
          payload,
          oldValue: contribution.editSuggestion?.oldValue ?? undefined,
          photos: [
            ...attachedPhotos.map((p) => ({ id: p.id, url: this.s3.publicUrl(p.storageKey) })),
            ...photoUrls.map((url, i) => ({ id: `external-${i}`, url })),
          ],
        };
      }
      case 'photo': {
        const photo = await this.prisma.photo.findUnique({
          where: { id: moderationResult.targetId },
          include: { uploader: { include: { profile: true } } },
        });
        if (!photo) {
          throw new NotFoundException('Không tìm thấy ảnh');
        }
        return {
          kind: 'photo',
          url: this.s3.publicUrl(photo.storageKey),
          uploaderDisplayName: photo.uploader?.profile?.displayName ?? 'Người dùng ẩn danh',
        };
      }
      case 'review': {
        const review = await this.prisma.review.findUnique({
          where: { id: moderationResult.targetId },
          include: {
            restaurant: { select: { name: true } },
            ratings: { include: { criteria: true } },
          },
        });
        if (!review) {
          throw new NotFoundException('Không tìm thấy đánh giá');
        }
        const reviewPhotos = await this.prisma.photo.findMany({
          where: { ownerType: 'review', ownerId: review.id, deletedAt: null },
        });
        return {
          kind: 'review',
          restaurantName: review.restaurant.name,
          overallRating: review.overallRating,
          comment: review.comment,
          ratings: review.ratings.map((r) => ({ criteriaCode: r.criteria.code, score: r.score })),
          photos: reviewPhotos.map((p) => ({ id: p.id, url: this.s3.publicUrl(p.storageKey) })),
        };
      }
      case 'restaurant': {
        const restaurant = await this.prisma.restaurant.findUnique({
          where: { id: moderationResult.targetId },
          include: { address: true, category: true },
        });
        if (!restaurant) {
          throw new NotFoundException('Không tìm thấy quán ăn');
        }
        return {
          kind: 'restaurant',
          name: restaurant.name,
          fullAddressText: restaurant.address.fullAddressText,
          categoryCode: restaurant.category.code,
        };
      }
      default:
        throw new BadRequestException(`Không hỗ trợ xem chi tiết cho loại "${moderationResult.targetType}"`);
    }
  }

  /**
   * The one action endpoint (approve/reject/request-edit). `reason` is
   * required unless approving — enforced here (server-side), mirrored
   * client-side in admin-web. Both `moderator` and `admin` can call this
   * (no @Roles override, unlike restaurant hard-delete) per the doc.
   */
  async decide(
    moderationResultId: string,
    dto: ModerationDecisionDto,
    actorId: string,
  ): Promise<void> {
    if (dto.decision !== 'approved' && !dto.reason) {
      throw new BadRequestException(
        'Cần nhập lý do khi từ chối hoặc yêu cầu chỉnh sửa.',
      );
    }

    const moderationResult = await this.prisma.moderationResult.findUnique({
      where: { id: moderationResultId },
    });
    if (!moderationResult) {
      throw new NotFoundException('Không tìm thấy mục kiểm duyệt');
    }
    if (moderationResult.decision !== 'pending') {
      throw new ConflictException('Nội dung này đã được xử lý.');
    }

    assertDecisionAllowed(
      {
        recommendedAction: moderationResult.recommendedAction,
        riskScore: Number(moderationResult.riskScore),
      },
      dto.decision,
      actorId,
    );

    await this.prisma.moderationResult.update({
      where: { id: moderationResultId },
      data: {
        decision: dto.decision,
        decidedBy: actorId,
        decidedAt: new Date(),
      },
    });

    const sideEffect = await this.applyTargetSideEffect(
      moderationResult,
      dto.decision,
      actorId,
    );

    await this.auditLog.record({
      actorId,
      action: `moderation.${dto.decision}`,
      targetType: moderationResult.targetType,
      targetId: moderationResult.targetId,
      beforeState: { decision: 'pending' },
      afterState: { decision: dto.decision, reason: dto.reason },
    });

    if (sideEffect) {
      const isApprovedReview =
        moderationResult.targetType === 'review' && dto.decision === 'approved';
      const notificationType: NotificationType =
        moderationResult.targetType === 'review'
          ? 'moderation_result'
          : 'contribution_status';
      await this.notificationService.create(
        sideEffect.contributorUserId,
        notificationType,
        {
          title:
            isApprovedReview && sideEffect.restaurantName
              ? 'Đánh giá của bạn được duyệt'
              : this.decisionTitle(dto.decision, sideEffect.restaurantName, sideEffect.contributionType),
          body:
            dto.reason ??
            (isApprovedReview && sideEffect.restaurantName
              ? `${sideEffect.restaurantName} — đánh giá ${sideEffect.overallRating} sao của bạn đã hiển thị trên trang quán.`
              : this.decisionDefaultBody(dto.decision, sideEffect.restaurantName, sideEffect.contributionType)),
          deepLink: sideEffect.deepLink,
        },
      );
    }
  }

  /**
   * Returns the contributor's userId + a deep link the mobile app can
   * actually navigate with, or null if the target no longer exists.
   * Gap-fix: this used to send `{screen: 'RestaurantDetail', reviewId}` for
   * reviews — 'RestaurantDetail' needs a `restaurantId` param, not
   * `reviewId`, so NotificationsScreen's NAVIGABLE_SCREENS check (which only
   * ever recognized 'Reviews') could never match it; tapping either real
   * notification type just marked it read and never navigated anywhere.
   */
  private async applyTargetSideEffect(
    moderationResult: ModerationResult,
    decision: 'approved' | 'rejected' | 'edit_requested',
    actorId: string,
  ): Promise<{
    contributorUserId: string;
    deepLink: NotificationDeepLink;
    // The restaurant this decision is actually about — lets the
    // notification say "your review of Cà Phê Phin Cũ was approved"
    // instead of a generic "your content was approved" with no way to tell
    // which of the user's several submissions it refers to.
    restaurantName?: string;
    // Review-only — lets an approved-review notification say "your 5-star
    // review is now live" instead of the generic wording every other
    // decision/target type shares.
    overallRating?: number;
    // Contribution-only — `ContributionType` (new_restaurant/edit_suggestion/
    // status_update/closure_report), lets decisionTitle/decisionDefaultBody
    // pick CONTRIBUTION_NOTIFICATION_COPY instead of one shared generic
    // template for every contribution type.
    contributionType?: string;
  } | null> {
    switch (moderationResult.targetType) {
      case 'review': {
        const review = await this.prisma.review.findUnique({
          where: { id: moderationResult.targetId },
          include: { restaurant: { select: { name: true } } },
        });
        if (!review) return null;
        const status =
          decision === 'approved'
            ? 'published'
            : decision === 'rejected'
              ? 'rejected'
              : 'pending';
        await this.prisma.review.update({
          where: { id: moderationResult.targetId },
          data: { status },
        });
        // Publishing (or un-publishing) a review changes the restaurant's
        // review count/score and its public review list — recompute, which
        // also refreshes the web's cached pages. Previously nothing did this,
        // so an approved review waited for the 6-hourly reconcile sweep.
        await this.compositeScoreService.enqueueRecompute(review.restaurantId);
        // 'Reviews' (restaurantId) — the only screen NotificationsScreen's
        // NAVIGABLE_SCREENS actually recognizes; the review's own id isn't a
        // navigable target on its own.
        return {
          contributorUserId: review.userId,
          deepLink: { screen: 'Reviews', restaurantId: review.restaurantId },
          restaurantName: review.restaurant.name,
          overallRating: review.overallRating,
        };
      }
      case 'contribution': {
        const contribution = await this.prisma.contribution.findUnique({
          where: { id: moderationResult.targetId },
          include: { targetRestaurant: { select: { name: true } } },
        });
        if (!contribution) return null;
        await this.contributionFinalizeService.applyModeratorDecision(
          moderationResult.targetId,
          {
            recommendedAction: moderationResult.recommendedAction,
            riskScore: Number(moderationResult.riskScore),
          },
          decision,
          actorId,
        );
        return {
          contributorUserId: contribution.userId,
          deepLink: {
            screen: 'SubmissionStatus',
            contributionId: contribution.id,
            // Lets a client resolve straight to the restaurant's detail
            // page (once published) instead of only a submission-status
            // screen — GET /restaurants/:id only returns it once its own
            // publicationStatus is 'published', so a rejected/still-pending
            // one naturally 404s there rather than needing a separate check.
            restaurantId: contribution.targetRestaurantId ?? undefined,
          },
          restaurantName: contribution.targetRestaurant?.name,
          contributionType: contribution.type,
        };
      }
      case 'photo': {
        const photo = await this.prisma.photo.findUnique({
          where: { id: moderationResult.targetId },
        });
        if (!photo) return null;
        if (decision === 'rejected') {
          // deletedAt already hides it from every photo query (all filter
          // deletedAt: null) — status is set too, purely for an honest audit
          // trail on the row itself.
          await this.prisma.photo.update({
            where: { id: moderationResult.targetId },
            data: { status: 'rejected', deletedAt: new Date() },
          });
        } else if (decision === 'approved') {
          await this.prisma.photo.update({
            where: { id: moderationResult.targetId },
            data: { status: 'approved' },
          });
        }
        void this.revalidatePhotoRestaurant(photo.ownerType, photo.ownerId);
        // No user notification for photo decisions — there's no mobile
        // screen to deep-link a bare photo status into (unlike review/
        // contribution, which have Reviews/SubmissionStatus). Sending one
        // anyway would just recreate the exact bug this method now fixes,
        // for a third case.
        return null;
      }
      default:
        return null;
    }
  }

  private decisionTitle(
    decision: ModerationDecision,
    restaurantName?: string,
    contributionType?: string,
  ): string {
    if (!restaurantName) {
      // Target was deleted/unresolvable by the time the notification was
      // built — fall back to the old generic wording rather than a title
      // with a visible gap in it.
      switch (decision) {
        case 'approved':
          return 'Nội dung của bạn đã được duyệt';
        case 'rejected':
          return 'Nội dung của bạn đã bị từ chối';
        case 'edit_requested':
          return 'Nội dung của bạn cần chỉnh sửa';
        default:
          return 'Cập nhật trạng thái nội dung';
      }
    }
    const copy = contributionType ? CONTRIBUTION_NOTIFICATION_COPY[contributionType] : undefined;
    const subject = copy ? copy.subject(restaurantName) : `Nội dung của bạn về ${restaurantName}`;
    switch (decision) {
      case 'approved':
        return `${subject} đã được duyệt`;
      case 'rejected':
        return `${subject} đã bị từ chối`;
      case 'edit_requested':
        return `${subject} cần chỉnh sửa`;
      default:
        return `Cập nhật trạng thái: ${subject}`;
    }
  }

  private decisionDefaultBody(
    decision: ModerationDecision,
    restaurantName?: string,
    contributionType?: string,
  ): string {
    const copy = contributionType ? CONTRIBUTION_NOTIFICATION_COPY[contributionType] : undefined;
    if (copy && restaurantName) {
      switch (decision) {
        case 'approved':
          return copy.approvedBody(restaurantName);
        case 'rejected':
          return copy.rejectedBody(restaurantName);
        case 'edit_requested':
          return copy.editRequestedBody(restaurantName);
        default:
          return '';
      }
    }
    const place = restaurantName ? ` cho ${restaurantName}` : '';
    switch (decision) {
      case 'approved':
        return `Nội dung bạn gửi${place} đã được kiểm duyệt và duyệt thành công.`;
      case 'rejected':
        return `Nội dung bạn gửi${place} không đáp ứng tiêu chuẩn cộng đồng.`;
      case 'edit_requested':
        return `Vui lòng chỉnh sửa và gửi lại nội dung${place}.`;
      default:
        return '';
    }
  }

  private async buildQueueItem(
    moderationResult: ModerationResult,
  ): Promise<AdminModerationQueueItemDto> {
    let contentKind = moderationResult.targetType as string;
    let contentSummary = '';
    let submitterDisplayName = 'Người dùng ẩn danh';
    let relatedReports: ReportDto[] = [];

    switch (moderationResult.targetType) {
      case 'review': {
        const review = await this.prisma.review.findUnique({
          where: { id: moderationResult.targetId },
          include: { user: { include: { profile: true } } },
        });
        contentSummary = review?.comment ?? '(Không có bình luận)';
        submitterDisplayName =
          review?.user.profile?.displayName ?? submitterDisplayName;
        relatedReports = await this.reportService.findByTarget(
          'review',
          moderationResult.targetId,
        );
        break;
      }
      case 'contribution': {
        const contribution = await this.prisma.contribution.findUnique({
          where: { id: moderationResult.targetId },
          include: {
            user: { include: { profile: true } },
            targetRestaurant: true,
          },
        });
        if (contribution) {
          contentKind = contribution.type;
          submitterDisplayName =
            contribution.user.profile?.displayName ?? submitterDisplayName;
          contentSummary = this.summarizeContribution(contribution);
          if (contribution.targetRestaurantId) {
            relatedReports = await this.reportService.findByTarget(
              'restaurant',
              contribution.targetRestaurantId,
            );
          }
        }
        break;
      }
      case 'photo': {
        const photo = await this.prisma.photo.findUnique({
          where: { id: moderationResult.targetId },
          include: { uploader: { include: { profile: true } } },
        });
        contentSummary = photo?.storageKey ?? '(Không tìm thấy ảnh)';
        submitterDisplayName =
          photo?.uploader?.profile?.displayName ?? submitterDisplayName;
        break;
      }
      case 'video':
        contentSummary = '(Video chưa được hỗ trợ)';
        break;
      case 'restaurant': {
        // No single "submitter" for an already-published restaurant being
        // reported — submitterDisplayName stays the generic default.
        const restaurant = await this.prisma.restaurant.findUnique({
          where: { id: moderationResult.targetId },
        });
        contentSummary = restaurant?.name ?? '(Không tìm thấy quán)';
        relatedReports = await this.reportService.findByTarget(
          'restaurant',
          moderationResult.targetId,
        );
        break;
      }
    }

    return {
      id: moderationResult.id,
      targetType: moderationResult.targetType,
      targetId: moderationResult.targetId,
      contentKind: CONTENT_KIND_LABELS[contentKind] ?? contentKind,
      contentSummary,
      submitterDisplayName,
      submittedAt: moderationResult.createdAt.toISOString(),
      riskScore: Number(moderationResult.riskScore),
      labels: moderationResult.labels,
      aiReason: moderationResult.aiReason,
      recommendedAction: moderationResult.recommendedAction,
      decision: moderationResult.decision,
      relatedReports,
    };
  }

  private summarizeContribution(contribution: {
    type: string;
    payload: unknown;
    targetRestaurant: { name: string } | null;
  }): string {
    const payload = (contribution.payload ?? {}) as Record<string, unknown>;
    switch (contribution.type) {
      case 'new_restaurant':
        return `Quán mới: ${String(payload.name ?? contribution.targetRestaurant?.name ?? '')}`;
      case 'edit_suggestion':
        return `Đề xuất sửa "${String(payload.fieldName ?? '')}"`;
      case 'status_update':
        return `Cập nhật (${String(payload.kind ?? '')}) — ${contribution.targetRestaurant?.name ?? ''}`;
      case 'closure_report':
        return `Báo cáo đóng cửa — ${contribution.targetRestaurant?.name ?? ''}`;
      case 'owner_claim':
        return `Yêu cầu làm chủ quán — ${contribution.targetRestaurant?.name ?? ''}`;
      default:
        return '';
    }
  }

  /** A moderated photo shows on its restaurant's page (gallery or inside a review) — refresh that page's web cache. */
  private async revalidatePhotoRestaurant(ownerType: string, ownerId: string | null): Promise<void> {
    if (!ownerId) return;
    try {
      let restaurantId: string | null = null;
      if (ownerType === 'restaurant') restaurantId = ownerId;
      else if (ownerType === 'review') {
        restaurantId = (await this.prisma.review.findUnique({ where: { id: ownerId }, select: { restaurantId: true } }))?.restaurantId ?? null;
      }
      if (!restaurantId) return;
      const r = await this.prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { slug: true } });
      const tags = [`restaurant:${restaurantId}`];
      if (r?.slug) tags.push(`restaurant:${r.slug}`);
      await this.webRevalidation.revalidate(tags);
    } catch {
      // Staleness only — never fail the moderation decision.
    }
  }
}
