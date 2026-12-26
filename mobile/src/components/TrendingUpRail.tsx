import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTrendingUp } from '../hooks/useTrendingUp';
import { useTheme, type ThemeColors } from '../theme/ThemeContext';
import { FONT_FAMILY } from '../theme/fonts';

interface Props {
  onPressRestaurant: (restaurantId: string) => void;
}

/**
 * Home's "Quán đang lên" rail — same `GET /restaurants/trending-up` feed as
 * web's home section. Renders nothing while loading, on error, or when the
 * backend has no growth data yet, so it never pushes an empty block above
 * the main list.
 */
export function TrendingUpRail({ onPressRestaurant }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const trendingQuery = useTrendingUp();
  const items = trendingQuery.data ?? [];
  if (items.length === 0) return null;

  return (
    <View style={styles.block}>
      <Text style={styles.heading}>{t('trending.heading')}</Text>
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.row}
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => onPressRestaurant(item.id)}>
            <View style={styles.thumb}>
              {item.thumbnailUrl ? (
                <Image source={{ uri: item.thumbnailUrl }} style={styles.image} />
              ) : (
                <Ionicons name="restaurant-outline" size={24} color={colors.textTertiary} />
              )}
              {item.viewGrowthPercent !== null && item.viewGrowthPercent > 0 ? (
                <View style={styles.growthBadge}>
                  <Ionicons name="trending-up" size={11} color={colors.onPrimary} />
                  <Text style={styles.growthText}>{t('trending.growth', { percent: item.viewGrowthPercent })}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.name} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {item.compositeScore !== null ? `★ ${item.compositeScore.toFixed(1)} · ` : ''}
              {item.categoryLabel}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    block: {},
    heading: { fontSize: 18, fontFamily: FONT_FAMILY.bodyBold, color: colors.textPrimary, marginBottom: 10 },
    row: { gap: 12 },
    card: { width: 148 },
    thumb: {
      width: 148,
      height: 100,
      borderRadius: 14,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    image: { width: '100%', height: '100%' },
    growthBadge: {
      position: 'absolute',
      left: 6,
      bottom: 6,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: colors.success,
      borderRadius: 999,
      paddingHorizontal: 6,
      paddingVertical: 2,
    },
    growthText: { fontSize: 10, color: colors.onPrimary, fontFamily: FONT_FAMILY.bodyBold },
    name: { fontSize: 14, fontFamily: FONT_FAMILY.bodyBold, color: colors.textPrimary, marginTop: 6 },
    meta: { fontSize: 12, color: colors.textTertiary, marginTop: 2, fontFamily: FONT_FAMILY.meta },
  });
