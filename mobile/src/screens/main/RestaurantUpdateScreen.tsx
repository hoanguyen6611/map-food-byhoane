import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type {
  ContributionStatus,
  CrowdedLevel,
  EditableRestaurantField,
  PowerOutletLevel,
  RestaurantDetailDto,
  SeatAvailabilityLevel,
  SocialPlatform,
  StatusReportRequest,
} from '@foodmap/shared-types';
import type { MainStackParamList } from '../../navigation/types';
import { useRestaurantDetail } from '../../hooks/useRestaurantDetail';
import { useCreateEditSuggestion, useCreateStatusReport } from '../../hooks/useContributions';
import { ApiError } from '../../api/client';
import { CenteredError, CenteredLoading } from '../../components/ScreenStates';
import { useTheme, type ThemeColors } from '../../theme/ThemeContext';

type Props = NativeStackScreenProps<MainStackParamList, 'RestaurantUpdate'>;

type Tab = 'now' | 'change' | 'edit';
type ChangeKind = 'hours_change' | 'moved' | 'wrong_info' | 'closure';

const CROWDED_LEVELS: CrowdedLevel[] = ['empty', 'light', 'moderate', 'crowded', 'full'];
const SEAT_LEVELS: SeatAvailabilityLevel[] = ['plenty', 'limited', 'full'];
const OUTLET_LEVELS: PowerOutletLevel[] = ['plenty', 'some', 'none'];
const CHANGE_KINDS: ChangeKind[] = ['hours_change', 'moved', 'wrong_info', 'closure'];
const DESCRIPTION_MAX_LENGTH = 500;
const VN_PHONE_REGEX = /^(\+84|0)\d{9,10}$/;
const URL_REGEX = /^https?:\/\/\S+$/i;

// Plain-text fields only. Location/opening hours/facilities need structured
// editors — hours and moves go through "Báo thay đổi" (described in text)
// instead, which moderators apply by hand.
type TextField = Extract<
  EditableRestaurantField,
  'name' | 'description' | 'phone' | 'address.line' | 'websiteUrl' | 'facebookUrl' | 'instagramUrl' | 'tiktokUrl'
>;
const TEXT_FIELDS: TextField[] = [
  'name',
  'phone',
  'address.line',
  'description',
  'websiteUrl',
  'facebookUrl',
  'instagramUrl',
  'tiktokUrl',
];
const FIELD_LABEL_KEYS: Record<TextField, string> = {
  name: 'restaurantUpdate.field_name',
  description: 'restaurantUpdate.field_description',
  phone: 'restaurantUpdate.field_phone',
  'address.line': 'restaurantUpdate.field_addressLine',
  websiteUrl: 'restaurantUpdate.field_websiteUrl',
  facebookUrl: 'restaurantUpdate.field_facebookUrl',
  instagramUrl: 'restaurantUpdate.field_instagramUrl',
  tiktokUrl: 'restaurantUpdate.field_tiktokUrl',
};
const URL_FIELD_PLATFORM: Partial<Record<TextField, SocialPlatform>> = {
  websiteUrl: 'website',
  facebookUrl: 'facebook',
  instagramUrl: 'instagram',
  tiktokUrl: 'tiktok',
};

function currentValueOf(restaurant: RestaurantDetailDto, field: TextField): string | null {
  switch (field) {
    case 'name':
      return restaurant.name;
    case 'description':
      return restaurant.description;
    case 'phone':
      return restaurant.phone;
    case 'address.line':
      return restaurant.address.line;
    default: {
      const platform = URL_FIELD_PLATFORM[field];
      return restaurant.socialLinks.find((l) => l.platform === platform)?.url ?? null;
    }
  }
}

/**
 * "Cập nhật thông tin quán" — UI for the two contribution endpoints mobile
 * already had API/hooks for but never surfaced: status reports (live
 * crowd/seat/outlet/parking, plus moderated hours/move/wrong-info/closure)
 * and single-field edit suggestions. Same radio-row look as ReportContent.
 */
export function RestaurantUpdateScreen({ route, navigation }: Props) {
  const { t } = useTranslation();
  const { restaurantId } = route.params;
  const detailQuery = useRestaurantDetail(restaurantId);
  const statusReport = useCreateStatusReport(restaurantId);
  const editSuggestion = useCreateEditSuggestion(restaurantId);
  const { colors } = useTheme();
  const styles = createStyles(colors);

  const [tab, setTab] = useState<Tab>('now');
  const [hasCar, setHasCar] = useState(false);
  const [hasMotorbike, setHasMotorbike] = useState(true);
  const [isFree, setIsFree] = useState(false);
  const [changeKind, setChangeKind] = useState<ChangeKind | null>(null);
  const [description, setDescription] = useState('');
  const [field, setField] = useState<TextField | null>(null);
  const [newValue, setNewValue] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const isSubmitting = statusReport.isPending || editSuggestion.isPending;

  function showSuccess(status: ContributionStatus) {
    const applied = status === 'auto_approved' || status === 'approved';
    Alert.alert(
      t('restaurantUpdate.successTitle'),
      applied ? t('restaurantUpdate.successApplied') : t('restaurantUpdate.successPending'),
      [{ text: t('common.ok'), onPress: () => navigation.goBack() }],
    );
  }

  function handleError(error: unknown) {
    if (error instanceof ApiError && error.status === 429) {
      setFormError(t('restaurantUpdate.rateLimited'));
    } else if (error instanceof ApiError && error.status === 400) {
      const message = error.body?.message;
      setFormError(Array.isArray(message) ? message.join('\n') : (message ?? t('restaurantUpdate.error')));
    } else {
      setFormError(t('restaurantUpdate.error'));
    }
  }

  function sendStatusReport(body: StatusReportRequest) {
    if (isSubmitting) return;
    setFormError(null);
    statusReport.mutate(body, { onSuccess: (res) => showSuccess(res.status), onError: handleError });
  }

  function submitChange() {
    if (!changeKind) return;
    const text = description.trim();
    if (changeKind !== 'closure' && !text) {
      setFormError(t('restaurantUpdate.descriptionRequired'));
      return;
    }
    sendStatusReport(
      changeKind === 'closure'
        ? { kind: 'closure', ...(text ? { description: text } : {}) }
        : { kind: changeKind, description: text },
    );
  }

  function submitEdit() {
    if (!field || isSubmitting) return;
    const value = newValue.trim();
    if (!value) {
      setFormError(t('restaurantUpdate.newValueRequired'));
      return;
    }
    if (field === 'phone' && !VN_PHONE_REGEX.test(value)) {
      setFormError(t('restaurantUpdate.phoneInvalid'));
      return;
    }
    if (URL_FIELD_PLATFORM[field] && !URL_REGEX.test(value)) {
      setFormError(t('restaurantUpdate.urlInvalid'));
      return;
    }
    setFormError(null);
    editSuggestion.mutate(
      { fieldName: field, newValue: value },
      { onSuccess: (res) => showSuccess(res.status), onError: handleError },
    );
  }

  if (detailQuery.isLoading) return <CenteredLoading />;
  if (detailQuery.isError || !detailQuery.data) {
    return <CenteredError body={t('restaurantUpdate.error')} onRetry={() => detailQuery.refetch()} />;
  }
  const restaurant = detailQuery.data;

  function LevelRow<T extends string>({
    title,
    levels,
    prefix,
    onPick,
  }: {
    title: string;
    levels: T[];
    prefix: string;
    onPick: (level: T) => void;
  }) {
    return (
      <View style={styles.block}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <View style={styles.chipsRow}>
          {levels.map((level) => (
            <Pressable
              key={level}
              style={[styles.chip, isSubmitting ? styles.disabled : null]}
              onPress={() => onPick(level)}
              disabled={isSubmitting}
              accessibilityRole="button"
            >
              <Text style={styles.chipText}>{t(`restaurantUpdate.${prefix}_${level}`)}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  function Radio({ selected, label, onPress }: { selected: boolean; label: string; onPress: () => void }) {
    return (
      <Pressable style={styles.radioRow} onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: selected }}>
        <Ionicons
          name={selected ? 'radio-button-on' : 'radio-button-off'}
          size={20}
          color={selected ? colors.primary : colors.textTertiary}
        />
        <Text style={styles.radioLabel}>{label}</Text>
      </Pressable>
    );
  }

  const currentValue = field ? currentValueOf(restaurant, field) : null;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.restaurantName}>{restaurant.name}</Text>

      <View style={styles.tabsRow}>
        {(['now', 'change', 'edit'] as Tab[]).map((value) => (
          <Pressable
            key={value}
            style={[styles.tab, tab === value ? styles.tabActive : null]}
            onPress={() => {
              setTab(value);
              setFormError(null);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === value }}
          >
            <Text style={[styles.tabText, tab === value ? styles.tabTextActive : null]}>
              {t(value === 'now' ? 'restaurantUpdate.tabNow' : value === 'change' ? 'restaurantUpdate.tabChange' : 'restaurantUpdate.tabEdit')}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'now' ? (
        <View>
          <Text style={styles.hint}>{t('restaurantUpdate.nowHint')}</Text>
          <LevelRow
            title={t('restaurantUpdate.crowdedTitle')}
            levels={CROWDED_LEVELS}
            prefix="crowded"
            onPick={(level) => sendStatusReport({ kind: 'crowded', crowdedLevel: level })}
          />
          <LevelRow
            title={t('restaurantUpdate.seatTitle')}
            levels={SEAT_LEVELS}
            prefix="seat"
            onPick={(level) => sendStatusReport({ kind: 'seat', seatLevel: level })}
          />
          <LevelRow
            title={t('restaurantUpdate.outletTitle')}
            levels={OUTLET_LEVELS}
            prefix="outlet"
            onPick={(level) => sendStatusReport({ kind: 'outlet', outletLevel: level })}
          />
          <View style={styles.block}>
            <Text style={styles.sectionTitle}>{t('restaurantUpdate.parkingTitle')}</Text>
            {[
              { label: t('restaurantUpdate.parkingMotorbike'), value: hasMotorbike, set: setHasMotorbike },
              { label: t('restaurantUpdate.parkingCar'), value: hasCar, set: setHasCar },
              { label: t('restaurantUpdate.parkingFree'), value: isFree, set: setIsFree },
            ].map((row) => (
              <View key={row.label} style={styles.switchRow}>
                <Text style={styles.radioLabel}>{row.label}</Text>
                <Switch value={row.value} onValueChange={row.set} trackColor={{ true: colors.primary }} />
              </View>
            ))}
            <Pressable
              style={[styles.secondaryButton, isSubmitting ? styles.disabled : null]}
              onPress={() =>
                sendStatusReport({ kind: 'parking', hasCarParking: hasCar, hasMotorbikeParking: hasMotorbike, isFree })
              }
              disabled={isSubmitting}
            >
              <Text style={styles.secondaryButtonText}>{t('restaurantUpdate.parkingSubmit')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {tab === 'change' ? (
        <View>
          <Text style={styles.hint}>{t('restaurantUpdate.changeHint')}</Text>
          {CHANGE_KINDS.map((kind) => (
            <Radio
              key={kind}
              selected={changeKind === kind}
              label={t(`restaurantUpdate.kind_${kind}`)}
              onPress={() => setChangeKind(kind)}
            />
          ))}
          <Text style={[styles.sectionTitle, styles.sectionTitleSpaced]}>{t('restaurantUpdate.descriptionLabel')}</Text>
          <TextInput
            style={styles.textarea}
            multiline
            maxLength={DESCRIPTION_MAX_LENGTH}
            placeholder={t('restaurantUpdate.descriptionPlaceholder')}
            placeholderTextColor={colors.textTertiary}
            value={description}
            onChangeText={setDescription}
          />
          <Pressable
            style={[styles.submitButton, !changeKind || isSubmitting ? styles.disabled : null]}
            onPress={submitChange}
            disabled={!changeKind || isSubmitting}
          >
            <Text style={styles.submitButtonText}>
              {isSubmitting ? t('restaurantUpdate.submitting') : t('restaurantUpdate.submit')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {tab === 'edit' ? (
        <View>
          <Text style={styles.hint}>{t('restaurantUpdate.editHint')}</Text>
          <Text style={styles.sectionTitle}>{t('restaurantUpdate.fieldLabel')}</Text>
          {TEXT_FIELDS.map((f) => (
            <Radio
              key={f}
              selected={field === f}
              label={t(FIELD_LABEL_KEYS[f])}
              onPress={() => {
                setField(f);
                setNewValue('');
                setFormError(null);
              }}
            />
          ))}
          {field ? (
            <>
              <Text style={[styles.sectionTitle, styles.sectionTitleSpaced]}>{t('restaurantUpdate.newValueLabel')}</Text>
              <Text style={styles.currentValue} numberOfLines={3}>
                {currentValue ? t('restaurantUpdate.currentValue', { value: currentValue }) : t('restaurantUpdate.currentEmpty')}
              </Text>
              <TextInput
                style={[styles.textarea, field !== 'description' ? styles.singleLine : null]}
                multiline={field === 'description'}
                maxLength={field === 'description' ? 2000 : 255}
                value={newValue}
                onChangeText={setNewValue}
                autoCapitalize={URL_FIELD_PLATFORM[field] ? 'none' : 'sentences'}
                keyboardType={field === 'phone' ? 'phone-pad' : URL_FIELD_PLATFORM[field] ? 'url' : 'default'}
                placeholderTextColor={colors.textTertiary}
              />
              <Pressable
                style={[styles.submitButton, isSubmitting ? styles.disabled : null]}
                onPress={submitEdit}
                disabled={isSubmitting}
              >
                <Text style={styles.submitButtonText}>
                  {isSubmitting ? t('restaurantUpdate.submitting') : t('restaurantUpdate.submit')}
                </Text>
              </Pressable>
            </>
          ) : null}
        </View>
      ) : null}

      {formError ? <Text style={styles.formError}>{formError}</Text> : null}
    </ScrollView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 16, paddingBottom: 48 },
    restaurantName: { fontSize: 13, color: colors.textTertiary, marginBottom: 12 },
    tabsRow: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 999, padding: 4, marginBottom: 12 },
    tab: { flex: 1, paddingVertical: 8, borderRadius: 999, alignItems: 'center' },
    tabActive: { backgroundColor: colors.surface },
    tabText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
    tabTextActive: { color: colors.primary },
    hint: { fontSize: 12, color: colors.textTertiary, marginBottom: 8, lineHeight: 17 },
    block: { marginTop: 16 },
    sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginBottom: 8 },
    sectionTitleSpaced: { marginTop: 20 },
    chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    chipText: { fontSize: 13, color: colors.textPrimary, fontWeight: '600' },
    switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
    radioRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
    radioLabel: { fontSize: 14, color: colors.textPrimary, flexShrink: 1 },
    currentValue: { fontSize: 12, color: colors.textSecondary, marginBottom: 8 },
    textarea: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 10,
      minHeight: 90,
      textAlignVertical: 'top',
      fontSize: 14,
      color: colors.textPrimary,
      backgroundColor: colors.surface,
    },
    singleLine: { minHeight: 0 },
    secondaryButton: {
      marginTop: 10,
      borderRadius: 14,
      paddingVertical: 12,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.primary,
    },
    secondaryButtonText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
    submitButton: { backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 20 },
    submitButtonText: { color: colors.onPrimary, fontWeight: '700', fontSize: 15 },
    disabled: { opacity: 0.5 },
    formError: { color: colors.error, fontSize: 13, marginTop: 16, textAlign: 'center' },
  });
