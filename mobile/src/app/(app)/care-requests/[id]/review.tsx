import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useCareRequest } from '@/api/care';
import { ApiError, errorMessage } from '@/api/errors';
import { useCreateCareReview, useReviewDuplicateSeen, useReviewedPerson } from '@/api/reviews';
import type { CareRequest, CareReview } from '@/api/types';
import { useSession } from '@/auth';
import {
  Banner,
  Button,
  EmptyState,
  ErrorState,
  FieldAnchor,
  LoadingState,
  RatingInput,
  Screen,
  Text,
  TextField,
  firstName,
  useScrollToFirstError,
} from '@/components';
import { formatDate } from '@/lib/dates';
import { serverFieldErrors, type FieldErrors } from '@/lib/forms';
import { useGuardedRouter } from '@/lib/navigation';
import {
  finalReviewRefusals,
  reviewFields,
  reviewLimits,
  reviewPromptState,
  validateReview,
  type ReviewFormValues,
} from '@/lib/reviews';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * « Laisser un avis » after a care: five paws, a text, « Publier mon avis ». The review stays
 * private until both parties wrote theirs or the 14 days are over, and nobody sees the other's
 * before (spec V2 §4.12): the screen says so, and never tries to show or guess it. The form is only
 * offered within the window and without a review of mine; a refusal that settles the matter
 * (already written, window closed…) replaces it with the reason.
 */
export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const request = useCareRequest(id);

  if (request.isPending) {
    return (
      <Screen scroll={false}>
        <LoadingState />
      </Screen>
    );
  }
  if (request.isError) {
    return (
      <Screen scroll={false}>
        <ErrorState error={request.error} onRetry={() => request.refetch()} />
      </Screen>
    );
  }
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: t.review.promptTitle }} />
      <ReviewForm request={request.data} />
    </Screen>
  );
}

function ReviewForm({ request }: { request: CareRequest }) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const { user } = useSession();
  const create = useCreateCareReview(request.id);
  const duplicateSeen = useReviewDuplicateSeen(request.id);
  const other = useReviewedPerson(request, user?.id);
  const scrollToFirstError = useScrollToFirstError();
  const [values, setValues] = useState<ReviewFormValues>({ rating: null, text: '' });
  const [errors, setErrors] = useState<FieldErrors<keyof ReviewFormValues>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [sent, setSent] = useState<CareReview | null>(null);

  const done = () => router.back();
  const name = other ? firstName(other.displayName) : null;

  if (sent) {
    return (
      <EmptyState
        icon="check"
        title={t.review.doneTitle}
        message={
          sent.publishedAt
            ? t.review.published
            : format(t.review.pending, {
                name: firstName(sent.subject.displayName),
                date: request.reviewDeadline ? formatDate(request.reviewDeadline) : '',
              })
        }
        action={{ label: t.review.done, onPress: done }}
      />
    );
  }

  if (refusal) {
    return (
      <EmptyState
        icon="info"
        title={t.review.unavailableTitle}
        message={refusal}
        action={{ label: t.review.done, onPress: done }}
      />
    );
  }

  const state = reviewPromptState(request, { duplicateSeen });
  if (state !== 'invite' || request.reviewDeadline === null) {
    const message =
      request.reviewDeadline === null
        ? t.review.unavailableNotOpen
        : state === 'pending' || state === 'published'
          ? t.review.unavailableDone
          : duplicateSeen
            ? t.errors['review.duplicate']
            : t.review.unavailableClosed;
    return (
      <EmptyState
        icon="info"
        title={t.review.unavailableTitle}
        message={message}
        action={{ label: t.review.done, onPress: done }}
      />
    );
  }

  async function submit() {
    const found = validateReview(values);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      void scrollToFirstError(found);
      return;
    }
    try {
      setSent(await create.mutateAsync({ rating: values.rating!, text: values.text }));
    } catch (error) {
      if (error instanceof ApiError && error.code && finalReviewRefusals.includes(error.code)) {
        setRefusal(error.message);
        return;
      }
      const fieldErrors = serverFieldErrors(error, reviewFields);
      setErrors(fieldErrors);
      setFormError(errorMessage(error));
      void scrollToFirstError(fieldErrors);
    }
  }

  return (
    <>
      <Text variant="heading">
        {name ? format(t.review.formTitle, { name }) : t.review.formTitleNoName}
      </Text>
      <Banner
        tone="info"
        message={format(t.review.explanation, { date: formatDate(request.reviewDeadline) })}
      />
      <FieldAnchor name="rating" style={{ gap: spacing.sm }}>
        <Text variant="label">{t.review.ratingLabel}</Text>
        <RatingInput
          value={values.rating}
          onChange={(rating) => {
            setValues((current) => ({ ...current, rating }));
            setErrors((current) => ({ ...current, rating: undefined }));
          }}
        />
        {errors.rating ? (
          <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
            {errors.rating}
          </Text>
        ) : (
          <Text variant="caption" color="textMuted">
            {t.review.ratingHint}
          </Text>
        )}
      </FieldAnchor>
      <TextField
        name="text"
        label={t.review.textLabel}
        hint={`${t.review.textHint} ${format(t.review.textLength, {
          min: reviewLimits.textMin,
          max: reviewLimits.textMax,
        })}`}
        value={values.text}
        onChangeText={(text) => {
          setValues((current) => ({ ...current, text }));
          setErrors((current) => ({ ...current, text: undefined }));
        }}
        error={errors.text}
        maxLength={reviewLimits.textMax}
        multiline
      />
      {formError ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {formError}
        </Text>
      ) : null}
      <View>
        <Button label={t.review.submit} loading={create.isPending} onPress={submit} />
      </View>
    </>
  );
}
