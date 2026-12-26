import { useQuery } from '@tanstack/react-query';
import type { TrendingUpRestaurantDto } from '@foodmap/shared-types';
import { restaurantsApi } from '../api/restaurants';

/** `GET /restaurants/trending-up` — the "Quán đang lên" rail web's home page shows. */
export function useTrendingUp(limit = 8) {
  return useQuery<TrendingUpRestaurantDto[]>({
    queryKey: ['trendingUp', limit],
    queryFn: () => restaurantsApi.trendingUp({ limit }),
    staleTime: 5 * 60 * 1000,
  });
}
