import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, type ThemeColors } from '../theme/ThemeContext';
import { FONT_FAMILY } from '../theme/fonts';

export interface CollectionFormValues {
  name: string;
  description: string;
  isPublic: boolean;
}

interface Props {
  visible: boolean;
  /** Edit mode when set — also reveals the public toggle (create has no `isPublic`, same as web's create form). */
  initialValues?: CollectionFormValues;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onSubmit: (values: CollectionFormValues) => void;
  onDismiss: () => void;
}

const NAME_MAX_LENGTH = 100;
const DESCRIPTION_MAX_LENGTH = 500;

/** Create/edit collection form, as a bottom sheet — mirrors web's CollectionForm fields. */
export function CollectionFormModal({ visible, initialValues, isSubmitting, errorMessage, onSubmit, onDismiss }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const isEditing = initialValues !== undefined;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Re-seed every time the sheet opens, so reopening after a cancel doesn't
  // show stale half-typed input.
  useEffect(() => {
    if (visible) {
      setName(initialValues?.name ?? '');
      setDescription(initialValues?.description ?? '');
      setIsPublic(initialValues?.isPublic ?? false);
      setLocalError(null);
    }
  }, [visible, initialValues]);

  function handleSubmit() {
    if (!name.trim()) {
      setLocalError(t('collections.nameRequiredError'));
      return;
    }
    setLocalError(null);
    onSubmit({ name: name.trim(), description: description.trim(), isPublic });
  }

  const shownError = localError ?? errorMessage ?? null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onDismiss}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={onDismiss}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            <Text style={styles.title}>
              {isEditing ? t('collections.editHeading') : t('collections.createHeading')}
            </Text>

            <Text style={styles.label}>{t('collections.nameLabel')}</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              maxLength={NAME_MAX_LENGTH}
              placeholder={t('collections.newCollectionPlaceholder')}
              placeholderTextColor={colors.textTertiary}
              autoFocus
            />

            <Text style={styles.label}>{t('collections.descriptionLabel')}</Text>
            <TextInput
              style={[styles.input, styles.textarea]}
              value={description}
              onChangeText={setDescription}
              maxLength={DESCRIPTION_MAX_LENGTH}
              multiline
            />

            {isEditing ? (
              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text style={styles.switchLabel}>{t('collections.publicToggleLabel')}</Text>
                  <Text style={styles.switchSub}>{t('collections.publicToggleSub')}</Text>
                </View>
                <Switch value={isPublic} onValueChange={setIsPublic} trackColor={{ true: colors.primary }} />
              </View>
            ) : null}

            {shownError ? <Text style={styles.error}>{shownError}</Text> : null}

            <View style={styles.buttonsRow}>
              <Pressable style={[styles.button, styles.buttonSecondary]} onPress={onDismiss}>
                <Text style={styles.buttonSecondaryText}>{t('common.cancel')}</Text>
              </Pressable>
              <Pressable
                style={[styles.button, isSubmitting ? styles.buttonDisabled : null]}
                onPress={handleSubmit}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={styles.buttonText}>{t('common.save')}</Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    backdrop: { flex: 1, backgroundColor: colors.overlayScrim, justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      padding: 20,
      paddingBottom: 32,
    },
    title: { fontSize: 18, fontFamily: FONT_FAMILY.heading, color: colors.textPrimary, marginBottom: 12 },
    label: { fontSize: 13, fontFamily: FONT_FAMILY.bodySemiBold, color: colors.textSecondary, marginTop: 10, marginBottom: 6 },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: colors.textPrimary,
      fontFamily: FONT_FAMILY.body,
    },
    textarea: { minHeight: 72, textAlignVertical: 'top' },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 },
    switchText: { flex: 1 },
    switchLabel: { fontSize: 14, fontFamily: FONT_FAMILY.bodySemiBold, color: colors.textPrimary },
    switchSub: { fontSize: 12, color: colors.textTertiary, marginTop: 2, fontFamily: FONT_FAMILY.meta },
    error: { fontSize: 13, color: colors.error, marginTop: 12, fontFamily: FONT_FAMILY.body },
    buttonsRow: { flexDirection: 'row', gap: 12, marginTop: 20 },
    button: { flex: 1, alignItems: 'center', backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 12 },
    buttonDisabled: { opacity: 0.6 },
    buttonText: { color: colors.onPrimary, fontFamily: FONT_FAMILY.buttonSemiBold, fontSize: 14 },
    buttonSecondary: { backgroundColor: colors.surfaceAlt },
    buttonSecondaryText: { color: colors.textPrimary, fontFamily: FONT_FAMILY.buttonSemiBold, fontSize: 14 },
  });
