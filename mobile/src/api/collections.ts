import type {
  CollectionDetailDto,
  CollectionListResponse,
  CollectionSummaryDto,
  CreateCollectionRequest,
  UpdateCollectionRequest,
} from '@foodmap/shared-types';
import { apiClient } from './client';

/** `CollectionModule` endpoints — the same ones web's /collections pages use. */
export const collectionsApi = {
  /** With `restaurantId`, each summary also carries `containsRestaurant`. */
  listMine: (restaurantId?: string) =>
    apiClient.get<CollectionListResponse>(
      `/me/collections${restaurantId ? `?restaurantId=${encodeURIComponent(restaurantId)}` : ''}`,
    ),

  getDetail: (id: string) => apiClient.get<CollectionDetailDto>(`/collections/${id}`),

  create: (body: CreateCollectionRequest) => apiClient.post<CollectionSummaryDto>('/collections', body),

  update: (id: string, body: UpdateCollectionRequest) =>
    apiClient.patch<CollectionSummaryDto>(`/collections/${id}`, body),

  remove: (id: string) => apiClient.delete<void>(`/collections/${id}`),

  addItem: (id: string, restaurantId: string) => apiClient.post<void>(`/collections/${id}/items/${restaurantId}`),

  removeItem: (id: string, restaurantId: string) =>
    apiClient.delete<void>(`/collections/${id}/items/${restaurantId}`),
};
