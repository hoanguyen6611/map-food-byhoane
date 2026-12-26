import { useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { MainStackParamList } from '../../navigation/types';
import { useFeed } from '../../hooks/useSocial';
import { PublicReviewRow } from '../../components/PublicReviewRow';
import { CenteredEmpty, CenteredError, CenteredLoading, Pager } from '../../components/ScreenStates';
import { useTheme, type ThemeColors } from '../../theme/ThemeContext';
import { FONT_FAMILY } from '../../theme/fonts';

type Props = NativeStackScreenProps<MainStackParamList, 'Feed'>;

const PAGE_SIZE = 20;

/** Mobile port of web's /feed — recent published reviews from people the viewer follows. */
export function FeedScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const feedQuery = useFeed(page, PAGE_SIZE);
  const { colors } = useTheme();
  const styles = createStyles(colors);

  if (feedQuery.isLoading) return <CenteredLoading />;
  if (feedQuery.isError) {
    return <CenteredError body={t('feed.errorBody')} onRetry={() => feedQuery.refetch()} />;
  }
  const items = feedQuery.data?.items ?? [];
  if (items.length === 0) {
    return (
      <CenteredEmpty
        title={t('feed.empty')}
        body={t('feed.emptyBody')}
        actionLabel={t('feed.leaderboardLink')}
        onAction={() => navigation.navigate('Leaderboard')}
      />
    );
  }
  const totalPages = Math.max(1, Math.ceil((feedQuery.data?.total ?? 0) / PAGE_SIZE));

  return (
    <FlatList
      style={styles.container}
      data={items}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => (
        <PublicReviewRow
          review={item}
          onPressRestaurant={() => navigation.navigate('RestaurantDetail', { restaurantId: item.restaurant.id })}
          onPressAuthor={() => navigation.navigate('UserProfile', { userId: item.author.id })}
        />
      )}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      ListHeaderComponent={<Text style={styles.subtitle}>{t('feed.subtitle')}</Text>}
      ListFooterComponent={<Pager page={page} totalPages={totalPages} onChange={setPage} />}
    />
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    subtitle: { fontSize: 13, color: colors.textSecondary, padding: 16, paddingBottom: 4, fontFamily: FONT_FAMILY.body },
    separator: { height: 1, backgroundColor: colors.divider, marginHorizontal: 16 },
  });
