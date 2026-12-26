import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CollectionDetailDto,
  CollectionListResponse,
  CreateCollectionRequest,
  UpdateCollectionRequest,
} from '@foodmap/shared-types';
import { collectionsApi } from '../api/collections';

/** `GET /me/collections[?restaurantId=]` — keyed per restaurant so the add-sheet's `containsRestaurant` flags stay separate. */
export function useMyCollections(restaurantId?: string, enabled = true) {
  return useQuery<CollectionListResponse>({
    queryKey: ['collections', 'mine', restaurantId ?? null],
    queryFn: () => collectionsApi.listMine(restaurantId),
    enabled,
  });
}

export function useCollectionDetail(id: string) {
  return useQuery<CollectionDetailDto>({
    queryKey: ['collections', 'detail', id],
    queryFn: () => collectionsApi.getDetail(id),
    enabled: Boolean(id),
  });
}

/** Every collection write invalidates the whole `['collections']` tree — lists, detail and item counts all move together. */
function useInvalidateCollections() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['collections'] });
}

export function useCreateCollection() {
  const invalidate = useInvalidateCollections();
  return useMutation({
    mutationFn: (body: CreateCollectionRequest) => collectionsApi.create(body),
    onSuccess: invalidate,
  });
}

export function useUpdateCollection(id: string) {
  const invalidate = useInvalidateCollections();
  return useMutation({
    mutationFn: (body: UpdateCollectionRequest) => collectionsApi.update(id, body),
    onSuccess: invalidate,
  });
}

export function useDeleteCollection() {
  const invalidate = useInvalidateCollections();
  return useMutation({
    mutationFn: (id: string) => collectionsApi.remove(id),
    onSuccess: invalidate,
  });
}

export function useToggleCollectionItem() {
  const invalidate = useInvalidateCollections();
  return useMutation({
    mutationFn: ({ collectionId, restaurantId, add }: { collectionId: string; restaurantId: string; add: boolean }) =>
      add ? collectionsApi.addItem(collectionId, restaurantId) : collectionsApi.removeItem(collectionId, restaurantId),
    onSuccess: invalidate,
  });
}
