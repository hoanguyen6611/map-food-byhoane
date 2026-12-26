import { useState } from 'react';
import { FlatList, Image, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { MyPhotoDto } from '@foodmap/shared-types';
import type { MainStackParamList } from '../../navigation/types';
import { useMyPhotos } from '../../hooks/useMyPhotos';
import { CenteredEmpty, CenteredError, CenteredLoading, Pager } from '../../components/ScreenStates';
import { useTheme, type ThemeColors } from '../../theme/ThemeContext';

type Props = NativeStackScreenProps<MainStackParamList, 'MyPhotos'>;

const PAGE_SIZE = 30;
const COLUMNS = 3;
const GAP = 2;

/** Mobile port of web's profile "Ảnh" tab — every photo the viewer uploaded, tap for a full-screen view. */
export function MyPhotosScreen(_props: Props) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<MyPhotoDto | null>(null);
  const photosQuery = useMyPhotos(page, PAGE_SIZE);
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const tileSize = (width - GAP * (COLUMNS - 1)) / COLUMNS;

  if (photosQuery.isLoading) return <CenteredLoading />;
  if (photosQuery.isError) {
    return <CenteredError body={t('myPhotos.errorBody')} onRetry={() => photosQuery.refetch()} />;
  }
  const items = photosQuery.data?.items ?? [];
  if (items.length === 0) return <CenteredEmpty title={t('myPhotos.empty')} />;
  const totalPages = Math.max(1, Math.ceil((photosQuery.data?.total ?? 0) / PAGE_SIZE));

  return (
    <View style={styles.container}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        numColumns={COLUMNS}
        columnWrapperStyle={styles.columnWrapper}
        contentContainerStyle={styles.grid}
        renderItem={({ item }) => (
          <Pressable onPress={() => setViewing(item)}>
            <Image source={{ uri: item.url }} style={[styles.tile, { width: tileSize, height: tileSize }]} />
          </Pressable>
        )}
        ListFooterComponent={<Pager page={page} totalPages={totalPages} onChange={setPage} />}
      />

      <Modal visible={viewing !== null} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <View style={styles.viewer}>
          {viewing ? <Image source={{ uri: viewing.url }} style={styles.viewerImage} resizeMode="contain" /> : null}
          <Pressable
            style={styles.viewerClose}
            onPress={() => setViewing(null)}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
          >
            <Ionicons name="close" size={28} color="#fff" />
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    grid: { paddingTop: GAP },
    columnWrapper: { gap: GAP, marginBottom: GAP },
    tile: { backgroundColor: colors.surfaceAlt },
    viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)', justifyContent: 'center' },
    viewerImage: { width: '100%', height: '80%' },
    viewerClose: { position: 'absolute', top: 56, right: 20 },
  });
