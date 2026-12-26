import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { FeedReviewDto, PublicProfileReviewDto } from '@foodmap/shared-types';
import { formatReviewDate } from '../lib/reviewLabels';
import { useTheme, type ThemeColors } from '../theme/ThemeContext';
import { FONT_FAMILY } from '../theme/fonts';

interface Props {
  review: PublicProfileReviewDto | FeedReviewDto;
  onPressRestaurant: () => void;
  /** Feed only — renders the "X đã đánh giá Y" author line and makes the author tappable. */
  onPressAuthor?: () => void;
}

function hasAuthor(review: PublicProfileReviewDto | FeedReviewDto): review is FeedReviewDto {
  return 'author' in review;
}

/**
 * Cross-restaurant review row for a public profile's review list and the
 * Feed — both shapes carry `restaurant` (unlike ReviewDto, which is always
 * rendered already scoped to one restaurant).
 */
export function PublicReviewRow({ review, onPressRestaurant, onPressAuthor }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const author = hasAuthor(review) ? review.author : null;

  return (
    <View style={styles.row}>
      {author ? (
        <Pressable style={styles.authorLine} onPress={onPressAuthor} disabled={!onPressAuthor || author.isAnonymized}>
          <View style={styles.authorAvatar}>
            {author.avatarUrl ? (
              <Image source={{ uri: author.avatarUrl }} style={styles.authorAvatarImage} />
            ) : (
              <Text style={styles.authorAvatarText}>{author.displayName.trim().charAt(0).toUpperCase() || '?'}</Text>
            )}
          </View>
          <Text style={styles.authorText} numberOfLines={2}>
            {t('feed.reviewedLine', { name: author.displayName, restaurant: review.restaurant.name })}
          </Text>
        </Pressable>
      ) : null}

      <Pressable style={styles.restaurantRow} onPress={onPressRestaurant}>
        <View style={styles.thumb}>
          {review.restaurant.thumbnailUrl ? (
            <Image source={{ uri: review.restaurant.thumbnailUrl }} style={styles.thumbImage} />
          ) : (
            <Ionicons name="restaurant-outline" size={20} color={colors.textTertiary} />
          )}
        </View>
        <View style={styles.body}>
          <Text style={styles.restaurantName} numberOfLines={1}>
            {review.restaurant.name}
          </Text>
          <View style={styles.starsRow}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Ionicons key={n} name={n <= review.overallRating ? 'star' : 'star-outline'} size={13} color={colors.star} />
            ))}
            <Text style={styles.date}>{formatReviewDate(review.createdAt)}</Text>
          </View>
          {review.comment ? (
            <Text style={styles.comment} numberOfLines={4}>
              {review.comment}
            </Text>
          ) : null}
        </View>
      </Pressable>

      {review.photos.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photosRow}>
          {review.photos.map((photo) => (
            <Image key={photo.id} source={{ uri: photo.url }} style={styles.photo} />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    row: { paddingHorizontal: 16, paddingVertical: 14 },
    authorLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
    authorAvatar: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.primarySurface,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    authorAvatarImage: { width: '100%', height: '100%' },
    authorAvatarText: { fontSize: 12, color: colors.primary, fontFamily: FONT_FAMILY.bodyBold },
    authorText: { flex: 1, fontSize: 13, color: colors.textSecondary, fontFamily: FONT_FAMILY.bodySemiBold },
    restaurantRow: { flexDirection: 'row', gap: 12 },
    thumb: {
      width: 56,
      height: 56,
      borderRadius: 12,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    thumbImage: { width: '100%', height: '100%' },
    body: { flex: 1 },
    restaurantName: { fontSize: 14, fontFamily: FONT_FAMILY.bodyBold, color: colors.textPrimary },
    starsRow: { flexDirection: 'row', alignItems: 'center', gap: 1, marginTop: 4 },
    date: { fontSize: 11, color: colors.textTertiary, marginLeft: 8, fontFamily: FONT_FAMILY.meta },
    comment: { fontSize: 13, color: colors.textPrimary, marginTop: 6, lineHeight: 18, fontFamily: FONT_FAMILY.body },
    photosRow: { marginTop: 10 },
    photo: { width: 72, height: 72, borderRadius: 8, marginRight: 8, backgroundColor: colors.surfaceAlt },
  });
