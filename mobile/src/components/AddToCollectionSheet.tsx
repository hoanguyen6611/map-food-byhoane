import { useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useCreateCollection, useMyCollections, useToggleCollectionItem } from '../hooks/useCollections';
import { useTheme, type ThemeColors } from '../theme/ThemeContext';
import { FONT_FAMILY } from '../theme/fonts';

interface Props {
  visible: boolean;
  restaurantId: string;
  onDismiss: () => void;
}

/**
 * Mobile port of web's AddToCollectionButton popover: every collection of
 * the viewer with a checkmark when it already holds this restaurant (from
 * `GET /me/collections?restaurantId=`), tap to toggle, plus an inline
 * "new collection" field that creates the collection and adds the place.
 */
export function AddToCollectionSheet({ visible, restaurantId, onDismiss }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const collectionsQuery = useMyCollections(restaurantId, visible);
  const toggleItem = useToggleCollectionItem();
  const createCollection = useCreateCollection();
  const [newName, setNewName] = useState('');
  const [pendingId, setPendingId] = useState<string | null>(null);

  function handleToggle(collectionId: string, add: boolean) {
    setPendingId(collectionId);
    toggleItem.mutate(
      { collectionId, restaurantId, add },
      {
        onError: () => Alert.alert(t('collections.saveError')),
        onSettled: () => setPendingId(null),
      },
    );
  }

  function handleCreate() {
    const name = newName.trim();
    if (!name || createCollection.isPending) return;
    createCollection.mutate(
      { name },
      {
        onSuccess: (created) => {
          setNewName('');
          handleToggle(created.id, true);
        },
        onError: () => Alert.alert(t('collections.saveError')),
      },
    );
  }

  const items = collectionsQuery.data?.items ?? [];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onDismiss}>
      <Pressable style={styles.backdrop} onPress={onDismiss}>
        <Pressable style={styles.sheet} onPress={() => undefined}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>{t('collections.addToCollection')}</Text>
            <Pressable onPress={onDismiss} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('common.close')}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          {collectionsQuery.isLoading ? <ActivityIndicator style={styles.spinner} color={colors.primary} /> : null}
          {collectionsQuery.isError ? (
            <Pressable onPress={() => collectionsQuery.refetch()}>
              <Text style={styles.muted}>{t('collections.errorBody')}</Text>
            </Pressable>
          ) : null}
          {collectionsQuery.isSuccess && items.length === 0 ? (
            <Text style={styles.muted}>{t('collections.empty')}</Text>
          ) : null}

          <ScrollView style={styles.list}>
            {items.map((collection) => {
              const contains = collection.containsRestaurant === true;
              return (
                <Pressable
                  key={collection.id}
                  style={styles.row}
                  onPress={() => handleToggle(collection.id, !contains)}
                  disabled={pendingId !== null}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: contains }}
                >
                  <View style={styles.rowText}>
                    <Text style={styles.rowName} numberOfLines={1}>
                      {collection.name}
                    </Text>
                    <Text style={styles.rowMeta}>{t('collections.itemCount', { count: collection.itemCount })}</Text>
                  </View>
                  {pendingId === collection.id ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <Ionicons
                      name={contains ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={contains ? colors.primary : colors.textTertiary}
                    />
                  )}
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.createRow}>
            <TextInput
              style={styles.input}
              value={newName}
              onChangeText={setNewName}
              placeholder={t('collections.newCollectionPlaceholder')}
              placeholderTextColor={colors.textTertiary}
              maxLength={100}
              returnKeyType="done"
              onSubmitEditing={handleCreate}
            />
            <Pressable
              style={[styles.createButton, !newName.trim() || createCollection.isPending ? styles.createButtonDisabled : null]}
              onPress={handleCreate}
              disabled={!newName.trim() || createCollection.isPending}
              accessibilityRole="button"
              accessibilityLabel={t('collections.createButton')}
            >
              {createCollection.isPending ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <Ionicons name="add" size={20} color={colors.onPrimary} />
              )}
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: colors.overlayScrim, justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      padding: 20,
      paddingBottom: 32,
      maxHeight: '75%',
    },
    headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
    title: { fontSize: 18, fontFamily: FONT_FAMILY.heading, color: colors.textPrimary },
    spinner: { marginVertical: 16 },
    muted: { fontSize: 14, color: colors.textTertiary, paddingVertical: 12, fontFamily: FONT_FAMILY.body },
    list: { flexGrow: 0 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
      gap: 12,
    },
    rowText: { flex: 1 },
    rowName: { fontSize: 15, fontFamily: FONT_FAMILY.bodySemiBold, color: colors.textPrimary },
    rowMeta: { fontSize: 12, color: colors.textTertiary, marginTop: 2, fontFamily: FONT_FAMILY.meta },
    createRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16 },
    input: {
      flex: 1,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 999,
      paddingHorizontal: 14,
      paddingVertical: 10,
      fontSize: 14,
      color: colors.textPrimary,
      fontFamily: FONT_FAMILY.body,
    },
    createButton: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    createButtonDisabled: { opacity: 0.4 },
  });
