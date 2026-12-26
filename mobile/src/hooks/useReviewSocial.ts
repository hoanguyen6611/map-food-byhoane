import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReviewListResponse, ReviewReplyDto, ReviewReplyListResponse } from '@foodmap/shared-types';
import { reviewsApi } from '../api/reviews';

/**
 * `POST /reviews/:id/helpful` — toggle; the caller keeps its own optimistic
 * count/state. The result is also written into every cached review list, so
 * reopening the screen doesn't start from the pre-vote state.
 */
export function useToggleHelpful() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reviewId: string) => reviewsApi.toggleHelpful(reviewId),
    onSuccess: (result, reviewId) => {
      queryClient.setQueriesData<ReviewListResponse>({ queryKey: ['reviews'] }, (prev) =>
        prev ? { ...prev, items: prev.items.map((r) => (r.id === reviewId ? { ...r, ...result } : r)) } : prev,
      );
    },
  });
}

/** `GET /reviews/:id/replies` — only fetched once the reply thread is opened. */
export function useReviewReplies(reviewId: string, enabled: boolean) {
  return useQuery<ReviewReplyListResponse>({
    queryKey: ['reviewReplies', reviewId],
    queryFn: () => reviewsApi.listReplies(reviewId),
    enabled,
  });
}

/** `POST /reviews/:id/replies` — appends the new reply straight into the cached thread. */
export function useCreateReply(reviewId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => reviewsApi.createReply(reviewId, body),
    onSuccess: (reply: ReviewReplyDto) => {
      queryClient.setQueryData<ReviewReplyListResponse>(['reviewReplies', reviewId], (prev) => ({
        items: [...(prev?.items ?? []), reply],
      }));
    },
  });
}
