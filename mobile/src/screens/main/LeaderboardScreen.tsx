import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { LeaderboardEntryDto } from '@foodmap/shared-types';
import type { MainStackParamList } from '../../navigation/types';
import { useLeaderboard } from '../../hooks/useSocial';
import { useAuthStore } from '../../store/authStore';
import { CenteredEmpty, CenteredError, CenteredLoading } from '../../components/ScreenStates';
import { useTheme, type ThemeColors } from '../../theme/ThemeContext';
import { FONT_FAMILY } from '../../theme/fonts';

type Props = NativeStackScreenProps<MainStackParamList, 'Leaderboard'>;

const LEADERBOARD_LIMIT = 50;
const MEDALS = ['🥇', '🥈', '🥉'];

/** Mobile port of web's /leaderboard — contributors ranked by gamification points; tap opens their public profile. */
export function LeaderboardScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const viewerId = useAuthStore((s) => s.user?.id);
  const leaderboardQuery = useLeaderboard(LEADERBOARD_LIMIT);
  const { colors } = useTheme();
  const styles = createStyles(colors);

  if (leaderboardQuery.isLoading) return <CenteredLoading />;
  if (leaderboardQuery.isError) {
    return <CenteredError body={t('leaderboard.errorBody')} onRetry={() => leaderboardQuery.refetch()} />;
  }
  const items = leaderboardQuery.data?.items ?? [];
  if (items.length === 0) return <CenteredEmpty title={t('leaderboard.empty')} />;

  function renderItem({ item }: { item: LeaderboardEntryDto }) {
    const isViewer = item.userId === viewerId;
    return (
      <Pressable
        style={[styles.row, isViewer ? styles.rowViewer : null]}
        onPress={() => navigation.navigate('UserProfile', { userId: item.userId })}
      >
        <Text style={styles.rank}>{MEDALS[item.rank - 1] ?? `#${item.rank}`}</Text>
        <View style={styles.avatar}>
          {item.avatarUrl ? (
            <Image source={{ uri: item.avatarUrl }} style={styles.avatarImage} />
          ) : (
            <Text style={styles.avatarInitial}>{item.displayName.trim().charAt(0).toUpperCase() || '?'}</Text>
          )}
        </View>
        <View style={styles.body}>
          <Text style={styles.name} numberOfLines={1}>
            {item.displayName}
          </Text>
          <Text style={styles.level}>{t('leaderboard.level', { level: item.level })}</Text>
        </View>
        <Text style={styles.points}>{t('leaderboard.points', { points: item.points })}</Text>
      </Pressable>
    );
  }

  return (
    <FlatList
      style={styles.container}
      data={items}
      keyExtractor={(item) => item.userId}
      renderItem={renderItem}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      ListHeaderComponent={<Text style={styles.subtitle}>{t('leaderboard.subtitle')}</Text>}
    />
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    subtitle: { fontSize: 13, color: colors.textSecondary, padding: 16, lineHeight: 18, fontFamily: FONT_FAMILY.body },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
    rowViewer: { backgroundColor: colors.primarySurface },
    rank: { width: 36, fontSize: 16, textAlign: 'center', color: colors.textSecondary, fontFamily: FONT_FAMILY.bodyBold },
    avatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    avatarImage: { width: '100%', height: '100%' },
    avatarInitial: { fontSize: 16, color: colors.primary, fontFamily: FONT_FAMILY.bodyBold },
    body: { flex: 1 },
    name: { fontSize: 14, color: colors.textPrimary, fontFamily: FONT_FAMILY.bodyBold },
    level: { fontSize: 12, color: colors.textTertiary, marginTop: 2, fontFamily: FONT_FAMILY.meta },
    points: { fontSize: 13, color: colors.primary, fontFamily: FONT_FAMILY.bodyBold },
    separator: { height: 1, backgroundColor: colors.divider, marginHorizontal: 16 },
  });
