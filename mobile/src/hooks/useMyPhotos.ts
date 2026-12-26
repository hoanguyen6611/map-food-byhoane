import { useQuery } from '@tanstack/react-query';
import type { MyPhotoListResponse } from '@foodmap/shared-types';
import { mediaApi } from '../api/media';

/** `GET /me/photos` — backs the Profile "My Photos" grid. */
export function useMyPhotos(page: number, pageSize: number) {
  return useQuery<MyPhotoListResponse>({
    queryKey: ['myPhotos', page, pageSize],
    queryFn: () => mediaApi.listMine({ page, pageSize }),
  });
}
