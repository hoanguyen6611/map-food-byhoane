import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { FooterSettings } from '@foodmap/shared-types';
import type { MainStackParamList } from '../../navigation/types';
import { useSiteSettings } from '../../hooks/useSiteSettings';
import { webUrl } from '../../lib/share';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { authApi } from '../../api/auth';
import { secureStorage } from '../../lib/secureStorage';
import { unregisterPushNotificationsAsync } from '../../lib/pushNotifications';
import { useAuthStore } from '../../store/authStore';
import { ApiError } from '../../api/client';
import { useTheme, type ThemeColors, type ThemePreference } from '../../theme/ThemeContext';
import { useLocale, type LocalePreference } from '../../i18n/LocaleContext';
import { FONT_FAMILY } from '../../theme/fonts';

/**
 * Settings screen per build-prompts/08. Reachable only from ProfileScreen's
 * menu (post-login) — no AuthGateModal guard needed (see the module's
 * architecture note: MainStack, where this screen lives, is only ever
 * mounted when `isAuthenticated`).
 *
 * Dark mode: a 3-way System/Light/Dark selector (rather than a plain on/off
 * switch) so "follow the OS" stays an explicit, revisitable choice instead
 * of being indistinguishable from "I picked Light because that's what my
 * phone happens to be in right now". Wired straight to `useTheme()`
 * (src/theme/ThemeContext.tsx), which persists the choice to AsyncStorage.
 *
 * Account deletion: destructive + irreversible, so it requires TWO explicit
 * confirmations before calling `authApi.deleteAccount()` — (1) a native
 * `Alert.alert` confirm, then (2) a second on-screen "Xoá tài khoản" button
 * that only appears after step 1, itself requiring one more tap. On success,
 * clears the local session the same way ProfileScreen's `handleLogout` does
 * (`useAuthStore.getState().clearSession()`), which flips
 * `isAuthenticated` and lets RootNavigator fall back to the Auth stack.
 */
type FooterLinkKey = keyof FooterSettings['links'];
const FOOTER_LINK_KEYS: FooterLinkKey[] = ['terms', 'privacy', 'communityGuidelines', 'contact'];
const SOCIAL_ICONS: Record<keyof FooterSettings['social'], keyof typeof Ionicons.glyphMap> = {
  facebook: 'logo-facebook',
  instagram: 'logo-instagram',
  tiktok: 'logo-tiktok',
};

/**
 * Footer links are admin-set as an internal web path ("/terms"), a full URL
 * or a mailto: — same three forms web's SiteFooter accepts. An internal path
 * needs WEB_APP_URL to become openable; without it the link is hidden.
 */
function resolveFooterHref(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) return webUrl(trimmed);
  return trimmed;
}

export function SettingsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const siteSettingsQuery = useSiteSettings();
  const footer = siteSettingsQuery.data?.footer;
  const { colors, preference, setPreference } = useTheme();
  const { t } = useTranslation();
  const { preference: localePreference, setPreference: setLocalePreference } = useLocale();
  const styles = createStyles(colors);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteArmed, setDeleteArmed] = useState(false);

  const themeOptions: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: t('settings.themeSystem') },
    { value: 'light', label: t('settings.themeLight') },
    { value: 'dark', label: t('settings.themeDark') },
  ];
  const languageOptions: { value: LocalePreference; label: string }[] = [
    { value: 'system', label: t('settings.languageSystem') },
    { value: 'vi', label: t('settings.languageVi') },
    { value: 'en', label: t('settings.languageEn') },
  ];

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      // Before the session is cleared — the unregister call needs the token
      // (same order as ProfileScreen's handleLogout).
      await unregisterPushNotificationsAsync().catch(() => undefined);
      const refreshToken = await secureStorage.getRefreshToken();
      if (refreshToken) {
        await authApi.logout({ refreshToken }).catch(() => undefined);
      }
    } finally {
      await useAuthStore.getState().clearSession();
      setIsLoggingOut(false);
    }
  }

  function handleDeletePress() {
    if (!deleteArmed) {
      // Step 1: native confirm dialog.
      Alert.alert(
        t('settings.deleteAccountConfirmTitle'),
        t('settings.deleteAccountConfirmBody'),
        [
          { text: t('settings.cancel'), style: 'cancel' },
          { text: t('settings.deleteAccountConfirmProceed'), style: 'destructive', onPress: () => setDeleteArmed(true) },
        ],
      );
      return;
    }
    // Step 2: the second, explicit on-screen button — already armed, so this
    // tap performs the actual deletion.
    void performDelete();
  }

  async function performDelete() {
    setIsDeleting(true);
    try {
      await authApi.deleteAccount();
      // Mirrors ProfileScreen's logout idiom: clearing the store flips
      // `isAuthenticated`, which is all RootNavigator needs to fall back to
      // the Auth stack — no imperative navigation call needed.
      await useAuthStore.getState().clearSession();
    } catch (error) {
      setDeleteArmed(false);
      const message = error instanceof ApiError ? error.message : t('auth.networkError');
      Alert.alert(t('settings.deleteAccountFailedTitle'), message);
    } finally {
      setIsDeleting(false);
    }
  }

  async function openLink(href: string) {
    try {
      await Linking.openURL(href);
    } catch {
      Alert.alert(t('settings.linkOpenError'));
    }
  }

  const footerLinks = FOOTER_LINK_KEYS.flatMap((key) => {
    const href = footer ? resolveFooterHref(footer.links[key]) : null;
    return href ? [{ key, href }] : [];
  });
  const socialLinks = footer
    ? (Object.keys(SOCIAL_ICONS) as (keyof FooterSettings['social'])[]).flatMap((key) =>
        footer.social[key].trim() ? [{ key, href: footer.social[key].trim() }] : [],
      )
    : [];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.sectionTitle}>{t('settings.appearance')}</Text>
      <View style={styles.segmentRow}>
        {themeOptions.map((option) => {
          const selected = preference === option.value;
          return (
            <Pressable
              key={option.value}
              style={[styles.segment, selected && styles.segmentSelected]}
              onPress={() => setPreference(option.value)}
            >
              <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.sectionTitle, styles.sectionTitleSpaced]}>{t('settings.language')}</Text>
      <View style={styles.segmentRow}>
        {languageOptions.map((option) => {
          const selected = localePreference === option.value;
          return (
            <Pressable
              key={option.value}
              style={[styles.segment, selected && styles.segmentSelected]}
              onPress={() => setLocalePreference(option.value)}
            >
              <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.sectionTitle, styles.sectionTitleSpaced]}>{t('settings.aboutSection')}</Text>
      <Pressable style={styles.linkRow} onPress={() => navigation.navigate('About')} accessibilityRole="link">
        <Text style={styles.menuItemText}>{t('settings.aboutLink')}</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
      </Pressable>
      {footerLinks.map(({ key, href }) => (
        <Pressable key={key} style={styles.linkRow} onPress={() => openLink(href)} accessibilityRole="link">
          <Text style={styles.menuItemText}>{t(`settings.${key}`)}</Text>
          <Ionicons name="open-outline" size={16} color={colors.textTertiary} />
        </Pressable>
      ))}
      {socialLinks.length > 0 ? (
        <View style={styles.socialRow}>
          <Text style={styles.socialLabel}>{t('settings.followUs')}</Text>
          {socialLinks.map(({ key, href }) => (
            <Pressable key={key} onPress={() => openLink(href)} hitSlop={8} accessibilityRole="link" accessibilityLabel={key}>
              <Ionicons name={SOCIAL_ICONS[key]} size={22} color={colors.textSecondary} />
            </Pressable>
          ))}
        </View>
      ) : null}

      <Text style={[styles.sectionTitle, styles.sectionTitleSpaced]}>{t('settings.account')}</Text>
      <Pressable style={styles.menuItem} onPress={handleLogout} disabled={isLoggingOut}>
        {isLoggingOut ? (
          <ActivityIndicator color={colors.error} />
        ) : (
          <Text style={[styles.menuItemText, styles.logoutText]}>{t('settings.logout')}</Text>
        )}
      </Pressable>

      <View style={styles.dangerZone}>
        <View style={styles.dangerHeaderRow}>
          <Ionicons name="warning-outline" size={16} color={colors.error} />
          <Text style={styles.dangerTitle}>{t('settings.deleteAccountTitle')}</Text>
        </View>
        <Text style={styles.dangerBody}>{t('settings.deleteAccountBody')}</Text>
        <Pressable
          style={[styles.deleteButton, isDeleting && styles.deleteButtonDisabled]}
          onPress={handleDeletePress}
          disabled={isDeleting}
        >
          {isDeleting ? (
            <ActivityIndicator color={colors.onPrimary} />
          ) : (
            <Text style={styles.deleteButtonText}>
              {deleteArmed ? t('settings.deleteAccountConfirmButton') : t('settings.deleteAccountButton')}
            </Text>
          )}
        </Pressable>
        {deleteArmed && !isDeleting ? (
          <Pressable style={styles.cancelDeleteButton} onPress={() => setDeleteArmed(false)}>
            <Text style={styles.cancelDeleteButtonText}>{t('settings.cancel')}</Text>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 20, paddingBottom: 40 },
    linkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 14,
      paddingHorizontal: 4,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
    },
    socialRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
      paddingVertical: 14,
      paddingHorizontal: 4,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
    },
    socialLabel: { flex: 1, fontSize: 14, color: colors.textSecondary, fontFamily: FONT_FAMILY.body },
    sectionTitle: {
      fontSize: 13,
      fontFamily: FONT_FAMILY.bodyBold,
      color: colors.textSecondary,
      textTransform: 'uppercase',
      marginBottom: 10,
    },
    sectionTitleSpaced: { marginTop: 32 },
    segmentRow: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 999, padding: 4 },
    segment: { flex: 1, paddingVertical: 8, borderRadius: 999, alignItems: 'center' },
    segmentSelected: {
      backgroundColor: colors.surface,
      shadowColor: colors.shadow,
      shadowOpacity: 0.1,
      shadowRadius: 3,
      elevation: 1,
    },
    segmentText: { fontSize: 13, fontFamily: FONT_FAMILY.bodySemiBold, color: colors.textSecondary },
    segmentTextSelected: { color: colors.primary },
    menuItem: {
      paddingVertical: 14,
      paddingHorizontal: 4,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
    },
    menuItemText: { fontSize: 16, fontFamily: FONT_FAMILY.bodyMedium, color: colors.textPrimary },
    logoutText: { color: colors.error, fontFamily: FONT_FAMILY.bodyBold },
    dangerZone: {
      marginTop: 32,
      padding: 16,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.errorBorder,
      backgroundColor: colors.errorBg,
    },
    dangerHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
    dangerTitle: { fontSize: 14, fontFamily: FONT_FAMILY.bodyBold, color: colors.error },
    dangerBody: { fontSize: 12, color: colors.error, marginBottom: 14, lineHeight: 17, fontFamily: FONT_FAMILY.body },
    deleteButton: { backgroundColor: colors.error, borderRadius: 999, paddingVertical: 12, alignItems: 'center' },
    deleteButtonDisabled: { opacity: 0.6 },
    deleteButtonText: { color: colors.onPrimary, fontFamily: FONT_FAMILY.buttonSemiBold, fontSize: 14 },
    cancelDeleteButton: { alignItems: 'center', paddingVertical: 10 },
    cancelDeleteButtonText: { color: colors.textSecondary, fontSize: 13, fontFamily: FONT_FAMILY.bodySemiBold },
  });
