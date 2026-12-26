import type {
  CategoryDto,
  CuisineDto,
  DistrictSummaryDto,
  FacilityDto,
  NearestProvinceDto,
  ProvinceSummaryDto,
} from '@foodmap/shared-types';
import { apiClient } from './client';

/**
 * `CatalogModule` read endpoints — categories/facilities/cuisines are
 * admin-editable tables (AdminCategoryController et al.), not a fixed set of
 * codes a client can hardcode, so every consumer (web, admin-web, mobile)
 * reads the live list back from here instead of a static label map going
 * stale the moment an admin adds/renames one. Public — no auth required.
 */
export const catalogApi = {
  /** `GET /categories` — used anywhere a category picker/chip list needs the full live set. */
  categories: () => apiClient.get<CategoryDto[]>('/categories'),
  /** `GET /facilities` — Filter's facility chips, RestaurantDetail's facility list. */
  facilities: () => apiClient.get<FacilityDto[]>('/facilities'),
  /** `GET /cuisines` — Filter's/AddRestaurant's cuisine chips. */
  cuisines: () => apiClient.get<CuisineDto[]>('/cuisines'),
  /** `GET /provinces` — provinces that have published restaurants, with counts (Areas screen). */
  provinces: () => apiClient.get<ProvinceSummaryDto[]>('/provinces'),
  /** `GET /districts?province=` — areas with published restaurants in that province. */
  districts: (province?: string) =>
    apiClient.get<DistrictSummaryDto[]>(`/districts${province ? `?province=${encodeURIComponent(province)}` : ''}`),
  /** `GET /provinces/nearest` — province of the closest published restaurant (web's "Dùng vị trí hiện tại"). */
  nearestProvince: (lat: number, lng: number) =>
    apiClient.get<NearestProvinceDto>(`/provinces/nearest?lat=${lat}&lng=${lng}`),
};
