// Contract for docs/build-prompts/07-contribution-media-moderation-ai.md's
// ContributionModule — the community submission flow (add restaurant, edit
// suggestions, status reports). Moderation is the rule-based stand-in
// (ContributionModerationService), not a real AIGateway call this pass.
import type { LocationDto } from './restaurant-detail';
import type { CuisineCode, FacilityType, PriceRangeCode, RestaurantCategoryCode } from './restaurant';

export type ContributionType = 'new_restaurant' | 'edit_suggestion' | 'status_update' | 'closure_report' | 'owner_claim';
export type ContributionStatus = 'pending' | 'auto_approved' | 'in_review' | 'approved' | 'rejected' | 'edit_requested';

export interface DuplicateCandidateDto {
  id: string;
  name: string;
  fullAddressText: string;
  distanceMeters: number;
  similarity: number;
}

export interface DuplicateCheckRequest {
  lat: number;
  lng: number;
  name: string;
}

export interface DuplicateCheckResponse {
  candidates: DuplicateCandidateDto[];
}

export interface ResolveMapLinkRequest {
  url: string;
}

// `location: null` means the link couldn't be resolved (not a recognized
// Google Maps host, or no coordinates found in it) — not an error response,
// since "user pasted something that isn't a map link" is an expected,
// non-exceptional outcome the caller just shows as "couldn't read this link".
export interface ResolveMapLinkResponse {
  location: LocationDto | null;
}

export interface MenuItemInputDto {
  name: string;
  priceVnd: number;
  category?: string;
  isPopular?: boolean;
}

// District was dropped from Vietnam's administrative hierarchy in 2025 —
// new address submissions only collect line/ward/province (ward is now
// mandatory, unlike the legacy AddressDto's nullable `ward`). This is
// intentionally its own type rather than `Omit<AddressDto, ...>` since the
// request/response shapes have diverged (no district, ward required).
export interface CreateRestaurantAddressInput {
  line: string;
  ward: string;
  province: string;
}

// A brand-new-restaurant submission (AddRestaurantForm/mobile) only ever
// sets `openTime`/`closeTime`/`isClosed` — "open X–Y" or "closed" per day —
// matching exactly what `ContributionOpeningHourDto` validates server-side
// for that flow. `isOpen24h`/`openTime2`/`closeTime2` were added later so
// this same type could also carry the richer admin/detail `OpeningHourDto`
// shape for the owner-portal edit-suggestion flow (OwnerRestaurantEditPage),
// where an owner's restaurant may already use 24h hours or a second shift
// (e.g. lunch + dinner) and needs to see/edit that — the plain new-restaurant
// form never sets these 3 fields, and leaving them unset there is a no-op.
export interface ContributionOpeningHourInput {
  dayOfWeek: number;
  openTime?: string;
  closeTime?: string;
  isClosed: boolean;
  isOpen24h?: boolean;
  openTime2?: string;
  closeTime2?: string;
}

export interface CreateRestaurantContributionRequest {
  name: string;
  description?: string;
  categoryCode: RestaurantCategoryCode;
  priceRangeCode?: PriceRangeCode;
  phone?: string;
  address: CreateRestaurantAddressInput;
  location: LocationDto;
  cuisineCodes?: CuisineCode[];
  // Free-text labels for a cuisine that isn't in the existing catalog yet
  // (Add Restaurant form's "+ Thêm mới" chip) — the backend slugifies each
  // into a code and creates it with `isPublic: false`; it only becomes
  // selectable by other users once this restaurant is approved. Capped at
  // 5 server-side, same anti-abuse reasoning as everything else in this
  // untrusted-input DTO.
  newCuisineLabels?: string[];
  // When provided, must contain exactly 7 entries (one per dayOfWeek) —
  // enforced server-side (@ArrayMinSize(7) @ArrayMaxSize(7)), not just by
  // this type.
  openingHours?: ContributionOpeningHourInput[];
  facilities?: FacilityType[];
  // Same "+ Thêm mới" convention as `newCuisineLabels`, for facilities.
  newFacilityLabels?: string[];
  menuItems?: MenuItemInputDto[];
  // At least one photo required across photoIds+photoUrls combined —
  // enforced server-side, not just by this type. `photoIds` are backend
  // Photo rows created via the S3-backed MediaModule upload flow (get
  // re-encoded + AI-moderated); `photoUrls` are externally-hosted photos
  // (currently: the web app's ImageKit.io upload flow) attached directly
  // by URL, deliberately bypassing that pipeline — see MediaService.attachExternalUrls.
  photoIds?: string[];
  photoUrls?: string[];
  // Must be one of `photoUrls` (or a `photoIds`-resolved photo, once mobile
  // wires this up) — which upload becomes the restaurant's public
  // thumbnail/gallery-hero, instead of whichever happened to be created
  // first. Optional: omitting it keeps the old "first photo" behavior.
  coverPhotoUrl?: string;
  // Must be true to proceed past a 409 duplicate-candidates response.
  duplicateConfirmed?: boolean;
}

export interface CreateRestaurantContributionResponse {
  restaurantId: string;
  contributionId: string;
  status: ContributionStatus;
}

// Deliberately a fixed allow-list, not a fully generic path-based patcher —
// covers every field the admin edit form already exposes.
export type EditableRestaurantField =
  | 'name'
  | 'description'
  | 'phone'
  | 'address.line'
  | 'address.ward'
  | 'address.district'
  | 'address.province'
  // newValue shape: LocationDto ({ lat, lng }) — see restaurant-detail.ts.
  | 'location'
  | 'openingHours'
  | 'facilities'
  | 'facebookUrl'
  | 'instagramUrl'
  | 'tiktokUrl'
  | 'websiteUrl';

export interface CreateEditSuggestionRequest {
  fieldName: EditableRestaurantField;
  newValue: unknown;
  // Only meaningful when fieldName === 'facilities' — same "+ Thêm mới"
  // convention as CreateRestaurantContributionRequest.newFacilityLabels:
  // free-text labels for a facility not yet in the catalog, created
  // isPublic: false until this edit suggestion is approved. Capped at 5
  // server-side.
  newFacilityLabels?: string[];
}

export interface CreateEditSuggestionResponse {
  contributionId: string;
  status: ContributionStatus;
}

export type CrowdedLevel = 'empty' | 'light' | 'moderate' | 'crowded' | 'full';
export type SeatAvailabilityLevel = 'plenty' | 'limited' | 'full';
export type PowerOutletLevel = 'plenty' | 'some' | 'none';

// Discriminated union — `kind` determines which fields are relevant.
// hours_change/moved/wrong_info/closure never auto-apply to the live
// restaurant regardless of moderation outcome (PRD: "does not auto-hide").
// Level field names match CreateStatusReportDto exactly (`crowdedLevel` /
// `seatLevel` / `outletLevel`) — the backend's ValidationPipe runs with
// forbidNonWhitelisted, so a generic `level` key would be rejected with 400.
export type StatusReportRequest =
  | { kind: 'crowded'; crowdedLevel: CrowdedLevel }
  | { kind: 'seat'; seatLevel: SeatAvailabilityLevel }
  | { kind: 'outlet'; outletLevel: PowerOutletLevel }
  | { kind: 'parking'; hasCarParking: boolean; hasMotorbikeParking: boolean; isFree?: boolean; notes?: string }
  | { kind: 'hours_change' | 'moved' | 'wrong_info'; description: string }
  | { kind: 'closure'; description?: string };

export interface CreateStatusReportResponse {
  contributionId: string;
  status: ContributionStatus;
}

// The restaurant is always an existing one (never nullable, unlike
// new_restaurant's targetRestaurantId) — a user requesting to become the
// verified owner of a place already listed on the platform.
export interface CreateOwnerClaimRequest {
  contactPhone: string;
  note: string;
  // Reuses the same externally-hosted (ImageKit) upload convention as
  // CreateRestaurantContributionRequest.photoUrls — proof-of-ownership
  // photos (business license, storefront with signage, etc.), capped at 5
  // server-side.
  proofPhotoUrls?: string[];
}

export interface CreateOwnerClaimResponse {
  contributionId: string;
  status: ContributionStatus;
}

export interface ContributionListItemDto {
  id: string;
  type: ContributionType;
  targetRestaurantId: string | null;
  targetRestaurantName: string | null;
  status: ContributionStatus;
  aiReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContributionListResponse {
  items: ContributionListItemDto[];
  total: number;
  page: number;
  pageSize: number;
}
