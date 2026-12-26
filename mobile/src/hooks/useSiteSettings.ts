import { useQuery } from '@tanstack/react-query';
import { DEFAULT_SITE_SETTINGS, type SiteSettingsDto } from '@foodmap/shared-types';
import { siteSettingsApi } from '../api/siteSettings';

/**
 * Site settings with the shared defaults as placeholder — same fallback web
 * uses, so the About screen renders real copy even offline or before an
 * admin has saved anything.
 */
export function useSiteSettings() {
  return useQuery<SiteSettingsDto>({
    queryKey: ['siteSettings'],
    queryFn: siteSettingsApi.get,
    placeholderData: DEFAULT_SITE_SETTINGS,
    staleTime: 10 * 60 * 1000,
  });
}
