import { useQuery } from '@tanstack/react-query';
import type { PopularSearchesResponse } from '@foodmap/shared-types';
import { searchApi } from '../api/search';

/** `GET /search/popular` — SearchScreen's "Tìm kiếm phổ biến". Changes slowly, so cached for 10 minutes. */
export function usePopularSearches() {
  return useQuery<PopularSearchesResponse>({
    queryKey: ['popularSearches'],
    queryFn: searchApi.popular,
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });
}
