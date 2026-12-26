import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { MainStackParamList } from '../../navigation/types';
import { useCreateOwnerClaim } from '../../hooks/useContributions';
import { ApiError } from '../../api/client';
import { useTheme, type ThemeColors } from '../../theme/ThemeContext';
import { FONT_FAMILY } from '../../theme/fonts';

type Props = NativeStackScreenProps<MainStackParamList, 'OwnerClaim'>;

// Same VN phone shape EditProfileScreen checks; the backend validates with
// IsPhoneNumber('VN') regardless.
const VN_PHONE_REGEX = /^(\+84|0)\d{9,10}$/;
const NOTE_MIN_LENGTH = 10;
const NOTE_MAX_LENGTH = 1000;

/**
 * Mobile port of web's OwnerClaimForm. Proof photos are left out on purpose:
 * the API only takes externally-hosted `proofPhotoUrls` (web's ImageKit
 * flow), which mobile's S3 upload pipeline doesn't produce — they're
 * optional server-side, so the claim still submits fine without them.
 */
export function OwnerClaimScreen({ route, navigation }: Props) {
  const { t } = useTranslation();
  const { restaurantId, restaurantName } = route.params;
  const createClaim = useCreateOwnerClaim(restaurantId);
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { colors } = useTheme();
  const styles = createStyles(colors);

  function handleSubmit() {
    if (!VN_PHONE_REGEX.test(phone.trim())) {
      setError(t('ownerClaim.phoneInvalid'));
      return;
    }
    if (note.trim().length < NOTE_MIN_LENGTH) {
      setError(t('ownerClaim.noteTooShort'));
      return;
    }
    setError(null);
    createClaim.mutate(
      { contactPhone: phone.trim(), note: note.trim() },
      {
        onSuccess: () => {
          Alert.alert(t('ownerClaim.successTitle'), t('ownerClaim.success'), [
            { text: t('common.ok'), onPress: () => navigation.goBack() },
          ]);
        },
        onError: (err) => {
          if (err instanceof ApiError && err.status === 409) {
            setError(t('ownerClaim.conflict'));
            return;
          }
          if (err instanceof ApiError && err.status === 400) {
            const message = err.body?.message;
            setError(Array.isArray(message) ? message.join('\n') : (message ?? t('ownerClaim.error')));
            return;
          }
          setError(t('ownerClaim.error'));
        },
      },
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.restaurantName}>{restaurantName}</Text>
        <Text style={styles.question}>{t('ownerClaim.question')}</Text>
        <Text style={styles.body}>{t('ownerClaim.body')}</Text>

        <Text style={styles.label}>{t('ownerClaim.phoneLabel')}</Text>
        <TextInput
          style={styles.input}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder="0901234567"
          placeholderTextColor={colors.textTertiary}
          autoComplete="tel"
        />

        <Text style={styles.label}>{t('ownerClaim.noteLabel')}</Text>
        <TextInput
          style={[styles.input, styles.textarea]}
          value={note}
          onChangeText={setNote}
          multiline
          maxLength={NOTE_MAX_LENGTH}
          placeholder={t('ownerClaim.notePlaceholder')}
          placeholderTextColor={colors.textTertiary}
        />
        <Text style={styles.counter}>
          {note.length}/{NOTE_MAX_LENGTH}
        </Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          style={[styles.submit, createClaim.isPending ? styles.submitDisabled : null]}
          onPress={handleSubmit}
          disabled={createClaim.isPending}
          accessibilityRole="button"
        >
          {createClaim.isPending ? (
            <ActivityIndicator color={colors.onPrimary} />
          ) : (
            <Text style={styles.submitText}>{t('ownerClaim.submit')}</Text>
          )}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 20, paddingBottom: 40 },
    restaurantName: { fontSize: 13, color: colors.textTertiary, fontFamily: FONT_FAMILY.meta },
    question: { fontSize: 20, fontFamily: FONT_FAMILY.heading, color: colors.textPrimary, marginTop: 4 },
    body: { fontSize: 14, color: colors.textSecondary, marginTop: 8, lineHeight: 20, fontFamily: FONT_FAMILY.body },
    label: { fontSize: 13, fontFamily: FONT_FAMILY.bodySemiBold, color: colors.textSecondary, marginTop: 20, marginBottom: 6 },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 15,
      color: colors.textPrimary,
      fontFamily: FONT_FAMILY.body,
    },
    textarea: { minHeight: 120, textAlignVertical: 'top' },
    counter: { fontSize: 11, color: colors.textTertiary, textAlign: 'right', marginTop: 4, fontFamily: FONT_FAMILY.meta },
    error: { fontSize: 13, color: colors.error, marginTop: 12, fontFamily: FONT_FAMILY.body },
    submit: { marginTop: 24, backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 14, alignItems: 'center' },
    submitDisabled: { opacity: 0.6 },
    submitText: { color: colors.onPrimary, fontFamily: FONT_FAMILY.buttonSemiBold, fontSize: 15 },
  });
