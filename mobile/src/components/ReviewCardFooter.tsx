import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { ReviewDto } from '@foodmap/shared-types';
import { useCreateReply, useReviewReplies, useToggleHelpful } from '../hooks/useReviewSocial';
import { formatRelativeDate } from '../lib/format';
import { useTheme, type ThemeColors } from '../theme/ThemeContext';
import { FONT_FAMILY } from '../theme/fonts';

const REPLY_MAX_LENGTH = 500;

interface Props {
  review: ReviewDto;
}

/**
 * "Hữu ích" vote + reply thread under a full-size ReviewCard — mobile port
 * of web's ReviewCardFooter. Helpful is optimistic and reverted on failure;
 * the server's returned count/state then wins. Replies load lazily the
 * first time the thread is opened.
 */
export function ReviewCardFooter({ review }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);

  const [helpfulCount, setHelpfulCount] = useState(review.helpfulCount);
  const [hasMarkedHelpful, setHasMarkedHelpful] = useState(review.viewerHasMarkedHelpful);
  const [replyCount, setReplyCount] = useState(review.replyCount);
  const [repliesOpen, setRepliesOpen] = useState(false);
  const [replyDraft, setReplyDraft] = useState('');

  // Refetched data (another viewer after re-login, a newer count) replaces the
  // state this card was first mounted with.
  useEffect(() => {
    setHelpfulCount(review.helpfulCount);
    setHasMarkedHelpful(review.viewerHasMarkedHelpful);
  }, [review.helpfulCount, review.viewerHasMarkedHelpful]);

  const toggleHelpful = useToggleHelpful();
  const repliesQuery = useReviewReplies(review.id, repliesOpen);
  const createReply = useCreateReply(review.id);

  function handleToggleHelpful() {
    const wasMarked = hasMarkedHelpful;
    setHasMarkedHelpful(!wasMarked);
    setHelpfulCount((c) => (wasMarked ? c - 1 : c + 1));
    toggleHelpful.mutate(review.id, {
      onSuccess: (result) => {
        setHasMarkedHelpful(result.viewerHasMarkedHelpful);
        setHelpfulCount(result.helpfulCount);
      },
      onError: () => {
        setHasMarkedHelpful(wasMarked);
        setHelpfulCount((c) => (wasMarked ? c + 1 : c - 1));
        Alert.alert(t('reviewSocial.actionError'));
      },
    });
  }

  function handleSubmitReply() {
    const body = replyDraft.trim();
    if (!body || createReply.isPending) return;
    createReply.mutate(body, {
      onSuccess: () => {
        setReplyCount((c) => c + 1);
        setReplyDraft('');
      },
      onError: () => Alert.alert(t('reviewSocial.actionError')),
    });
  }

  return (
    <View>
      <View style={styles.footerRow}>
        <Pressable
          style={[styles.footerButton, hasMarkedHelpful ? styles.footerButtonActive : null]}
          onPress={handleToggleHelpful}
          disabled={toggleHelpful.isPending}
          accessibilityRole="button"
          accessibilityState={{ selected: hasMarkedHelpful }}
        >
          <Ionicons
            name={hasMarkedHelpful ? 'thumbs-up' : 'thumbs-up-outline'}
            size={14}
            color={hasMarkedHelpful ? colors.primary : colors.textSecondary}
          />
          <Text style={[styles.footerButtonText, hasMarkedHelpful ? styles.footerButtonTextActive : null]}>
            {t('reviewSocial.helpful')}
            {helpfulCount > 0 ? ` (${helpfulCount})` : ''}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.footerButton, repliesOpen ? styles.footerButtonActive : null]}
          onPress={() => setRepliesOpen((open) => !open)}
          accessibilityRole="button"
          accessibilityState={{ expanded: repliesOpen }}
        >
          <Ionicons name="chatbubble-outline" size={14} color={repliesOpen ? colors.primary : colors.textSecondary} />
          <Text style={[styles.footerButtonText, repliesOpen ? styles.footerButtonTextActive : null]}>
            {t('reviewSocial.replyCount', { count: replyCount })}
          </Text>
        </Pressable>
      </View>

      {repliesOpen ? (
        <View style={styles.thread}>
          {repliesQuery.isLoading ? <ActivityIndicator size="small" color={colors.primary} /> : null}
          {repliesQuery.isError ? <Text style={styles.errorText}>{t('reviewSocial.repliesError')}</Text> : null}
          {(repliesQuery.data?.items ?? []).map((reply) => (
            <View key={reply.id} style={styles.reply}>
              <View style={styles.replyAvatar}>
                <Text style={styles.replyAvatarText}>{reply.author.displayName.trim().charAt(0).toUpperCase() || '?'}</Text>
              </View>
              <View style={styles.replyBody}>
                <View style={styles.replyHead}>
                  <Text style={styles.replyAuthor} numberOfLines={1}>
                    {reply.author.displayName}
                  </Text>
                  {reply.isOwnerReply ? (
                    <View style={styles.ownerBadge}>
                      <Text style={styles.ownerBadgeText}>{t('reviewSocial.ownerBadge')}</Text>
                    </View>
                  ) : null}
                  <Text style={styles.replyWhen}>{formatRelativeDate(reply.createdAt)}</Text>
                </View>
                <Text style={styles.replyText}>{reply.body}</Text>
              </View>
            </View>
          ))}
          <View style={styles.replyForm}>
            <TextInput
              style={styles.replyInput}
              value={replyDraft}
              onChangeText={setReplyDraft}
              placeholder={t('reviewSocial.replyPlaceholder')}
              placeholderTextColor={colors.textTertiary}
              maxLength={REPLY_MAX_LENGTH}
              returnKeyType="send"
              onSubmitEditing={handleSubmitReply}
            />
            <Pressable
              style={[styles.replySend, !replyDraft.trim() || createReply.isPending ? styles.replySendDisabled : null]}
              onPress={handleSubmitReply}
              disabled={!replyDraft.trim() || createReply.isPending}
              accessibilityRole="button"
            >
              <Text style={styles.replySendText}>{t('reviewSocial.replySubmit')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    footerRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
    footerButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: colors.surfaceAlt,
    },
    footerButtonActive: { backgroundColor: colors.primarySurface },
    footerButtonText: { fontSize: 12, color: colors.textSecondary, fontFamily: FONT_FAMILY.bodySemiBold },
    footerButtonTextActive: { color: colors.primary },
    thread: { marginTop: 10, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: colors.divider, gap: 10 },
    errorText: { fontSize: 12, color: colors.error, fontFamily: FONT_FAMILY.meta },
    reply: { flexDirection: 'row', gap: 8 },
    replyAvatar: {
      width: 26,
      height: 26,
      borderRadius: 13,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    replyAvatarText: { fontSize: 12, color: colors.textSecondary, fontFamily: FONT_FAMILY.bodyBold },
    replyBody: { flex: 1 },
    replyHead: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
    replyAuthor: { fontSize: 12, color: colors.textPrimary, fontFamily: FONT_FAMILY.bodyBold, flexShrink: 1 },
    ownerBadge: { backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
    ownerBadgeText: { fontSize: 10, color: colors.onPrimary, fontFamily: FONT_FAMILY.bodyBold },
    replyWhen: { fontSize: 11, color: colors.textTertiary, fontFamily: FONT_FAMILY.meta },
    replyText: { fontSize: 13, color: colors.textPrimary, marginTop: 2, lineHeight: 18, fontFamily: FONT_FAMILY.body },
    replyForm: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    replyInput: {
      flex: 1,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 8,
      fontSize: 13,
      color: colors.textPrimary,
      fontFamily: FONT_FAMILY.body,
    },
    replySend: { backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
    replySendDisabled: { opacity: 0.4 },
    replySendText: { color: colors.onPrimary, fontSize: 13, fontFamily: FONT_FAMILY.buttonSemiBold },
  });
