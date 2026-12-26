import { useState } from 'react';
import { ScrollView, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { DEFAULT_SITE_SETTINGS, type AboutContent } from '@foodmap/shared-types';
import type { AboutSection, MainStackParamList } from '../../navigation/types';
import { useSiteSettings } from '../../hooks/useSiteSettings';
import { searchApi } from '../../api/search';
import { REVIEW_CRITERIA_ORDER } from '../../lib/reviewLabels';
import { useLocale } from '../../i18n/LocaleContext';
import { useTheme, type ThemeColors } from '../../theme/ThemeContext';
import { FONT_FAMILY } from '../../theme/fonts';

type Props = NativeStackScreenProps<MainStackParamList, 'About'>;

const SECTIONS: AboutSection[] = ['cach-cham-diem', 'tieu-chi', 'kiem-duyet', 'du-lieu', 'cap-do-thanh-vien'];
const BADGE_CODES = ['contributor_10', 'coffee_hunter', 'helpful_100'] as const;

/** The About copy uses web's ICU `{name}` placeholders — filled in here rather than through i18next. */
function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

/**
 * Mobile port of web's /about — same five sections and the same
 * admin-editable copy from `GET /site-settings` (shared defaults until an
 * admin saves). The numbers (threshold, points, level steps) come from the
 * same settings, so they never drift from what the backend actually uses.
 */
export function AboutScreen({ route }: Props) {
  const { locale } = useLocale();
  const { t } = useTranslation();
  const settingsQuery = useSiteSettings();
  const [section, setSection] = useState<AboutSection>(route.params?.section ?? 'cach-cham-diem');
  const { colors } = useTheme();
  const styles = createStyles(colors);

  // Web shows the live published-restaurant count; a 1-item search is the
  // cheapest way to read `total`.
  const totalQuery = useQuery({
    queryKey: ['restaurantTotal'],
    queryFn: () => searchApi.search({ page: 1, pageSize: 1 }),
    staleTime: 10 * 60 * 1000,
  });

  const settings = settingsQuery.data ?? DEFAULT_SITE_SETTINGS;
  const content: AboutContent = locale === 'en' ? settings.about.en : settings.about.vi;
  const rules = settings.gamification;

  function Fact({ value, label }: { value: string | number; label: string }) {
    return (
      <View style={styles.fact}>
        <Text style={styles.factValue}>{value}</Text>
        <Text style={styles.factLabel}>{label}</Text>
      </View>
    );
  }

  function Item({ title, body }: { title: string; body: string }) {
    return (
      <View style={styles.item}>
        <Text style={styles.itemTitle}>{title}</Text>
        <Text style={styles.itemBody}>{body}</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.navRow}>
        {SECTIONS.map((s) => (
          <Pressable
            key={s}
            style={[styles.navChip, section === s ? styles.navChipActive : null]}
            onPress={() => setSection(s)}
            accessibilityRole="tab"
            accessibilityState={{ selected: section === s }}
          >
            <Text style={[styles.navChipText, section === s ? styles.navChipTextActive : null]}>{content.nav[s]}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {section === 'cach-cham-diem' ? (
        <View>
          <Text style={styles.title}>{content.score.title}</Text>
          <Text style={styles.body}>{content.score.body}</Text>
          <View style={styles.factGrid}>
            <Fact value={totalQuery.data?.total ?? '—'} label={content.score.factRestaurants} />
            <Fact value={settings.scoring.minVotesThreshold} label={content.score.factThreshold} />
            <Fact value={REVIEW_CRITERIA_ORDER.length} label={content.score.factCriteria} />
          </View>
          <View style={styles.callout}>
            <Text style={styles.calloutTitle}>{content.score.calloutTitle}</Text>
            <Text style={styles.body}>{content.score.calloutBody}</Text>
          </View>
        </View>
      ) : null}

      {section === 'tieu-chi' ? (
        <View>
          <Text style={styles.title}>{content.axes.title}</Text>
          <Text style={styles.body}>{content.axes.body}</Text>
          {REVIEW_CRITERIA_ORDER.map((code) => (
            <Item key={code} title={content.axes.items[code].label} body={content.axes.items[code].note} />
          ))}
        </View>
      ) : null}

      {section === 'kiem-duyet' ? (
        <View>
          <Text style={styles.title}>{content.moderation.title}</Text>
          <Text style={styles.body}>{content.moderation.body}</Text>
          {(['1', '2', '3'] as const).map((step) => (
            <Item
              key={step}
              title={`${step}. ${content.moderation.steps[step].title}`}
              body={content.moderation.steps[step].body}
            />
          ))}
        </View>
      ) : null}

      {section === 'du-lieu' ? (
        <View>
          <Text style={styles.title}>{content.data.title}</Text>
          <Text style={styles.body}>{content.data.body}</Text>
          <Text style={styles.subTitle}>{content.data.sourcesTitle}</Text>
          <Item title={content.data.source1Name} body={content.data.source1Body} />
          <Item title={content.data.source2Name} body={content.data.source2Body} />
          <Text style={styles.disclaimer}>{content.data.disclaimer}</Text>
        </View>
      ) : null}

      {section === 'cap-do-thanh-vien' ? (
        <View>
          <Text style={styles.title}>{content.levels.title}</Text>
          <Text style={styles.body}>{content.levels.body}</Text>
          <View style={styles.factGrid}>
            <Fact value={`+${rules.pointsPerReview}`} label={content.levels.factReview} />
            <Fact value={`+${rules.pointsPerContribution}`} label={content.levels.factContribution} />
            <Fact value={`+${rules.pointsPerHelpfulVote}`} label={content.levels.factHelpful} />
          </View>
          <Text style={styles.subTitle}>{content.levels.thresholdsTitle}</Text>
          {rules.levelThresholds.map((threshold, index) => (
            <Item
              key={index}
              title={fill(content.levels.levelLabel, { level: index + 1 })}
              body={fill(content.levels.levelThreshold, { points: threshold })}
            />
          ))}
          <Text style={styles.subTitle}>{content.levels.badgesTitle}</Text>
          {BADGE_CODES.map((code) => (
            <Item key={code} title={content.levels.badges[code].title} body={content.levels.badges[code].body} />
          ))}
          <Text style={styles.disclaimer}>{content.levels.disclaimer}</Text>
        </View>
      ) : null}

      {settingsQuery.isError ? <Text style={styles.offlineNote}>{t('about.offlineNote')}</Text> : null}
    </ScrollView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 16, paddingBottom: 40 },
    navRow: { gap: 8, paddingBottom: 16 },
    navChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.surfaceAlt },
    navChipActive: { backgroundColor: colors.primary },
    navChipText: { fontSize: 13, color: colors.textSecondary, fontFamily: FONT_FAMILY.bodySemiBold },
    navChipTextActive: { color: colors.onPrimary },
    title: { fontSize: 20, fontFamily: FONT_FAMILY.heading, color: colors.textPrimary, marginBottom: 8 },
    subTitle: { fontSize: 15, fontFamily: FONT_FAMILY.bodyBold, color: colors.textPrimary, marginTop: 20, marginBottom: 4 },
    body: { fontSize: 14, color: colors.textSecondary, lineHeight: 21, fontFamily: FONT_FAMILY.body },
    factGrid: { flexDirection: 'row', gap: 8, marginTop: 16 },
    fact: { flex: 1, backgroundColor: colors.surfaceAlt, borderRadius: 14, padding: 12 },
    factValue: { fontSize: 20, fontFamily: FONT_FAMILY.bodyBold, color: colors.primary },
    factLabel: { fontSize: 11, color: colors.textSecondary, marginTop: 4, lineHeight: 15, fontFamily: FONT_FAMILY.meta },
    callout: { marginTop: 16, borderLeftWidth: 3, borderLeftColor: colors.primary, paddingLeft: 12, paddingVertical: 4 },
    calloutTitle: { fontSize: 14, fontFamily: FONT_FAMILY.bodyBold, color: colors.textPrimary, marginBottom: 4 },
    item: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.divider },
    itemTitle: { fontSize: 14, fontFamily: FONT_FAMILY.bodyBold, color: colors.textPrimary },
    itemBody: { fontSize: 13, color: colors.textSecondary, marginTop: 4, lineHeight: 19, fontFamily: FONT_FAMILY.body },
    disclaimer: { fontSize: 12, color: colors.textTertiary, marginTop: 16, fontStyle: 'italic', fontFamily: FONT_FAMILY.meta },
    offlineNote: { fontSize: 12, color: colors.textTertiary, marginTop: 24, textAlign: 'center', fontFamily: FONT_FAMILY.meta },
  });
