import type { SiteSettingsDto } from '@foodmap/shared-types';
import { apiClient } from './client';

/** `GET /site-settings` — admin-edited footer links, scoring/gamification numbers and About copy (public). */
export const siteSettingsApi = {
  get: () => apiClient.get<SiteSettingsDto>('/site-settings'),
};
