import { useQuery } from '@tanstack/react-query';
import type { DistrictSummaryDto, ProvinceSummaryDto } from '@foodmap/shared-types';
import { catalogApi } from '../api/catalog';

const STALE_TIME_MS = 10 * 60 * 1000;

export function useProvinces() {
  return useQuery<ProvinceSummaryDto[]>({
    queryKey: ['provinces'],
    queryFn: catalogApi.provinces,
    staleTime: STALE_TIME_MS,
  });
}

export function useDistricts(province: string | null) {
  return useQuery<DistrictSummaryDto[]>({
    queryKey: ['districts', province],
    queryFn: () => catalogApi.districts(province ?? undefined),
    enabled: province !== null,
    staleTime: STALE_TIME_MS,
  });
}
