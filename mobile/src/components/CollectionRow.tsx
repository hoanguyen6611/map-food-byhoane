import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { CollectionSummaryDto } from '@foodmap/shared-types';
import { useTheme, type ThemeColors } from '../theme/ThemeContext';
import { FONT_FAMILY } from '../theme/fonts';

interface Props {
  collection: CollectionSummaryDto;
  onPress: () => void;
}

/** One of the viewer's collections — shared by CollectionsScreen and the Saved tab's "Danh sách". */
export function CollectionRow({ collection, onPress }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);

  return (
    <Pressable style={styles.row} onPress={onPress}>
      <View style={styles.icon}>
        <Ionicons name="albums-outline" size={22} color={colors.primary} />
      </View>
      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={1}>
          {collection.name}
        </Text>
        {collection.description ? (
          <Text style={styles.description} numberOfLines={2}>
            {collection.description}
          </Text>
        ) : null}
        <View style={styles.metaRow}>
          <Text style={styles.meta}>{t('collections.itemCount', { count: collection.itemCount })}</Text>
          <View style={[styles.badge, collection.isPublic ? styles.badgePublic : null]}>
            <Text style={[styles.badgeText, collection.isPublic ? styles.badgeTextPublic : null]}>
              {collection.isPublic ? t('collections.publicBadge') : t('collections.privateBadge')}
            </Text>
          </View>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
    icon: {
      width: 44,
      height: 44,
      borderRadius: 12,
      backgroundColor: colors.primarySurface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    body: { flex: 1 },
    name: { fontSize: 15, fontFamily: FONT_FAMILY.bodyBold, color: colors.textPrimary },
    description: { fontSize: 13, color: colors.textSecondary, marginTop: 2, fontFamily: FONT_FAMILY.body },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
    meta: { fontSize: 12, color: colors.textTertiary, fontFamily: FONT_FAMILY.meta },
    badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: colors.surfaceAlt },
    badgePublic: { backgroundColor: colors.successBg },
    badgeText: { fontSize: 11, color: colors.textSecondary, fontFamily: FONT_FAMILY.bodySemiBold },
    badgeTextPublic: { color: colors.success },
  });
