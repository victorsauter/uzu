import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useCareRequest } from '@/api/care';
import { ApiError } from '@/api/errors';
import { useRefusedAtOpening } from '@/api/refusals';
import { useCreateCareReview, useReviewDuplicateSeen, useReviewedPerson } from '@/api/reviews';
import type { CareRequest, CareReview } from '@/api/types';
import { useSession } from '@/auth';
import {
  Banner,
  FieldFrame,
  FormScreen,
  RatingInput,
  SectionHeader,
  TextField,
  useToast,
} from '@/components';
import { formatDate } from '@/lib/dates';
import { serverFieldErrors } from '@/lib/forms';
import { firstName } from '@/lib/names';
import { useGuardedRouter } from '@/lib/navigation';
import {
  finalReviewRefusals,
  reviewFields,
  reviewLimits,
  reviewPromptState,
  validateReview,
  type ReviewFormValues,
} from '@/lib/reviews';
import { useFormSubmit } from '@/lib/useFormSubmit';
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
  const refused = useRefusedAtOpening(request);

  if (request.isPending) {
    return (
      <FormScreen title={t.review.promptTitle} onCancel={() => router.back()} status="loading" />
    );
  }
  // Only when the request was never read, or is gone when the form opens: read again under the form (a
  // refused review does it), it may fail, and what was typed, or the reason of the refusal, stays.
  if (request.isLoadingError || refused) {
    return (
      <FormScreen
        title={t.review.promptTitle}
        onCancel={() => router.back()}
        status="error"
        error={{
          error: request.error,
          notFoundTitle: t.care.requestNotFoundTitle,
          onRetry: () => request.refetch(),
        }}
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
  const [values, setValues] = useState<ReviewFormValues>({ rating: null, text: '' });
  const [refusal, setRefusal] = useState<string | null>(null);
  const [sent, setSent] = useState<CareReview | null>(null);
  const { errors, formError, submitting, bridge, clearError, handleSubmit } = useFormSubmit({
    validate: validateReview,
    fieldErrors: (error) => serverFieldErrors(error, reviewFields),
    submit: async (current) => {
      try {
        setSent(await create.mutateAsync({ rating: current.rating!, text: current.text }));
        toast.show({ message: t.toast.reviewSent });
      } catch (error) {
        // A refusal that settles the matter replaces the form.
        if (error instanceof ApiError && error.code && finalReviewRefusals.includes(error.code)) {
          setRefusal(error.message);
          return;
        }
        throw error;
      }
    },
  });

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

  return (
    <FormScreen
      title={t.review.promptTitle}
      onCancel={done}
      actionBar={{
        primary: {
          label: t.review.submit,
          loading: submitting,
          onPress: () => handleSubmit(values),
        },
        error: formError,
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
              clearError('rating');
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
            clearError('text');
          }}
          error={errors.text}
          maxLength={reviewLimits.textMax}
          multiline
        />
      </View>
    </FormScreen>
  );
}
