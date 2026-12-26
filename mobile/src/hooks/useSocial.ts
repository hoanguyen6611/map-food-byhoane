import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  FeedResponse,
  LeaderboardResponse,
  PublicProfileDto,
  PublicProfileReviewListResponse,
} from '@foodmap/shared-types';
import { socialApi } from '../api/social';

export function usePublicProfile(userId: string) {
  return useQuery<PublicProfileDto>({
    queryKey: ['publicProfile', userId],
    queryFn: () => socialApi.getProfile(userId),
    enabled: Boolean(userId),
  });
}

export function useUserReviews(userId: string, page: number, pageSize: number) {
  return useQuery<PublicProfileReviewListResponse>({
    queryKey: ['userReviews', userId, page, pageSize],
    queryFn: () => socialApi.listUserReviews(userId, { page, pageSize }),
    enabled: Boolean(userId),
  });
}

/**
 * Follow/unfollow — writes the server's authoritative `followerCount` /
 * `isFollowedByViewer` back into the cached profile, and drops the feed
 * cache since whose reviews it shows just changed.
 */
export function useToggleFollow(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (follow: boolean) => (follow ? socialApi.follow(userId) : socialApi.unfollow(userId)),
    onSuccess: (result) => {
      queryClient.setQueryData<PublicProfileDto>(['publicProfile', userId], (prev) =>
        prev ? { ...prev, followerCount: result.followerCount, isFollowedByViewer: result.isFollowedByViewer } : prev,
      );
      queryClient.invalidateQueries({ queryKey: ['feed'] });
    },
  });
}

export function useFeed(page: number, pageSize: number) {
  return useQuery<FeedResponse>({
    queryKey: ['feed', page, pageSize],
    queryFn: () => socialApi.feed({ page, pageSize }),
  });
}

export function useLeaderboard(limit?: number) {
  return useQuery<LeaderboardResponse>({
    queryKey: ['leaderboard', limit ?? null],
    queryFn: () => socialApi.leaderboard(limit),
  });
}
