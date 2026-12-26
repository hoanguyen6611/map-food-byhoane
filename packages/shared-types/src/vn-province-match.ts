import { VN_PROVINCES, type VnProvince } from './data/vn-address';

// Common ways people type Ho Chi Minh City that don't normalize to its name.
const HCMC_ALIASES = new Set(['sai gon', 'saigon', 'hcm', 'tphcm', 'hcmc', 'tp hcm', 'sg']);
const HCMC_CODE = '79';

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function stripPrefix(normalized: string): string {
  return normalized.replace(/^(thanh pho|tinh|tp)\s+/, '').replace(/\s+city$/, '');
}

/**
 * Best-effort match of free text to a province in the dataset, ignoring
 * accents and "TP."/"Thành phố"/"Tỉnh" prefixes. `UserProfile.homeCity` used
 * to be a free-text field on mobile, while every province filter compares the
 * dataset's exact `name` — so stored values must go through this before use.
 */
export function matchVnProvince(text: string | null | undefined): VnProvince | undefined {
  if (!text) return undefined;
  const normalized = normalize(text);
  if (!normalized) return undefined;
  const bare = stripPrefix(normalized);
  if (HCMC_ALIASES.has(normalized) || HCMC_ALIASES.has(bare)) {
    return VN_PROVINCES.find((p) => p.code === HCMC_CODE);
  }
  return VN_PROVINCES.find((p) => normalize(p.shortName) === bare);
}
