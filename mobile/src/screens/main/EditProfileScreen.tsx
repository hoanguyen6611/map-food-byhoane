import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { VN_PROVINCES, matchVnProvince, type CuisineCode } from '@foodmap/shared-types';
import type { MainStackParamList } from '../../navigation/types';
import { useCuisines } from '../../hooks/useCuisines';
import { authApi } from '../../api/auth';
import { ApiError } from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import { useTheme, type ThemeColors } from '../../theme/ThemeContext';
import { FONT_FAMILY } from '../../theme/fonts';
import { AvatarPicker } from '../../components/media/AvatarPicker';
import { SearchableSelectModal } from '../../components/SearchableSelectModal';

type Props = NativeStackScreenProps<MainStackParamList, 'EditProfile'>;

// Per docs/06-database-erd.md / UpdateProfileRequest contract: VN phone
// format, `+84` or leading `0` followed by 9-10 digits.
const VN_PHONE_REGEX = /^(\+84|0)\d{9,10}$/;
// Mirrors UpdateProfileDto's USERNAME_REGEX — the backend stays the source of truth.
const USERNAME_REGEX = /^[a-z][a-z0-9_]{2,23}$/;
const URL_REGEX = /^https?:\/\/\S+$/i;

export function EditProfileScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const setUser = useAuthStore((state) => state.setUser);

  const meQuery = useQuery({ queryKey: ['me'], queryFn: authApi.me });

  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  // Always a dataset province `name` (or '') — web filters by exact match on it.
  const [homeCity, setHomeCity] = useState('');
  const [isProvincePickerOpen, setProvincePickerOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [favoriteCuisines, setFavoriteCuisines] = useState<CuisineCode[]>([]);
  const [facebookUrl, setFacebookUrl] = useState('');
  const [instagramUrl, setInstagramUrl] = useState('');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const cuisinesQuery = useCuisines();
  const [newAvatarPhotoId, setNewAvatarPhotoId] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const { colors } = useTheme();
  const styles = createStyles(colors);

  // Pre-fill the form once `GET /me` resolves (task 5 requirement).
  useEffect(() => {
    if (meQuery.data && !isDirty) {
      setDisplayName(meQuery.data.profile.displayName ?? '');
      setBio(meQuery.data.profile.bio ?? '');
      setHomeCity(matchVnProvince(meQuery.data.profile.homeCity)?.name ?? '');
      setUsername(meQuery.data.profile.username ?? '');
      setIsPublic(meQuery.data.profile.isPublic);
      setFavoriteCuisines(meQuery.data.profile.favoriteCuisines);
      setFacebookUrl(meQuery.data.profile.facebookUrl ?? '');
      setInstagramUrl(meQuery.data.profile.instagramUrl ?? '');
    }
  }, [meQuery.data, isDirty]);

  function markDirty<T>(setter: (value: T) => void) {
    return (value: T) => {
      setIsDirty(true);
      setter(value);
    };
  }

  const displayNameValid = displayName.trim().length >= 2 && displayName.trim().length <= 50;
  const phoneValid = phone.trim().length === 0 || VN_PHONE_REGEX.test(phone.trim());
  const usernameValid = username.trim().length === 0 || USERNAME_REGEX.test(username.trim());
  const facebookValid = facebookUrl.trim().length === 0 || URL_REGEX.test(facebookUrl.trim());
  const instagramValid = instagramUrl.trim().length === 0 || URL_REGEX.test(instagramUrl.trim());
  const canSave = displayNameValid && phoneValid && usernameValid && facebookValid && instagramValid && !isSaving;

  function toggleCuisine(code: CuisineCode) {
    setIsDirty(true);
    setFavoriteCuisines((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  }

  async function handleSave() {
    if (!canSave) {
      return;
    }
    setIsSaving(true);
    setErrorMessage(null);
    setPhoneError(null);
    setUsernameError(null);
    try {
      const updated = await authApi.updateProfile({
        displayName: displayName.trim(),
        bio: bio.trim(),
        homeCity: homeCity.trim(),
        // Same as web's EditProfileModal: blank optional fields are omitted
        // (left unchanged) rather than sent as empty strings.
        ...(username.trim() ? { username: username.trim() } : {}),
        isPublic,
        favoriteCuisines,
        ...(facebookUrl.trim() ? { facebookUrl: facebookUrl.trim() } : {}),
        ...(instagramUrl.trim() ? { instagramUrl: instagramUrl.trim() } : {}),
        ...(phone.trim().length > 0 ? { phone: phone.trim() } : {}),
        // Untouched avatar stays untouched — only send it when the picker
        // actually produced a new, confirmed photo this session.
        ...(newAvatarPhotoId ? { avatarPhotoId: newAvatarPhotoId } : {}),
      });
      queryClient.setQueryData(['me'], updated);
      setUser(updated.user);
      navigation.goBack();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setUsernameError(t('editProfile.usernameTaken'));
      } else if (error instanceof ApiError && error.status === 400 && /phone/i.test(error.message)) {
        // Surface the API's validation message inline; it's the source of
        // truth for phone-format errors (client-side check is best-effort).
        setPhoneError(error.message);
      } else if (error instanceof ApiError && error.status === 400 && /username/i.test(error.message)) {
        setUsernameError(t('editProfile.usernameError'));
      } else if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage(t('auth.networkError'));
      }
    } finally {
      setIsSaving(false);
    }
  }

  if (meQuery.isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator />
      </View>
    );
  }

  if (meQuery.isError) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>{t('editProfile.loadError')}</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {errorMessage ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        <AvatarPicker
          currentAvatarUrl={meQuery.data?.profile.avatarUrl ?? null}
          displayName={displayName}
          onAvatarPhotoIdChange={(photoId) => {
            setIsDirty(true);
            setNewAvatarPhotoId(photoId);
          }}
        />

        <View style={styles.card}>
          <Text style={styles.label}>{t('editProfile.displayNameLabel')}</Text>
          <TextInput
            style={styles.input}
            value={displayName}
            onChangeText={markDirty(setDisplayName)}
            placeholder={t('editProfile.displayNamePlaceholder')}
            placeholderTextColor={colors.textTertiary}
          />
          {!displayNameValid && displayName.length > 0 ? (
            <Text style={styles.fieldError}>{t('editProfile.displayNameError')}</Text>
          ) : null}

          <Text style={styles.label}>{t('editProfile.phoneLabel')}</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={(value) => {
              markDirty(setPhone)(value);
              setPhoneError(null);
            }}
            keyboardType="phone-pad"
            placeholder={t('editProfile.phonePlaceholder')}
            placeholderTextColor={colors.textTertiary}
          />
          {(!phoneValid || phoneError) && (
            <Text style={styles.fieldError}>
              {phoneError ?? t('editProfile.phoneFormatError')}
            </Text>
          )}

          <Text style={styles.label}>{t('editProfile.bioLabel')}</Text>
          <TextInput
            style={[styles.input, styles.multiline]}
            value={bio}
            onChangeText={markDirty(setBio)}
            placeholder={t('editProfile.bioPlaceholder')}
            placeholderTextColor={colors.textTertiary}
            multiline
          />

          <Text style={styles.label}>{t('editProfile.homeCityLabel')}</Text>
          <View style={[styles.input, styles.selectRow]}>
            <Pressable
              style={styles.selectPressable}
              onPress={() => setProvincePickerOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={t('editProfile.homeCityLabel')}
            >
              <Text style={[styles.selectText, !homeCity ? styles.selectPlaceholder : null]}>
                {matchVnProvince(homeCity)?.shortName ?? t('editProfile.homeCityPlaceholder')}
              </Text>
            </Pressable>
            {homeCity ? (
              <Pressable onPress={() => markDirty(setHomeCity)('')} hitSlop={8} accessibilityRole="button">
                <Text style={styles.selectClear}>{t('filter.clear')}</Text>
              </Pressable>
            ) : null}
          </View>
          <SearchableSelectModal
            visible={isProvincePickerOpen}
            title={t('filter.chooseProvince')}
            options={VN_PROVINCES.map((p) => ({ code: p.code, label: p.shortName }))}
            selectedCode={matchVnProvince(homeCity)?.code}
            onSelect={(option) => {
              const selected = VN_PROVINCES.find((p) => p.code === option.code);
              if (selected) markDirty(setHomeCity)(selected.name);
            }}
            onClose={() => setProvincePickerOpen(false)}
          />

          <Text style={styles.label}>{t('editProfile.usernameLabel')}</Text>
          <TextInput
            style={styles.input}
            value={username}
            onChangeText={(value) => {
              markDirty(setUsername)(value.toLowerCase());
              setUsernameError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={24}
            placeholder={t('editProfile.usernamePlaceholder')}
            placeholderTextColor={colors.textTertiary}
          />
          {usernameError || !usernameValid ? (
            <Text style={styles.fieldError}>{usernameError ?? t('editProfile.usernameError')}</Text>
          ) : null}
        </View>

        <View style={[styles.card, styles.cardSpaced]}>
          <Text style={styles.label}>{t('editProfile.favoriteCuisinesLabel')}</Text>
          <View style={styles.chipsRow}>
            {(cuisinesQuery.data ?? []).map((cuisine) => {
              const code = cuisine.code as CuisineCode;
              const selected = favoriteCuisines.includes(code);
              return (
                <Pressable
                  key={cuisine.code}
                  style={[styles.chip, selected ? styles.chipSelected : null]}
                  onPress={() => toggleCuisine(code)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                >
                  <Text style={[styles.chipText, selected ? styles.chipTextSelected : null]}>{cuisine.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.label, styles.labelSpaced]}>{t('editProfile.socialLinksLabel')}</Text>
          <TextInput
            style={styles.input}
            value={facebookUrl}
            onChangeText={markDirty(setFacebookUrl)}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder={t('editProfile.facebookPlaceholder')}
            placeholderTextColor={colors.textTertiary}
          />
          <TextInput
            style={styles.input}
            value={instagramUrl}
            onChangeText={markDirty(setInstagramUrl)}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder={t('editProfile.instagramPlaceholder')}
            placeholderTextColor={colors.textTertiary}
          />
          {!facebookValid || !instagramValid ? <Text style={styles.fieldError}>{t('editProfile.urlError')}</Text> : null}
        </View>

        <View style={[styles.card, styles.cardSpaced, styles.switchRow]}>
          <View style={styles.switchText}>
            <Text style={styles.switchLabel}>{t('editProfile.publicToggleLabel')}</Text>
            <Text style={styles.switchSub}>{t('editProfile.publicToggleSub')}</Text>
          </View>
          <Switch
            value={isPublic}
            onValueChange={markDirty(setIsPublic)}
            trackColor={{ true: colors.primary }}
          />
        </View>

        <Pressable style={[styles.button, !canSave && styles.buttonDisabled]} onPress={handleSave} disabled={!canSave}>
          {isSaving ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.buttonText}>{t('common.save')}</Text>}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
    container: { flexGrow: 1, padding: 24, backgroundColor: colors.background },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 18,
    },
    label: { fontSize: 14, fontFamily: FONT_FAMILY.bodySemiBold, marginBottom: 6, color: colors.textPrimary },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 16,
      paddingHorizontal: 14,
      paddingVertical: 12,
      marginBottom: 14,
      fontSize: 16,
      color: colors.textPrimary,
      backgroundColor: colors.background,
      fontFamily: FONT_FAMILY.body,
    },
    multiline: { minHeight: 80, textAlignVertical: 'top' },
    cardSpaced: { marginTop: 16 },
    labelSpaced: { marginTop: 16 },
    selectRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    selectPressable: { flex: 1 },
    selectText: { fontSize: 16, color: colors.textPrimary, fontFamily: FONT_FAMILY.body },
    selectPlaceholder: { color: colors.textTertiary },
    selectClear: { fontSize: 13, color: colors.primary, fontFamily: FONT_FAMILY.bodySemiBold },
    chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
    },
    chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
    chipText: { fontSize: 13, color: colors.textSecondary, fontFamily: FONT_FAMILY.bodySemiBold },
    chipTextSelected: { color: colors.onPrimary },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    switchText: { flex: 1 },
    switchLabel: { fontSize: 14, fontFamily: FONT_FAMILY.bodySemiBold, color: colors.textPrimary },
    switchSub: { fontSize: 12, color: colors.textTertiary, marginTop: 2, fontFamily: FONT_FAMILY.meta },
    fieldError: { color: colors.error, fontSize: 13, marginBottom: 12, fontFamily: FONT_FAMILY.meta },
    button: {
      backgroundColor: colors.primary,
      borderRadius: 999,
      paddingVertical: 16,
      alignItems: 'center',
      marginTop: 20,
    },
    buttonDisabled: { opacity: 0.5 },
    buttonText: { color: colors.onPrimary, fontSize: 16, fontFamily: FONT_FAMILY.buttonSemiBold },
    errorBanner: {
      backgroundColor: colors.errorBg,
      borderColor: colors.errorBorder,
      borderWidth: 1,
      borderRadius: 16,
      padding: 12,
      marginBottom: 16,
    },
    errorText: { color: colors.error, fontSize: 14, fontFamily: FONT_FAMILY.body },
  });
