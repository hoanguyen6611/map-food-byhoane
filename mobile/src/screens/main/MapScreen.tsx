import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MapView, { Marker, type Region } from 'react-native-maps';
// react-native-map-clustering wraps `react-native-maps`' MapView with
// client-side clustering (via `supercluster`) — see docs/07-tech-stack.md's
// map integration row. It forwards all MapViewProps plus clustering props,
// and still calls a passed `onRegionChangeComplete` through with the
// (region, details, markers) signature, which is all this screen needs.
import ClusteredMapView from 'react-native-map-clustering';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RestaurantSummaryDto } from '@foodmap/shared-types';
import type { MainStackParamList } from '../../navigation/types';
import { useRestaurantsInBounds } from '../../hooks/useRestaurantsInBounds';
import { useDeviceLocation } from '../../hooks/useDeviceLocation';
import { useProvinces } from '../../hooks/useAreas';
import { searchApi } from '../../api/search';
import { SearchableSelectModal } from '../../components/SearchableSelectModal';
import { useFavoriteIds, useToggleFavorite } from '../../hooks/useFavorites';
import {
  DEFAULT_REGION_DELTA,
  HCMC_CENTER,
  haversineDistanceMeters,
  regionToBounds,
  roundBounds,
  type BoundsBox,
} from '../../lib/geo';
import { RestaurantPreviewCard } from '../../components/map/RestaurantPreviewCard';
import { useTheme, type ThemeColors } from '../../theme/ThemeContext';
import { getFilterValues, useFilterStore, countActiveFilters } from '../../store/filterStore';
import { PRICE_BUCKETS } from '../../lib/priceBuckets';
import { FONT_FAMILY } from '../../theme/fonts';

const RATING_QUICK_OPTIONS = [4, 4.5];

type Props = NativeStackScreenProps<MainStackParamList, 'Map'>;

// Debounce viewport-change events at least 500ms before refetching, per
// build-prompts/03 task 3 / the PRD's debounce requirement — a pan/zoom
// gesture can fire onRegionChangeComplete several times in quick succession
// during momentum scrolling, so we must not fire a request per event.
const REGION_CHANGE_DEBOUNCE_MS = 500;

/**
 * Map screen ("Ngon v3" reskin — moved off the tab bar, now reached via
 * Explore's "Mở bản đồ" button; see MainStackNavigator). Real
 * permission/location check + real bounds-driven map rendering (Module 3
 * scope) — none of that changed, only how this screen is reached. The
 * floating search bar navigates to the real Search screen (Module 4); the
 * quick filter chips (Mở cửa/Giá/Đánh giá) write into the same
 * `useFilterStore` that FilterScreen/SearchResultScreen read, then filter
 * the already-fetched bounds results CLIENT-SIDE — `/restaurants/bounds`
 * itself has no filter query params (only Search's `/search` endpoint does),
 * so this is the pragmatic way to make the map respect quick filters without
 * a backend change. The "+"
 * FAB (build-prompts/07) pushes the real Add Restaurant flow.
 *
 * Note: `PermissionLocationScreen` (boot sequence, see RootNavigator) only
 * *requests* the OS permission once; it doesn't store or expose the result.
 * This screen independently checks the current permission/location state on
 * its own mount, as instructed.
 */
export function MapScreen({ navigation }: Props) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const styles = createStyles(colors);
  const insets = useSafeAreaInsets();
  // A plain safe-area clearance, not FLOATING_TAB_BAR_CLEARANCE — as a pushed
  // stack screen (not a tab), the floating tab bar is never visible behind
  // this screen, so there's nothing to clear.
  const floatingButtonBottom = insets.bottom + 16;
  const mapRef = useRef<MapView | null>(null);
  const regionChangeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [initialRegion, setInitialRegion] = useState<Region | null>(null);
  const [locationBannerVisible, setLocationBannerVisible] = useState(false);
  const [debouncedBounds, setDebouncedBounds] = useState<BoundsBox | null>(null);
  const [isAreaPickerOpen, setAreaPickerOpen] = useState(false);
  const provincesQuery = useProvinces();
  const [selectedRestaurant, setSelectedRestaurant] = useState<RestaurantSummaryDto | null>(null);

  // --- Task 2: real permission + location check on mount ------------------
  // Factored into `useDeviceLocation` (src/hooks/useDeviceLocation.ts) so
  // ListScreen (build-prompts/04) shares the same permission-check logic
  // instead of a second independent flow; this effect just derives the
  // screen-local `initialRegion`/banner state from the hook's result, same
  // as the original inline implementation did.
  const {
    location: deviceLocation,
    isResolved: locationResolved,
    isFallback: locationIsFallback,
    isRefreshing: isLocating,
    refresh: refreshLocation,
  } = useDeviceLocation();

  useEffect(() => {
    if (!locationResolved) return;
    const center = deviceLocation ?? HCMC_CENTER;
    setInitialRegion({ ...center, ...DEFAULT_REGION_DELTA });
    if (locationIsFallback) {
      // Denied, or the check/fix failed (e.g. GPS timeout) — fall back to
      // Ho Chi Minh City center + a dismissible banner, per screen 7's spec.
      setLocationBannerVisible(true);
    }
  }, [locationResolved, deviceLocation, locationIsFallback]);

  // Seed the first bounds fetch as soon as we know where to center, instead
  // of waiting for the user's first pan/zoom gesture.
  useEffect(() => {
    if (initialRegion) {
      setDebouncedBounds(roundBounds(regionToBounds(initialRegion)));
    }
  }, [initialRegion]);

  useEffect(() => {
    return () => {
      if (regionChangeTimer.current) {
        clearTimeout(regionChangeTimer.current);
      }
    };
  }, []);

  // --- Task 3: debounced viewport -> /restaurants/bounds -------------------
  const handleRegionChangeComplete = useCallback((region: Region) => {
    if (regionChangeTimer.current) {
      clearTimeout(regionChangeTimer.current);
    }
    regionChangeTimer.current = setTimeout(() => {
      setDebouncedBounds(roundBounds(regionToBounds(region)));
    }, REGION_CHANGE_DEBOUNCE_MS);
  }, []);

  const openNow = useFilterStore((state) => state.openNow);
  const priceMin = useFilterStore((state) => state.priceMin);
  const priceMax = useFilterStore((state) => state.priceMax);
  const minRating = useFilterStore((state) => state.minRating);
  const setFilters = useFilterStore((state) => state.setFilters);
  // getFilterValues builds a fresh object every call — without useShallow,
  // useSyncExternalStore sees a "new" snapshot on every render (never
  // reference-equal to the last one) and warns/can loop, since Zustand v5's
  // useStore no longer applies shallow-equality to object selectors itself.
  const filterValues = useFilterStore(useShallow(getFilterValues));
  const activeFilterCount = countActiveFilters(filterValues);

  // Category/cuisine/facilities/area now narrow `/restaurants/bounds`
  // server-side (RestaurantSummaryDto has no fields for those to filter
  // client-side, unlike openNow/price/minRating below).
  const restaurantsQuery = useRestaurantsInBounds(debouncedBounds, {
    category: filterValues.category,
    facilities: filterValues.facilities,
    cuisine: filterValues.cuisine,
    province: filterValues.province,
    ward: filterValues.ward,
  });
  const restaurants = restaurantsQuery.data ?? [];
  const favoriteIdsQuery = useFavoriteIds();
  const toggleFavorite = useToggleFavorite();

  const filteredRestaurants = restaurants.filter((restaurant) => {
    if (openNow && !restaurant.isOpenNow) return false;
    if (minRating !== undefined && (restaurant.compositeScore === null || restaurant.compositeScore < minRating)) {
      return false;
    }
    if (priceMin !== undefined || priceMax !== undefined) {
      if (!restaurant.priceRange) return false;
      const rangeMin = restaurant.priceRange.minVnd;
      const rangeMax = restaurant.priceRange.maxVnd ?? Infinity;
      const filterMin = priceMin ?? 0;
      const filterMax = priceMax ?? Infinity;
      if (!(rangeMin < filterMax && rangeMax > filterMin)) return false;
    }
    return true;
  });

  const hasCachedData = restaurantsQuery.data !== undefined;
  const showInitialLoading = initialRegion === null || (restaurantsQuery.isLoading && !hasCachedData);
  const showOfflineBanner = restaurantsQuery.isError && hasCachedData;
  const showFullError = restaurantsQuery.isError && !hasCachedData;
  const showEmptyState =
    !showFullError &&
    restaurantsQuery.isSuccess &&
    !restaurantsQuery.isLoading &&
    (restaurants.length === 0 || filteredRestaurants.length === 0);

  // Always-available "locate me": recenters immediately if we already have a
  // fix; otherwise re-prompts for permission and fetches a fresh one — a
  // denial/timeout at app boot (PermissionLocationScreen) is no longer a
  // dead end for the rest of the session.
  async function handleLocateMe() {
    if (deviceLocation) {
      mapRef.current?.animateToRegion({ ...deviceLocation, ...DEFAULT_REGION_DELTA }, 400);
      return;
    }
    const resolved = await refreshLocation();
    if (resolved) {
      setLocationBannerVisible(false);
      mapRef.current?.animateToRegion({ ...resolved, ...DEFAULT_REGION_DELTA }, 400);
    }
  }

  // Provinces come from `GET /provinces` (only ones with published
  // restaurants). They carry no coordinates, so jump to the top restaurant
  // there — that also guarantees the map lands on a spot with markers.
  async function handleProvincePicked(province: string) {
    try {
      const result = await searchApi.browse({ province, page: 1, pageSize: 1 });
      const top = result.items[0];
      if (!top) return;
      setLocationBannerVisible(false);
      mapRef.current?.animateToRegion({ latitude: top.lat, longitude: top.lng, ...DEFAULT_REGION_DELTA }, 400);
    } catch {
      Alert.alert(t('areas.errorBody'));
    }
  }

  function toggleOpenNowChip() {
    setFilters({ ...filterValues, openNow: !openNow });
  }

  function openPriceQuickPicker() {
    Alert.alert(
      t('map.priceDialogTitle'),
      undefined,
      [
        ...PRICE_BUCKETS.map((bucket) => ({
          text: bucket.label,
          onPress: () => setFilters({ ...filterValues, priceMin: bucket.min, priceMax: bucket.max }),
        })),
        {
          text: t('map.priceDialogAll'),
          onPress: () => setFilters({ ...filterValues, priceMin: undefined, priceMax: undefined }),
        },
        { text: t('common.cancel'), style: 'cancel' as const },
      ],
      { cancelable: true },
    );
  }

  function openRatingQuickPicker() {
    Alert.alert(
      t('map.ratingDialogTitle'),
      undefined,
      [
        ...RATING_QUICK_OPTIONS.map((rating) => ({
          text: t('map.ratingDialogOption', { rating }),
          onPress: () => setFilters({ ...filterValues, minRating: rating }),
        })),
        { text: t('map.ratingDialogAll'), onPress: () => setFilters({ ...filterValues, minRating: undefined }) },
        { text: t('common.cancel'), style: 'cancel' as const },
      ],
      { cancelable: true },
    );
  }

  if (showInitialLoading) {
    return (
      <View style={styles.centeredContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>{t('map.loading')}</Text>
      </View>
    );
  }

  if (showFullError) {
    return (
      <View style={styles.centeredContainer}>
        <Text style={styles.errorTitle}>{t('common.noConnectionTitle')}</Text>
        <Text style={styles.errorBody}>{t('map.errorBody')}</Text>
        <Pressable style={styles.retryButton} onPress={() => restaurantsQuery.refetch()}>
          <Text style={styles.retryButtonText}>{t('common.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ClusteredMapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={initialRegion ?? undefined}
        onRegionChangeComplete={handleRegionChangeComplete}
        clusteringEnabled
        clusterColor={colors.primary}
        clusterTextColor={colors.onPrimary}
        showsUserLocation={deviceLocation !== null}
        showsMyLocationButton={false}
      >
        {filteredRestaurants.map((restaurant) => (
          <Marker
            key={restaurant.id}
            coordinate={{ latitude: restaurant.lat, longitude: restaurant.lng }}
            onPress={() => setSelectedRestaurant(restaurant)}
            pinColor={colors.primary}
          />
        ))}
      </ClusteredMapView>

      <View style={styles.topBar} pointerEvents="box-none">
        <Pressable
          style={styles.searchBar}
          onPress={() => navigation.navigate('Search')}
          accessibilityRole="search"
          accessibilityLabel={t('map.searchPlaceholder')}
        >
          <Text style={styles.searchBarText}>{t('map.searchPlaceholder')}</Text>
        </Pressable>
        <View style={styles.quickChipRow}>
          <Pressable
            style={[styles.quickChip, openNow && styles.quickChipActive]}
            onPress={toggleOpenNowChip}
            accessibilityRole="button"
          >
            <Text style={[styles.quickChipText, openNow && styles.quickChipTextActive]}>{t('map.chipOpenNow')}</Text>
          </Pressable>
          <Pressable
            style={[styles.quickChip, (priceMin !== undefined || priceMax !== undefined) && styles.quickChipActive]}
            onPress={openPriceQuickPicker}
            accessibilityRole="button"
          >
            <Text style={[styles.quickChipText, (priceMin !== undefined || priceMax !== undefined) && styles.quickChipTextActive]}>
              {t('map.chipPrice')}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.quickChip, minRating !== undefined && styles.quickChipActive]}
            onPress={openRatingQuickPicker}
            accessibilityRole="button"
          >
            <Text style={[styles.quickChipText, minRating !== undefined && styles.quickChipTextActive]}>{t('map.chipRating')}</Text>
          </Pressable>
          <Pressable
            style={[styles.quickChip, activeFilterCount > 0 && styles.quickChipActive]}
            onPress={() => navigation.navigate('Filter')}
            accessibilityRole="button"
          >
            <Text style={[styles.quickChipText, activeFilterCount > 0 && styles.quickChipTextActive]}>
              {activeFilterCount > 0 ? t('list.filterWithCount', { count: activeFilterCount }) : t('list.filter')}
            </Text>
          </Pressable>
        </View>
      </View>

      {restaurantsQuery.isFetching && hasCachedData ? (
        <View style={styles.refetchIndicator}>
          <ActivityIndicator size="small" color={colors.primary} />
        </View>
      ) : null}

      {locationBannerVisible ? (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{t('map.locationUnavailable')}</Text>
          <View style={styles.bannerActions}>
            <Pressable onPress={() => setAreaPickerOpen(true)}>
              <Text style={styles.bannerLink}>{t('map.chooseAreaManually')}</Text>
            </Pressable>
            <Pressable
              onPress={() => setLocationBannerVisible(false)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('map.dismissNotification')}
            >
              <Text style={styles.bannerDismiss}>✕</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {showOfflineBanner ? (
        <View style={[styles.banner, locationBannerVisible && styles.bannerStacked]}>
          <Text style={styles.bannerText}>{t('map.offlineBanner')}</Text>
        </View>
      ) : null}

      {showEmptyState ? (
        <View style={styles.emptyState} pointerEvents="none">
          <Text style={styles.emptyStateTitle}>{t('map.emptyTitle')}</Text>
          <Text style={styles.emptyStateHint}>
            {restaurants.length > 0 ? t('map.emptyHintFiltered') : t('map.emptyHintNoData')}
          </Text>
        </View>
      ) : null}

      <Pressable
        style={[styles.recenterButton, { bottom: floatingButtonBottom }]}
        onPress={handleLocateMe}
        disabled={isLocating}
        accessibilityRole="button"
        accessibilityLabel={t('map.recenter')}
      >
        {isLocating ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <Text style={styles.recenterButtonText}>◎</Text>
        )}
      </Pressable>

      <Pressable
        style={[styles.fab, { bottom: floatingButtonBottom }]}
        onPress={() => navigation.navigate('AddRestaurant')}
        accessibilityRole="button"
        accessibilityLabel={t('map.addRestaurant')}
      >
        <Text style={styles.fabText}>+</Text>
      </Pressable>

      <SearchableSelectModal
        visible={isAreaPickerOpen}
        title={t('map.chooseAreaDialogTitle')}
        options={(provincesQuery.data ?? []).map((p) => ({ code: p.name, label: `${p.name} (${p.restaurantCount})` }))}
        onSelect={(option) => void handleProvincePicked(option.code)}
        onClose={() => setAreaPickerOpen(false)}
        emptyMessage={provincesQuery.isError ? t('areas.errorBody') : undefined}
      />

      {selectedRestaurant ? (
        <RestaurantPreviewCard
          restaurant={selectedRestaurant}
          distanceMeters={
            selectedRestaurant.distanceMeters ??
            (deviceLocation
              ? haversineDistanceMeters(deviceLocation, {
                  latitude: selectedRestaurant.lat,
                  longitude: selectedRestaurant.lng,
                })
              : null)
          }
          onClose={() => setSelectedRestaurant(null)}
          onViewDetail={() => {
            const restaurantId = selectedRestaurant.id;
            setSelectedRestaurant(null);
            navigation.navigate('RestaurantDetail', { restaurantId });
          }}
          isFavorited={favoriteIdsQuery.data?.has(selectedRestaurant.id) ?? false}
          onToggleFavorite={() =>
            toggleFavorite.mutate({
              restaurantId: selectedRestaurant.id,
              isFavorited: favoriteIdsQuery.data?.has(selectedRestaurant.id) ?? false,
            })
          }
        />
      ) : null}
    </View>
  );
}

// Height reserved by `topBar` (search pill + quick-chip row) below the safe
// area — banners/refetch-indicator are pushed below this so they never
// overlap the floating search bar.
const TOP_BAR_OFFSET = (Platform.OS === 'ios' ? 56 : 16) + 96;

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    centeredContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
    loadingText: { marginTop: 12, color: colors.textSecondary, fontSize: 14 },
    errorTitle: { fontSize: 18, fontFamily: FONT_FAMILY.bodyBold, color: colors.error, marginBottom: 8 },
    errorBody: { fontSize: 14, color: colors.textSecondary, textAlign: 'center', paddingHorizontal: 32, marginBottom: 20 },
    retryButton: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 24 },
    retryButtonText: { color: colors.onPrimary, fontFamily: FONT_FAMILY.buttonSemiBold },
    topBar: {
      position: 'absolute',
      top: Platform.OS === 'ios' ? 56 : 16,
      left: 16,
      right: 16,
    },
    searchBar: {
      backgroundColor: colors.surface,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 13,
      paddingHorizontal: 18,
      shadowColor: colors.shadow,
      shadowOpacity: 0.06,
      shadowRadius: 6,
      elevation: 3,
    },
    searchBarText: { color: colors.textTertiary, fontSize: 14, fontFamily: FONT_FAMILY.body },
    quickChipRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
    quickChip: {
      backgroundColor: colors.surface,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 6,
      paddingHorizontal: 14,
      shadowColor: colors.shadow,
      shadowOpacity: 0.06,
      shadowRadius: 4,
      elevation: 2,
    },
    quickChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    quickChipText: { color: colors.textPrimary, fontSize: 13, fontFamily: FONT_FAMILY.bodySemiBold },
    quickChipTextActive: { color: colors.onPrimary },
    refetchIndicator: {
      position: 'absolute',
      top: TOP_BAR_OFFSET,
      right: 16,
      backgroundColor: colors.surface,
      borderRadius: 20,
      padding: 6,
      shadowColor: colors.shadow,
      shadowOpacity: 0.15,
      shadowRadius: 6,
      elevation: 3,
    },
    banner: {
      position: 'absolute',
      top: TOP_BAR_OFFSET,
      left: 16,
      right: 16,
      backgroundColor: colors.overlayBanner,
      borderRadius: 14,
      padding: 12,
    },
    bannerStacked: { top: TOP_BAR_OFFSET + 68 },
    bannerText: { color: colors.overlayBannerText, fontSize: 13 },
    bannerActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
    bannerLink: { color: colors.overlayBannerLink, fontWeight: '700', fontSize: 13 },
    bannerDismiss: { color: colors.overlayBannerText, fontSize: 14, fontWeight: '700', paddingHorizontal: 4 },
    emptyState: {
      position: 'absolute',
      top: '40%',
      left: 32,
      right: 32,
      alignItems: 'center',
    },
    // Deliberately theme-invariant (white-translucent-on-map), same rationale
    // as `overlayBanner`: this is a floating label over the MAP TILES (which
    // this module explicitly doesn't re-theme), not part of the app's normal
    // reading surface — flipping it dark would fight the light map beneath it.
    emptyStateTitle: {
      fontSize: 15,
      fontFamily: FONT_FAMILY.bodyBold,
      color: '#333',
      textAlign: 'center',
      backgroundColor: 'rgba(255,255,255,0.9)',
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 14,
      overflow: 'hidden',
    },
    emptyStateHint: {
      fontSize: 13,
      color: '#555',
      textAlign: 'center',
      marginTop: 6,
      backgroundColor: 'rgba(255,255,255,0.9)',
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 12,
      overflow: 'hidden',
    },
    recenterButton: {
      // `bottom` is overridden inline with the floating-tab-bar clearance.
      position: 'absolute',
      right: 16,
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: colors.shadow,
      shadowOpacity: 0.2,
      shadowRadius: 6,
      elevation: 4,
    },
    recenterButtonText: { fontSize: 20, color: colors.primary },
    fab: {
      // `bottom` is overridden inline with the floating-tab-bar clearance.
      position: 'absolute',
      left: 16,
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: colors.shadow,
      shadowOpacity: 0.25,
      shadowRadius: 6,
      elevation: 4,
    },
    fabText: { fontSize: 28, color: colors.onPrimary, fontWeight: '400', marginTop: -2 },
  });
