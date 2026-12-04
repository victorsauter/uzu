import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useCareRequest } from '@/api/care';
import { ApiError, errorMessage } from '@/api/errors';
import { useCreateCareReview, useReviewDuplicateSeen, useReviewedPerson } from '@/api/reviews';
import type { CareRequest, CareReview } from '@/api/types';
import { useSession } from '@/auth';
import {
  Banner,
  FieldFrame,
  FormScreen,
  RatingInput,
  SectionHeader,
  Text,
  TextField,
  firstName,
  useScrollToErrorsBridge,
  useToast,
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
 * before (spec V2 §4.12): the screen says so, and never tries to show or guess it. It is a form on
 * the form template: « Publier mon avis » is docked, and the rating and the text are checked when
 * it is pressed. The form is only
 * offered within the window and without a review of mine; a refusal that settles the matter
 * (already written, window closed…) replaces it with the reason.
 */
export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useGuardedRouter();
  const request = useCareRequest(id);

  if (request.isPending) {
    return (
      <FormScreen title={t.review.promptTitle} onCancel={() => router.back()} status="loading" />
    );
  }
  if (request.isError) {
    return (
      <FormScreen
        title={t.review.promptTitle}
        onCancel={() => router.back()}
        status="error"
        error={{ error: request.error, onRetry: () => request.refetch() }}
      />
    );
  }
  return <ReviewForm request={request.data} />;
}

function ReviewForm({ request }: { request: CareRequest }) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const { user } = useSession();
  const create = useCreateCareReview(request.id);
  const toast = useToast();
  const duplicateSeen = useReviewDuplicateSeen(request.id);
  const other = useReviewedPerson(request, user?.id);
  const { scrollToFirstError, bridge } = useScrollToErrorsBridge();
  const [values, setValues] = useState<ReviewFormValues>({ rating: null, text: '' });
  const [errors, setErrors] = useState<FieldErrors<keyof ReviewFormValues>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [sent, setSent] = useState<CareReview | null>(null);

  const done = () => router.back();
  const name = other ? firstName(other.displayName) : null;

  const closed = (props: { title: string; message: string }) => (
    <FormScreen
      title={t.review.promptTitle}
      onCancel={done}
      status="empty"
      empty={{ ...props, action: { label: t.review.done, onPress: done } }}
    />
  );

  if (sent) {
    return closed({
      title: t.review.doneTitle,
      message: sent.publishedAt
        ? t.review.published
        : format(t.review.pending, {
            name: firstName(sent.subject.displayName),
            date: request.reviewDeadline ? formatDate(request.reviewDeadline) : '',
          }),
    });
  }

  if (refusal) return closed({ title: t.review.unavailableTitle, message: refusal });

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
    return closed({ title: t.review.unavailableTitle, message });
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
      toast.show({ message: t.toast.reviewSent });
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
    <FormScreen
      title={t.review.promptTitle}
      onCancel={done}
      actionBar={{
        primary: { label: t.review.submit, loading: create.isPending, onPress: submit },
      }}
    >
      {bridge}
      <SectionHeader
        first
        title={name ? format(t.review.formTitle, { name }) : t.review.formTitleNoName}
      />
      <View style={{ gap: spacing.md }}>
        <Banner
          tone="info"
          message={format(t.review.explanation, { date: formatDate(request.reviewDeadline) })}
        />
        <FieldFrame
          name="rating"
          label={t.review.ratingLabel}
          error={errors.rating}
          hint={t.review.ratingHint}
        >
          <RatingInput
            value={values.rating}
            onChange={(rating) => {
              setValues((current) => ({ ...current, rating }));
              setErrors((current) => ({ ...current, rating: undefined }));
            }}
          />
        </FieldFrame>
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
      </View>
      {formError ? (
        <View style={{ marginTop: spacing.xl }}>
          <Text color="danger" accessibilityLiveRegion="polite">
            {formError}
          </Text>
        </View>
      ) : null}
    </FormScreen>
  );
}
