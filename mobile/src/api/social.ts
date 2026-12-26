import type {
  FeedResponse,
  FollowActionResponse,
  LeaderboardResponse,
  PublicProfileDto,
  PublicProfileReviewListResponse,
} from '@foodmap/shared-types';
import { apiClient } from './client';

function pageQuery(params: { page?: number; pageSize?: number }): string {
  const query = new URLSearchParams();
  if (params.page !== undefined) query.set('page', String(params.page));
  if (params.pageSize !== undefined) query.set('pageSize', String(params.pageSize));
  const qs = query.toString();
  return qs ? `?${qs}` : '';
}

/**
 * Public profile, follow, feed and leaderboard — the same endpoints web's
 * /profile/[id], /feed and /leaderboard pages call. `GET /users/:id` is
 * optional-auth: `apiClient` attaching the bearer token is what makes
 * `isFollowedByViewer` meaningful.
 */
export const socialApi = {
  getProfile: (userId: string) => apiClient.get<PublicProfileDto>(`/users/${userId}`),

  listUserReviews: (userId: string, params: { page?: number; pageSize?: number } = {}) =>
    apiClient.get<PublicProfileReviewListResponse>(`/users/${userId}/reviews${pageQuery(params)}`),

  follow: (userId: string) => apiClient.post<FollowActionResponse>(`/users/${userId}/follow`),

  unfollow: (userId: string) => apiClient.delete<FollowActionResponse>(`/users/${userId}/follow`),

  feed: (params: { page?: number; pageSize?: number } = {}) =>
    apiClient.get<FeedResponse>(`/me/feed${pageQuery(params)}`),

  leaderboard: (limit?: number) =>
    apiClient.get<LeaderboardResponse>(`/users/leaderboard${limit ? `?limit=${limit}` : ''}`),
};
