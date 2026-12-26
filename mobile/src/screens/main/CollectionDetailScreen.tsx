import { useLayoutEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { CollectionItemDto } from '@foodmap/shared-types';
import type { MainStackParamList } from '../../navigation/types';
import {
  useCollectionDetail,
  useDeleteCollection,
  useToggleCollectionItem,
  useUpdateCollection,
} from '../../hooks/useCollections';
import { ApiError } from '../../api/client';
import { RestaurantCard } from '../../components/RestaurantCard';
import { shareContent } from '../../lib/share';
import { CollectionFormModal, type CollectionFormValues } from '../../components/CollectionFormModal';
import { CenteredError, CenteredLoading } from '../../components/ScreenStates';
import { useTheme, type ThemeColors } from '../../theme/ThemeContext';
import { FONT_FAMILY } from '../../theme/fonts';

type Props = NativeStackScreenProps<MainStackParamList, 'CollectionDetail'>;

/**
 * Mobile port of web's /collections/[id]. Edit/delete/remove-item only render
 * when `isOwner` — presentation-only, the backend enforces ownership itself.
 */
export function CollectionDetailScreen({ route, navigation }: Props) {
  const { t } = useTranslation();
  const { collectionId } = route.params;
  const detailQuery = useCollectionDetail(collectionId);
  const updateCollection = useUpdateCollection(collectionId);
  const deleteCollection = useDeleteCollection();
  const toggleItem = useToggleCollectionItem();
  const [isFormOpen, setFormOpen] = useState(false);
  const { colors } = useTheme();
  const styles = createStyles(colors);

  const collection = detailQuery.data;
  const isOwner = collection?.isOwner === true;

  // Only a public collection is shareable — a private link would just 404
  // for whoever receives it.
  useLayoutEffect(() => {
    navigation.setOptions({
      title: collection?.name ?? t('nav.collectionDetail'),
      headerRight: collection?.isPublic
        ? () => (
            <Pressable
              onPress={() =>
                shareContent({
                  title: collection.name,
                  message: t('share.collectionMessage', { name: collection.name }),
                  path: `/collections/${collection.id}`,
                })
              }
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('share.button')}
            >
              <Ionicons name="share-outline" size={22} color={colors.primary} />
            </Pressable>
          )
        : undefined,
    });
  }, [navigation, collection, colors.primary, t]);

  const formInitialValues = useMemo<CollectionFormValues | undefined>(
    () =>
      collection
        ? { name: collection.name, description: collection.description ?? '', isPublic: collection.isPublic }
        : undefined,
    [collection],
  );

  if (detailQuery.isLoading) return <CenteredLoading />;
  if (detailQuery.isError || !collection) {
    const notFound =
      detailQuery.error instanceof ApiError && (detailQuery.error.status === 404 || detailQuery.error.status === 403);
    return (
      <CenteredError
        title={notFound ? t('collections.notFoundTitle') : undefined}
        body={notFound ? undefined : t('collections.errorBody')}
        onRetry={notFound ? undefined : () => detailQuery.refetch()}
      />
    );
  }

  function handleSave(values: CollectionFormValues) {
    updateCollection.mutate(
      { name: values.name, description: values.description, isPublic: values.isPublic },
      { onSuccess: () => setFormOpen(false) },
    );
  }

  function confirmDelete() {
    Alert.alert(t('collections.deleteTitle'), t('collections.deleteConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('collections.deleteButton'),
        style: 'destructive',
        onPress: () =>
          deleteCollection.mutate(collectionId, {
            onSuccess: () => navigation.goBack(),
            onError: () => Alert.alert(t('collections.saveError')),
          }),
      },
    ]);
  }

  function removeItem(restaurantId: string) {
    toggleItem.mutate(
      { collectionId, restaurantId, add: false },
      { onError: () => Alert.alert(t('collections.saveError')) },
    );
  }

  function renderItem({ item }: { item: CollectionItemDto }) {
    return (
      <View style={styles.item}>
        <RestaurantCard
          restaurant={item.restaurant}
          onPress={() => navigation.navigate('RestaurantDetail', { restaurantId: item.restaurant.id })}
        />
        {isOwner ? (
          <Pressable
            style={styles.removeButton}
            onPress={() => removeItem(item.restaurant.id)}
            disabled={toggleItem.isPending}
            accessibilityRole="button"
          >
            <Ionicons name="remove-circle-outline" size={16} color={colors.error} />
            <Text style={styles.removeText}>{t('collections.removeItemButton')}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={collection.items}
        keyExtractor={(item) => item.restaurant.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.badgeRow}>
              <View style={[styles.badge, collection.isPublic ? styles.badgePublic : null]}>
                <Text style={[styles.badgeText, collection.isPublic ? styles.badgeTextPublic : null]}>
                  {collection.isPublic ? t('collections.publicBadge') : t('collections.privateBadge')}
                </Text>
              </View>
              <Text style={styles.meta}>{t('collections.itemCount', { count: collection.items.length })}</Text>
            </View>
            {collection.description ? <Text style={styles.description}>{collection.description}</Text> : null}
            {isOwner ? (
              <View style={styles.ownerActions}>
                <Pressable style={styles.ownerButton} onPress={() => setFormOpen(true)} accessibilityRole="button">
                  <Ionicons name="create-outline" size={16} color={colors.textPrimary} />
                  <Text style={styles.ownerButtonText}>{t('collections.editButton')}</Text>
                </Pressable>
                <Pressable
                  style={styles.ownerButton}
                  onPress={confirmDelete}
                  disabled={deleteCollection.isPending}
                  accessibilityRole="button"
                >
                  <Ionicons name="trash-outline" size={16} color={colors.error} />
                  <Text style={[styles.ownerButtonText, styles.dangerText]}>{t('collections.deleteButton')}</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={<Text style={styles.emptyText}>{t('collections.emptyItems')}</Text>}
      />

      {isOwner ? (
        <CollectionFormModal
          visible={isFormOpen}
          initialValues={formInitialValues}
          isSubmitting={updateCollection.isPending}
          errorMessage={updateCollection.isError ? t('collections.saveError') : null}
          onSubmit={handleSave}
          onDismiss={() => {
            setFormOpen(false);
            updateCollection.reset();
          }}
        />
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    listContent: { paddingHorizontal: 16, paddingBottom: 32 },
    header: { paddingVertical: 16 },
    badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: colors.surfaceAlt },
    badgePublic: { backgroundColor: colors.successBg },
    badgeText: { fontSize: 11, color: colors.textSecondary, fontFamily: FONT_FAMILY.bodySemiBold },
    badgeTextPublic: { color: colors.success },
    meta: { fontSize: 12, color: colors.textTertiary, fontFamily: FONT_FAMILY.meta },
    description: { fontSize: 14, color: colors.textSecondary, marginTop: 10, lineHeight: 20, fontFamily: FONT_FAMILY.body },
    ownerActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
    ownerButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surfaceAlt,
      borderRadius: 999,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    ownerButtonText: { fontSize: 13, fontFamily: FONT_FAMILY.bodySemiBold, color: colors.textPrimary },
    dangerText: { color: colors.error },
    item: { marginBottom: 12 },
    removeButton: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end', paddingVertical: 6 },
    removeText: { fontSize: 12, color: colors.error, fontFamily: FONT_FAMILY.bodySemiBold },
    emptyText: { fontSize: 14, color: colors.textTertiary, textAlign: 'center', paddingVertical: 32 },
  });
