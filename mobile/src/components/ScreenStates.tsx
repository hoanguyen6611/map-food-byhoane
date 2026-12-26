import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, type ThemeColors } from '../theme/ThemeContext';
import { FONT_FAMILY } from '../theme/fonts';

/**
 * Full-screen loading / error / empty states and a prev-next pager — the
 * same blocks MyReviews/Notifications/etc. each inline, shared here by the
 * social/collection screens so they don't copy the styles a fifth time.
 */
export function CenteredLoading() {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  return (
    <View style={styles.centered}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

export function CenteredError({ title, body, onRetry }: { title?: string; body?: string; onRetry?: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  return (
    <View style={styles.centered}>
      <Text style={styles.errorTitle}>{title ?? t('common.noConnectionTitle')}</Text>
      {body ? <Text style={styles.body}>{body}</Text> : null}
      {onRetry ? (
        <Pressable style={styles.button} onPress={onRetry}>
          <Text style={styles.buttonText}>{t('common.retry')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function CenteredEmpty({
  title,
  body,
  actionLabel,
  onAction,
}: {
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  return (
    <View style={styles.centered}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {body ? <Text style={styles.body}>{body}</Text> : null}
      {actionLabel && onAction ? (
        <Pressable style={styles.button} onPress={onAction}>
          <Text style={styles.buttonText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Pager({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (page: number) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  if (totalPages <= 1) return null;
  return (
    <View style={styles.pagerRow}>
      <Pressable
        style={[styles.pagerButton, page <= 1 ? styles.pagerButtonDisabled : null]}
        onPress={() => onChange(Math.max(1, page - 1))}
        disabled={page <= 1}
      >
        <Text style={styles.pagerButtonText}>{t('common.prev')}</Text>
      </Pressable>
      <Text style={styles.pagerLabel}>{t('common.pageOf', { page, totalPages })}</Text>
      <Pressable
        style={[styles.pagerButton, page >= totalPages ? styles.pagerButtonDisabled : null]}
        onPress={() => onChange(Math.min(totalPages, page + 1))}
        disabled={page >= totalPages}
      >
        <Text style={styles.pagerButtonText}>{t('common.next')}</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    centered: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.background,
      paddingHorizontal: 32,
      paddingVertical: 48,
    },
    errorTitle: { fontSize: 18, fontFamily: FONT_FAMILY.bodyBold, color: colors.error, marginBottom: 8 },
    emptyTitle: { fontSize: 16, fontFamily: FONT_FAMILY.bodyBold, color: colors.textPrimary, textAlign: 'center' },
    body: { fontSize: 14, color: colors.textSecondary, textAlign: 'center', marginTop: 6, fontFamily: FONT_FAMILY.body },
    button: { backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 24, marginTop: 20 },
    buttonText: { color: colors.onPrimary, fontFamily: FONT_FAMILY.buttonSemiBold },
    pagerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, paddingVertical: 20 },
    pagerButton: { backgroundColor: colors.surfaceAlt, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 16 },
    pagerButtonDisabled: { opacity: 0.4 },
    pagerButtonText: { fontSize: 13, fontFamily: FONT_FAMILY.bodyBold, color: colors.textPrimary },
    pagerLabel: { fontSize: 13, color: colors.textSecondary, fontFamily: FONT_FAMILY.meta },
  });
