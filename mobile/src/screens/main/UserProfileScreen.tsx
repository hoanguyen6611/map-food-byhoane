import { useLayoutEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { PublicProfileDto } from '@foodmap/shared-types';
import type { MainStackParamList } from '../../navigation/types';
import { usePublicProfile, useToggleFollow, useUserReviews } from '../../hooks/useSocial';
import { useAuthStore } from '../../store/authStore';
import { ApiError } from '../../api/client';
import { PublicReviewRow } from '../../components/PublicReviewRow';
import { shareContent } from '../../lib/share';
import { CenteredError, CenteredLoading, Pager } from '../../components/ScreenStates';
import { useTheme, type ThemeColors } from '../../theme/ThemeContext';
import { FONT_FAMILY } from '../../theme/fonts';

type Props = NativeStackScreenProps<MainStackParamList, 'UserProfile'>;

const REVIEWS_PAGE_SIZE = 10;

function ProfileHeader({
  profile,
  isSelf,
  onToggleFollow,
  isFollowPending,
  onOpenRestaurant,
}: {
  profile: PublicProfileDto;
  isSelf: boolean;
  onToggleFollow: () => void;
  isFollowPending: boolean;
  onOpenRestaurant: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);

  return (
    <View>
      <View style={styles.header}>
        <View style={styles.avatar}>
          {profile.avatarUrl ? (
            <Image source={{ uri: profile.avatarUrl }} style={styles.avatarImage} />
          ) : (
            <Text style={styles.avatarInitial}>{profile.displayName.trim().charAt(0).toUpperCase() || '?'}</Text>
          )}
        </View>
        <Text style={styles.displayName}>{profile.displayName}</Text>
        {profile.username ? <Text style={styles.username}>@{profile.username}</Text> : null}
        <View style={styles.levelBadge}>
          <Text style={styles.levelBadgeText}>{t('publicProfile.levelBadge', { level: profile.gamification.level })}</Text>
        </View>
        {profile.homeCity ? (
          <View style={styles.cityRow}>
            <Ionicons name="location-outline" size={13} color={colors.textTertiary} />
            <Text style={styles.city}>{profile.homeCity}</Text>
          </View>
        ) : null}
        {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

        {!isSelf ? (
          <Pressable
            style={[styles.followButton, profile.isFollowedByViewer ? styles.followButtonActive : null]}
            onPress={onToggleFollow}
            disabled={isFollowPending}
            accessibilityRole="button"
            accessibilityState={{ selected: profile.isFollowedByViewer }}
          >
            {isFollowPending ? (
              <ActivityIndicator size="small" color={profile.isFollowedByViewer ? colors.primary : colors.onPrimary} />
            ) : (
              <Text style={[styles.followText, profile.isFollowedByViewer ? styles.followTextActive : null]}>
                {profile.isFollowedByViewer ? t('publicProfile.followingButton') : t('publicProfile.follow')}
              </Text>
            )}
          </Pressable>
        ) : null}
      </View>

      <View style={styles.statsRow}>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{profile.reviewCount}</Text>
          <Text style={styles.statLabel}>{t('publicProfile.reviews')}</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{profile.followerCount}</Text>
          <Text style={styles.statLabel}>{t('publicProfile.followers')}</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{profile.followingCount}</Text>
          <Text style={styles.statLabel}>{t('publicProfile.following')}</Text>
        </View>
      </View>

      {profile.contributedRestaurants.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('publicProfile.contributedHeading')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.contributedRow}>
            {profile.contributedRestaurants.map((r) => (
              <Pressable key={r.id} style={styles.contributedCard} onPress={() => onOpenRestaurant(r.id)}>
                <View style={styles.contributedThumb}>
                  {r.thumbnailUrl ? (
                    <Image source={{ uri: r.thumbnailUrl }} style={styles.contributedImage} />
                  ) : (
                    <Ionicons name="restaurant-outline" size={22} color={colors.textTertiary} />
                  )}
                </View>
                <Text style={styles.contributedName} numberOfLines={1}>
                  {r.name}
                </Text>
                <Text style={styles.contributedMeta} numberOfLines={1}>
                  {r.categoryLabel}
                  {r.compositeScore !== null ? ` · ★ ${r.compositeScore.toFixed(1)}` : ''}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      <Text style={[styles.sectionTitle, styles.reviewsHeading]}>{t('publicProfile.reviewsHeading')}</Text>
    </View>
  );
}

/** Mobile port of web's /profile/[id] — public profile, follow button, contributed places and published reviews. */
export function UserProfileScreen({ route, navigation }: Props) {
  const { t } = useTranslation();
  const { userId } = route.params;
  const viewerId = useAuthStore((s) => s.user?.id);
  const [page, setPage] = useState(1);
  const profileQuery = usePublicProfile(userId);
  const reviewsQuery = useUserReviews(userId, page, REVIEWS_PAGE_SIZE);
  const toggleFollow = useToggleFollow(userId);
  const { colors } = useTheme();
  const styles = createStyles(colors);

  const profile = profileQuery.data;
  useLayoutEffect(() => {
    if (!profile) return;
    navigation.setOptions({
      title: profile.displayName,
      headerRight: () => (
        <Pressable
          onPress={() =>
            shareContent({
              title: profile.displayName,
              message: t('share.profileMessage', { name: profile.displayName }),
              path: `/profile/${profile.id}`,
            })
          }
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('share.button')}
        >
          <Ionicons name="share-outline" size={22} color={colors.primary} />
        </Pressable>
      ),
    });
  }, [navigation, profile, colors.primary, t]);

  if (profileQuery.isLoading) return <CenteredLoading />;

  if (profileQuery.isError || !profile) {
    const notFound = profileQuery.error instanceof ApiError && profileQuery.error.status === 404;
    return (
      <CenteredError
        title={notFound ? t('publicProfile.notFoundTitle') : undefined}
        body={notFound ? undefined : t('publicProfile.errorBody')}
        onRetry={notFound ? undefined : () => profileQuery.refetch()}
      />
    );
  }

  const items = reviewsQuery.data?.items ?? [];
  const totalPages = Math.max(1, Math.ceil((reviewsQuery.data?.total ?? 0) / REVIEWS_PAGE_SIZE));

  function handleToggleFollow() {
    if (!profile) return;
    toggleFollow.mutate(!profile.isFollowedByViewer, {
      onError: () => Alert.alert(t('reviewSocial.actionError')),
    });
  }

  return (
    <FlatList
      style={styles.container}
      data={items}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => (
        <PublicReviewRow
          review={item}
          onPressRestaurant={() => navigation.navigate('RestaurantDetail', { restaurantId: item.restaurant.id })}
        />
      )}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      ListHeaderComponent={
        <ProfileHeader
          profile={profile}
          isSelf={viewerId === profile.id}
          onToggleFollow={handleToggleFollow}
          isFollowPending={toggleFollow.isPending}
          onOpenRestaurant={(id) => navigation.navigate('RestaurantDetail', { restaurantId: id })}
        />
      }
      ListEmptyComponent={
        reviewsQuery.isLoading ? (
          <ActivityIndicator style={styles.listSpinner} color={colors.primary} />
        ) : reviewsQuery.isError ? (
          <Pressable onPress={() => reviewsQuery.refetch()}>
            <Text style={styles.emptyText}>{t('publicProfile.errorBody')}</Text>
          </Pressable>
        ) : (
          <Text style={styles.emptyText}>{t('publicProfile.noReviews')}</Text>
        )
      }
      ListFooterComponent={<Pager page={page} totalPages={totalPages} onChange={setPage} />}
    />
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { alignItems: 'center', paddingTop: 24, paddingHorizontal: 24 },
    avatar: {
      width: 84,
      height: 84,
      borderRadius: 42,
      backgroundColor: colors.primarySurface,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    avatarImage: { width: '100%', height: '100%' },
    avatarInitial: { fontSize: 30, fontFamily: FONT_FAMILY.heading, color: colors.primary },
    displayName: { fontSize: 20, fontFamily: FONT_FAMILY.heading, color: colors.textPrimary, marginTop: 12 },
    username: { fontSize: 13, color: colors.textTertiary, marginTop: 2, fontFamily: FONT_FAMILY.meta },
    levelBadge: { backgroundColor: colors.primarySurface, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, marginTop: 8 },
    levelBadgeText: { fontSize: 12, color: colors.primary, fontFamily: FONT_FAMILY.bodyBold },
    cityRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
    city: { fontSize: 13, color: colors.textTertiary, fontFamily: FONT_FAMILY.meta },
    bio: { fontSize: 14, color: colors.textSecondary, textAlign: 'center', marginTop: 8, lineHeight: 20, fontFamily: FONT_FAMILY.body },
    followButton: {
      marginTop: 16,
      minWidth: 140,
      alignItems: 'center',
      backgroundColor: colors.primary,
      borderRadius: 999,
      paddingVertical: 10,
      paddingHorizontal: 24,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    followButtonActive: { backgroundColor: colors.surface },
    followText: { color: colors.onPrimary, fontFamily: FONT_FAMILY.buttonSemiBold, fontSize: 14 },
    followTextActive: { color: colors.primary },
    statsRow: {
      flexDirection: 'row',
      marginTop: 20,
      marginHorizontal: 16,
      borderRadius: 16,
      backgroundColor: colors.surfaceAlt,
      paddingVertical: 12,
    },
    stat: { flex: 1, alignItems: 'center' },
    statValue: { fontSize: 18, fontFamily: FONT_FAMILY.bodyBold, color: colors.textPrimary },
    statLabel: { fontSize: 12, color: colors.textSecondary, marginTop: 2, fontFamily: FONT_FAMILY.meta },
    section: { marginTop: 24 },
    sectionTitle: { fontSize: 16, fontFamily: FONT_FAMILY.bodyBold, color: colors.textPrimary, paddingHorizontal: 16, marginBottom: 10 },
    reviewsHeading: { marginTop: 24, marginBottom: 0 },
    contributedRow: { paddingHorizontal: 16, gap: 12 },
    contributedCard: { width: 132 },
    contributedThumb: {
      width: 132,
      height: 88,
      borderRadius: 12,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    contributedImage: { width: '100%', height: '100%' },
    contributedName: { fontSize: 13, fontFamily: FONT_FAMILY.bodyBold, color: colors.textPrimary, marginTop: 6 },
    contributedMeta: { fontSize: 11, color: colors.textTertiary, marginTop: 2, fontFamily: FONT_FAMILY.meta },
    separator: { height: 1, backgroundColor: colors.divider, marginHorizontal: 16 },
    listSpinner: { marginVertical: 24 },
    emptyText: { fontSize: 14, color: colors.textTertiary, textAlign: 'center', paddingVertical: 32, paddingHorizontal: 24 },
  });
