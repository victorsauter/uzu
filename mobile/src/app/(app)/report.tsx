import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useGuardedRouter } from '@/lib/navigation';
import { errorMessage } from '@/api/errors';
import { useCreateReport } from '@/api/reports';
import {
  Banner,
  Button,
  ChoiceGroup,
  EmptyState,
  FieldAnchor,
  Screen,
  Text,
  TextField,
  useScrollToFirstError,
} from '@/components';
import {
  limits,
  reportFields,
  serverFieldErrors,
  validateReport,
  type FieldErrors,
  type ReportFormValues,
} from '@/lib/forms';
import {
  isContentReportKind,
  isReportKind,
  reportTarget,
  reportTypesFor,
  type ReportKind,
} from '@/lib/report';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

const subjectText: Record<ReportKind, string> = {
  message: t.report.subjectMessage,
  souvenir: t.report.subjectSouvenir,
  photo: t.report.subjectPhoto,
  comment: t.report.subjectComment,
  review: t.report.subjectReview,
  careRequest: t.report.subjectCareRequest,
  friendRequest: t.report.subjectFriendRequest,
  user: t.report.subjectUser,
  dog: t.report.subjectDog,
  walk: t.report.subjectWalk,
};

/** One report screen for a message, a souvenir, a photo, a comment, a review, a care request, a friend request, a person, a dog or a walk, opened with the target already filled in. */
export default function ReportScreen() {
  const { kind, id, name } = useLocalSearchParams<{ kind: string; id: string; name: string }>();

  if (!isReportKind(kind) || !id) {
    return (
      <Screen scroll={false}>
        <EmptyState icon="info" title={t.errors.notFound} />
      </Screen>
    );
  }
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: t.report.title }} />
      <ReportForm kind={kind} id={id} name={name ?? ''} />
    </Screen>
  );
}

function ReportForm({ kind, id, name }: { kind: ReportKind; id: string; name: string }) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const create = useCreateReport();
  const [values, setValues] = useState<ReportFormValues>({ type: null, facts: '' });
  const [errors, setErrors] = useState<FieldErrors<keyof ReportFormValues>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const scrollToFirstError = useScrollToFirstError();

  // A message gets the content categories, the others the incident categories.
  const typeOptions = reportTypesFor(kind).map((value) => ({
    value,
    label: enumLabel('ReportType', value),
  }));

  async function submit() {
    const found = validateReport(values);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      void scrollToFirstError(found);
      return;
    }
    try {
      await create.mutateAsync({
        type: values.type!,
        facts: values.facts.trim(),
        ...reportTarget(kind, id),
      });
      setSent(true);
    } catch (error) {
      const fieldErrors = serverFieldErrors(error, reportFields);
      setErrors(fieldErrors);
      setFormError(errorMessage(error));
      void scrollToFirstError(fieldErrors);
    }
  }

  if (sent) {
    return (
      <EmptyState
        icon="info"
        title={t.report.sentTitle}
        message={t.report.sentMessage}
        action={{ label: t.report.done, onPress: () => router.back() }}
      />
    );
  }

  return (
    <>
      <Text variant="heading">{format(subjectText[kind], { name })}</Text>
      <Banner tone="info" message={t.report.explanation} />
      <FieldAnchor name="type" style={{ gap: spacing.sm }}>
        <Text variant="label">{t.report.type}</Text>
        <ChoiceGroup
          accessibilityLabel={t.report.type}
          options={typeOptions}
          value={values.type}
          onChange={(type) => {
            setValues((current) => ({ ...current, type }));
            setErrors((current) => ({ ...current, type: undefined }));
          }}
        />
        {errors.type ? (
          <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
            {errors.type}
          </Text>
        ) : null}
      </FieldAnchor>
      <TextField
        name="facts"
        label={t.report.facts}
        value={values.facts}
        onChangeText={(facts) => {
          setValues((current) => ({ ...current, facts }));
          setErrors((current) => ({ ...current, facts: undefined }));
        }}
        error={errors.facts}
        hint={isContentReportKind(kind) ? t.report.factsHintContent : t.report.factsHint}
        maxLength={limits.reportFacts}
        multiline
      />
      {formError ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {formError}
        </Text>
      ) : null}
      <View>
        <Button label={t.report.submit} loading={create.isPending} onPress={submit} />
      </View>
    </>
  );
}
