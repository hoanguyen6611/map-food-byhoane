import { useLayoutEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { MainStackParamList } from '../../navigation/types';
import { useCreateCollection, useMyCollections } from '../../hooks/useCollections';
import { CollectionRow } from '../../components/CollectionRow';
import { CollectionFormModal } from '../../components/CollectionFormModal';
import { CenteredEmpty, CenteredError, CenteredLoading } from '../../components/ScreenStates';
import { useTheme, type ThemeColors } from '../../theme/ThemeContext';
import { FONT_FAMILY } from '../../theme/fonts';

type Props = NativeStackScreenProps<MainStackParamList, 'Collections'>;

/** Mobile port of web's /collections — the viewer's own collections plus a create form. */
export function CollectionsScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const collectionsQuery = useMyCollections();
  const createCollection = useCreateCollection();
  const [isFormOpen, setFormOpen] = useState(false);
  const { colors } = useTheme();
  const styles = createStyles(colors);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          onPress={() => setFormOpen(true)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('collections.createButton')}
        >
          <Ionicons name="add" size={26} color={colors.primary} />
        </Pressable>
      ),
    });
  }, [navigation, colors.primary, t]);

  function handleCreate(values: { name: string; description: string }) {
    createCollection.mutate(
      { name: values.name, description: values.description || undefined },
      {
        onSuccess: (created) => {
          setFormOpen(false);
          navigation.navigate('CollectionDetail', { collectionId: created.id });
        },
      },
    );
  }

  const form = (
    <CollectionFormModal
      visible={isFormOpen}
      isSubmitting={createCollection.isPending}
      errorMessage={createCollection.isError ? t('collections.saveError') : null}
      onSubmit={handleCreate}
      onDismiss={() => {
        setFormOpen(false);
        createCollection.reset();
      }}
    />
  );

  if (collectionsQuery.isLoading) return <CenteredLoading />;
  if (collectionsQuery.isError) {
    return <CenteredError body={t('collections.errorBody')} onRetry={() => collectionsQuery.refetch()} />;
  }

  const items = collectionsQuery.data?.items ?? [];
  if (items.length === 0) {
    return (
      <>
        <CenteredEmpty
          title={t('collections.empty')}
          body={t('collections.emptyBody')}
          actionLabel={t('collections.createButton')}
          onAction={() => setFormOpen(true)}
        />
        {form}
      </>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <CollectionRow
            collection={item}
            onPress={() => navigation.navigate('CollectionDetail', { collectionId: item.id })}
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={<Text style={styles.subtitle}>{t('collections.subtitle')}</Text>}
      />
      {form}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    subtitle: { fontSize: 13, color: colors.textSecondary, padding: 16, paddingBottom: 4, fontFamily: FONT_FAMILY.body },
    separator: { height: 1, backgroundColor: colors.divider, marginHorizontal: 16 },
  });
