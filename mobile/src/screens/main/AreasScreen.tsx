import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { DistrictSummaryDto } from '@foodmap/shared-types';
import type { MainStackParamList } from '../../navigation/types';
import { catalogApi } from '../../api/catalog';
import { useDistricts, useProvinces } from '../../hooks/useAreas';
import { useDeviceLocation } from '../../hooks/useDeviceLocation';
import { CenteredEmpty, CenteredError, CenteredLoading } from '../../components/ScreenStates';
import { useTheme, type ThemeColors } from '../../theme/ThemeContext';
import { FONT_FAMILY } from '../../theme/fonts';

type Props = NativeStackScreenProps<MainStackParamList, 'Areas'>;

// Mobile's equivalent of web's home-province cookie — remembers which
// province the user last browsed.
const PROVINCE_STORAGE_KEY = 'areas.province';

/**
 * Browse by area — mobile counterpart of web's province picker + /district/[slug]
 * pages. Province chips come from `GET /provinces` (only provinces that
 * actually have restaurants), areas from `GET /districts?province=`; tapping
 * an area opens SearchResult scoped to it.
 */
export function AreasScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const provincesQuery = useProvinces();
  const [province, setProvince] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const districtsQuery = useDistricts(province);
  const { location, isFallback } = useDeviceLocation();
  const { colors } = useTheme();
  const styles = createStyles(colors);

  // Restore the last province; otherwise fall back to the biggest one so the
  // screen never opens empty.
  useEffect(() => {
    if (province !== null || !provincesQuery.data || provincesQuery.data.length === 0) return;
    const provinces = provincesQuery.data;
    let cancelled = false;
    AsyncStorage.getItem(PROVINCE_STORAGE_KEY).then((stored) => {
      if (cancelled) return;
      const match = stored ? provinces.find((p) => p.name === stored) : undefined;
      const biggest = [...provinces].sort((a, b) => b.restaurantCount - a.restaurantCount)[0];
      setProvince(match?.name ?? biggest.name);
    });
    return () => {
      cancelled = true;
    };
  }, [province, provincesQuery.data]);

  function selectProvince(name: string) {
    setProvince(name);
    void AsyncStorage.setItem(PROVINCE_STORAGE_KEY, name);
  }

  async function handleUseCurrentLocation() {
    if (!location || isFallback) {
      Alert.alert(t('areas.locationUnavailable'));
      return;
    }
    setIsLocating(true);
    try {
      const result = await catalogApi.nearestProvince(location.latitude, location.longitude);
      if (result.name) selectProvince(result.name);
      else Alert.alert(t('areas.noNearbyProvince'));
    } catch {
      Alert.alert(t('areas.errorBody'));
    } finally {
      setIsLocating(false);
    }
  }

  if (provincesQuery.isLoading) return <CenteredLoading />;
  if (provincesQuery.isError) {
    return <CenteredError body={t('areas.errorBody')} onRetry={() => provincesQuery.refetch()} />;
  }
  const provinces = provincesQuery.data ?? [];
  if (provinces.length === 0) return <CenteredEmpty title={t('areas.empty')} />;

  function openArea(district?: DistrictSummaryDto) {
    if (!province) return;
    navigation.navigate('SearchResult', {
      area: {
        province,
        district: district?.name,
        label: district ? `${district.name}, ${province}` : province,
      },
    });
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {provinces.map((p) => (
            <Pressable
              key={p.name}
              style={[styles.chip, province === p.name ? styles.chipActive : null]}
              onPress={() => selectProvince(p.name)}
              accessibilityRole="tab"
              accessibilityState={{ selected: province === p.name }}
            >
              <Text style={[styles.chipText, province === p.name ? styles.chipTextActive : null]}>
                {p.name} · {p.restaurantCount}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <Pressable style={styles.locateButton} onPress={handleUseCurrentLocation} disabled={isLocating} accessibilityRole="button">
          {isLocating ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons name="locate-outline" size={16} color={colors.primary} />
          )}
          <Text style={styles.locateText}>{t('areas.useCurrentLocation')}</Text>
        </Pressable>
      </View>

      <FlatList
        data={districtsQuery.data ?? []}
        keyExtractor={(item) => item.slug}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={
          province ? (
            <Pressable style={styles.row} onPress={() => openArea()}>
              <Ionicons name="map-outline" size={18} color={colors.primary} />
              <Text style={[styles.rowName, styles.rowNameAll]}>{t('areas.allOfProvince', { province })}</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
            </Pressable>
          ) : null
        }
        ListEmptyComponent={
          districtsQuery.isLoading ? (
            <ActivityIndicator style={styles.spinner} color={colors.primary} />
          ) : districtsQuery.isError ? (
            <Pressable onPress={() => districtsQuery.refetch()}>
              <Text style={styles.emptyText}>{t('areas.errorBody')}</Text>
            </Pressable>
          ) : null
        }
        renderItem={({ item }) => (
          <Pressable style={styles.row} onPress={() => openArea(item)}>
            <Ionicons name="location-outline" size={18} color={colors.textSecondary} />
            <Text style={styles.rowName} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={styles.rowCount}>{t('areas.restaurantCount', { count: item.restaurantCount })}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
          </Pressable>
        )}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { paddingTop: 12, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.divider },
    chipsRow: { gap: 8, paddingHorizontal: 16 },
    chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.surfaceAlt },
    chipActive: { backgroundColor: colors.primary },
    chipText: { fontSize: 13, color: colors.textSecondary, fontFamily: FONT_FAMILY.bodySemiBold },
    chipTextActive: { color: colors.onPrimary },
    locateButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingTop: 10 },
    locateText: { fontSize: 13, color: colors.primary, fontFamily: FONT_FAMILY.bodySemiBold },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 14 },
    rowName: { flex: 1, fontSize: 15, color: colors.textPrimary, fontFamily: FONT_FAMILY.bodySemiBold },
    rowNameAll: { color: colors.primary },
    rowCount: { fontSize: 12, color: colors.textTertiary, fontFamily: FONT_FAMILY.meta },
    separator: { height: 1, backgroundColor: colors.divider, marginHorizontal: 16 },
    spinner: { marginVertical: 24 },
    emptyText: { fontSize: 14, color: colors.textTertiary, textAlign: 'center', paddingVertical: 32 },
  });
