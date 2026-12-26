// Server-side-only API client (build-prompts/09-public-web.md) — every call
// here runs in a Server Component/route handler, never in the browser, so
// there's no auth-token handling, no client bundle exposure, and BACKEND_API_URL
// is read directly from `process.env` rather than threaded through
// `NEXT_PUBLIC_*`/Expo's `extra` mechanism the other two client apps use.
import type {
  WebPushConfigDto,
  CategoryDto,
  CuisineDto,
  DistrictSummaryDto,
  FacilityDto,
  LeaderboardResponse,
  NearestProvinceDto,
  Paginated,
  ProvinceSummaryDto,
  RestaurantDetailDto,
  RestaurantSitemapEntryDto,
  RestaurantSlugLookupDto,
  RestaurantSummaryDto,
  ReviewListResponse,
  SearchSort,
  TrendingUpRestaurantDto,
} from '@foodmap/shared-types';
import { DEFAULT_SITE_SETTINGS, type SiteSettingsDto } from '@foodmap/shared-types';

import { backendFetchOptionalAuth, getSession } from './auth';

const BACKEND_API_URL = process.env.BACKEND_API_URL ?? 'http://localhost:3000';

export class ApiNotFoundError extends Error {
  constructor(path: string) {
    super(`Not found: ${path}`);
  }
}

// `tags` let backend's WebRevalidationService drop just this cache entry
// on-demand (POST /api/revalidate) right after an admin write, instead of
// every caller having to wait out `revalidateSeconds`. Both apply together —
// tags are the fast path, the time window is the fallback when nothing
// calls revalidate (e.g. WEB_APP_URL/REVALIDATE_SECRET left unconfigured).
async function apiFetch<T>(path: string, revalidateSeconds: number, tags?: string[]): Promise<T> {
  const res = await fetch(`${BACKEND_API_URL}${path}`, { next: { revalidate: revalidateSeconds, tags } });
  if (res.status === 404) {
    throw new ApiNotFoundError(path);
  }
  if (!res.ok) {
    throw new Error(`Backend request failed: GET ${path} -> ${res.status}`);
  }
  return res.json() as Promise<T>;
}

// Detail pages revalidate every 5 minutes — frequent enough that a review
// or an admin edit shows up promptly, infrequent enough not to hammer the
// backend for a page that's mostly static content.
const DETAIL_REVALIDATE_SECONDS = 300;
// Listing/search pages revalidate faster — filter combinations are numerous
// and each is a distinct cache entry, so staleness matters less per-entry,
// but a shorter window keeps price/hours-sensitive results reasonably fresh.
const LISTING_REVALIDATE_SECONDS = 60;
// The sitemap only needs to be roughly current, not real-time.
const SITEMAP_REVALIDATE_SECONDS = 3600;
// Categories are admin-editable but change rarely (nowhere near as often as
// a restaurant's price/hours) — a longer window than listings is fine.
const CATALOG_REVALIDATE_SECONDS = 300;

export async function getCategories(): Promise<CategoryDto[]> {
  return apiFetch<CategoryDto[]>('/categories', CATALOG_REVALIDATE_SECONDS, ['categories']);
}

// Admin-editable (AdminCuisineManagementPage), same revalidation window as
// getCategories — replaces lib/labels.ts's hardcoded CUISINE_OPTIONS, which
// couldn't reflect a newly-added/renamed cuisine without a code deploy.
export async function getCuisines(): Promise<CuisineDto[]> {
  return apiFetch<CuisineDto[]>('/cuisines', CATALOG_REVALIDATE_SECONDS, ['cuisines']);
}

// Same reasoning as getCuisines — used by AddRestaurantForm.tsx so a
// contributor's own "+ Thêm mới" facility (once approved) is actually
// selectable here. Other facility call sites (SearchFilterForm, restaurant
// detail page) still read lib/labels.ts's hardcoded FACILITY_OPTIONS — that
// broader migration is out of scope for this one.
export async function getFacilities(): Promise<FacilityDto[]> {
  return apiFetch<FacilityDto[]>('/facilities', CATALOG_REVALIDATE_SECONDS, ['facilities']);
}

/** Districts with published restaurants (+counts). null if the backend doesn't have the endpoint yet. */
export async function getDistricts(province?: string): Promise<DistrictSummaryDto[] | null> {
  const qs = toQueryString({ province });
  try {
    return await apiFetch<DistrictSummaryDto[]>(`/districts${qs ? `?${qs}` : ''}`, LISTING_REVALIDATE_SECONDS, ['restaurants']);
  } catch {
    return null;
  }
}

/** Provinces with published restaurants (+counts); [] if unavailable. */
export async function getProvinces(): Promise<ProvinceSummaryDto[]> {
  try {
    return await apiFetch<ProvinceSummaryDto[]>('/provinces', LISTING_REVALIDATE_SECONDS, ['restaurants']);
  } catch {
    return [];
  }
}

/** VAPID public key for browser push; null when web push is off or the backend predates it. */
export async function getWebPushPublicKey(): Promise<string | null> {
  try {
    const res = await apiFetch<WebPushConfigDto>('/push/web/config', 3600);
    return res.publicKey ?? null;
  } catch {
    return null;
  }
}

/** Province of the closest published restaurant; null if none/unavailable. */
export async function getNearestProvince(lat: number, lng: number): Promise<string | null> {
  try {
    const res = await apiFetch<NearestProvinceDto>(`/provinces/nearest?${toQueryString({ lat, lng })}`, 0);
    return res.name;
  } catch {
    return null;
  }
}

export interface SearchParams {
  q?: string;
  cuisine?: string;
  facilities?: string;
  category?: string;
  district?: string;
  province?: string;
  priceMin?: number;
  priceMax?: number;
  minRating?: number;
  openNow?: boolean;
  sort?: SearchSort;
  page?: number;
  pageSize?: number;
}

function toQueryString(params: object): string {
  const usp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      usp.set(key, String(value));
    }
  }
  return usp.toString();
}

export async function searchRestaurants(params: SearchParams): Promise<Paginated<RestaurantSummaryDto>> {
  const qs = toQueryString(params);
  return apiFetch<Paginated<RestaurantSummaryDto>>(`/search${qs ? `?${qs}` : ''}`, LISTING_REVALIDATE_SECONDS, ['restaurants']);
}

export async function getRestaurantBySlug(slug: string): Promise<RestaurantDetailDto> {
  return apiFetch<RestaurantDetailDto>(`/restaurants/slug/${encodeURIComponent(slug)}`, DETAIL_REVALIDATE_SECONDS, [
    'restaurants',
    `restaurant:${slug}`,
  ]);
}

/**
 * Resolves restaurant ids (e.g. from a batch of notifications' deep links)
 * to their public slugs, in a single request — a `Map` since ids that don't
 * (yet, or ever) resolve are simply absent, which is the common/expected
 * case for a still-pending, rejected, or deleted contribution (the backend
 * only returns published restaurants, same visibility rule as
 * `getRestaurantBySlug`). One call handling N ids replaces what used to be
 * N separate `GET /restaurants/:id` calls each fetching (and discarding)
 * the full detail payload just to read `.slug` — see the notifications page,
 * the one caller of this.
 */
export async function getRestaurantSlugsByIds(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const qs = ids.map(encodeURIComponent).join(',');
  const rows = await apiFetch<RestaurantSlugLookupDto[]>(`/restaurants/slugs?ids=${qs}`, DETAIL_REVALIDATE_SECONDS, [
    'restaurants',
  ]);
  return new Map(rows.map((r) => [r.id, r.slug]));
}

/**
 * Restaurants within `radiusKm` of a point, nearest-first (each item's
 * `distanceMeters` is set) — the Map page's "use my location" flow.
 * `cache: 'no-store'`, not the shared `apiFetch` helper's revalidate-based
 * caching: real GPS coordinates are effectively unique per call, so a
 * revalidate-keyed cache here would just grow unbounded for zero reuse.
 */
export async function getNearbyRestaurants(lat: number, lng: number, radiusKm?: number): Promise<RestaurantSummaryDto[]> {
  const qs = toQueryString({ lat, lng, radiusKm });
  const res = await fetch(`${BACKEND_API_URL}/restaurants/nearby?${qs}`, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Backend request failed: GET /restaurants/nearby -> ${res.status}`);
  }
  return res.json() as Promise<RestaurantSummaryDto[]>;
}

export async function listSitemapEntries(): Promise<RestaurantSitemapEntryDto[]> {
  return apiFetch<RestaurantSitemapEntryDto[]>('/restaurants/sitemap-index', SITEMAP_REVALIDATE_SECONDS);
}

export async function getLeaderboard(limit?: number): Promise<LeaderboardResponse> {
  return apiFetch<LeaderboardResponse>(
    `/users/leaderboard${limit ? `?limit=${limit}` : ''}`,
    LISTING_REVALIDATE_SECONDS,
    ['leaderboard'],
  );
}

export async function getTrendingUp(params: { province?: string; limit?: number }): Promise<TrendingUpRestaurantDto[]> {
  const qs = toQueryString(params);
  return apiFetch<TrendingUpRestaurantDto[]>(`/restaurants/trending-up${qs ? `?${qs}` : ''}`, LISTING_REVALIDATE_SECONDS, [
    'restaurants',
  ]);
}

export async function getReviewsForRestaurant(
  restaurantId: string,
  page: number,
): Promise<ReviewListResponse> {
  return apiFetch<ReviewListResponse>(
    `/restaurants/${restaurantId}/reviews?page=${page}&pageSize=10`,
    LISTING_REVALIDATE_SECONDS,
    [`restaurant:${restaurantId}`],
  );
}

export interface ViewerReviews {
  reviews: ReviewListResponse;
  /** Signed in, but the access token had expired — `viewerHasMarkedHelpful` is unknown until a refresh. */
  isViewerStale: boolean;
}

/**
 * Same list, personalized (`viewerHasMarkedHelpful`) for a signed-in visitor
 * — never cached, since it differs per user. Signed-out visitors keep the
 * shared cached copy. The backend answers 401 to an expired token; a Server
 * Component can't rotate it (no cookie writes during render), so this falls
 * back to the shared copy and flags it for <RefreshWhenSessionReady>.
 */
export async function getReviewsForViewer(restaurantId: string, page: number): Promise<ViewerReviews> {
  if (await getSession()) {
    const res = await backendFetchOptionalAuth(`/restaurants/${restaurantId}/reviews?page=${page}&pageSize=10`);
    if (res.ok) return { reviews: (await res.json()) as ReviewListResponse, isViewerStale: false };
    return { reviews: await getReviewsForRestaurant(restaurantId, page), isViewerStale: res.status === 401 };
  }
  return { reviews: await getReviewsForRestaurant(restaurantId, page), isViewerStale: false };
}

/**
 * Admin-editable footer links, scoring/level rules and About copy
 * (admin-web "Nội dung & Cài đặt"). Defaults when the backend predates the
 * endpoint or is unreachable, so the footer/About page always render.
 */
export async function getSiteSettings(): Promise<SiteSettingsDto> {
  try {
    return await apiFetch<SiteSettingsDto>('/site-settings', 300, ['site-settings']);
  } catch {
    return DEFAULT_SITE_SETTINGS;
  }
}
