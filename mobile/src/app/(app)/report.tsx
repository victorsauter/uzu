import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useGuardedRouter } from '@/lib/navigation';
import { errorMessage } from '@/api/errors';
import { useCreateReport } from '@/api/reports';
import {
  Banner,
  ChoiceGroup,
  FieldFrame,
  FormScreen,
  SectionHeader,
  Text,
  TextField,
  useScrollToErrorsBridge,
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

/**
 * One report screen for a message, a souvenir, a photo, a comment, a review, a care request, a friend request, a person, a dog or a walk, opened with the target already filled in.
 * A form on the form template: « Envoyer le signalement » is docked, the type and the facts are
 * checked when it is pressed.
 */
export default function ReportScreen() {
  const { kind, id, name } = useLocalSearchParams<{ kind: string; id: string; name: string }>();
  const router = useGuardedRouter();

  if (!isReportKind(kind) || !id) {
    return (
      <FormScreen
        title={t.report.title}
        onCancel={() => router.back()}
        status="empty"
        empty={{ title: t.errors.notFound }}
      />
    );
  }
  return <ReportForm kind={kind} id={id} name={name ?? ''} />;
}

function ReportForm({ kind, id, name }: { kind: ReportKind; id: string; name: string }) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const create = useCreateReport();
  const [values, setValues] = useState<ReportFormValues>({ type: null, facts: '' });
  const [errors, setErrors] = useState<FieldErrors<keyof ReportFormValues>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const { scrollToFirstError, bridge } = useScrollToErrorsBridge();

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
      <FormScreen
        title={t.report.title}
        onCancel={() => router.back()}
        status="empty"
        empty={{
          title: t.report.sentTitle,
          message: t.report.sentMessage,
          action: { label: t.report.done, onPress: () => router.back() },
        }}
      />
    );
  }

  return (
    <FormScreen
      title={t.report.title}
      onCancel={() => router.back()}
      actionBar={{
        primary: { label: t.report.submit, loading: create.isPending, onPress: submit },
      }}
    >
      {bridge}
      <SectionHeader first title={format(subjectText[kind], { name })} />
      <View style={{ gap: spacing.md }}>
        <Banner tone="info" message={t.report.explanation} />
        <FieldFrame name="type" label={t.report.type} error={errors.type}>
          <ChoiceGroup
            accessibilityLabel={t.report.type}
            options={typeOptions}
            value={values.type}
            onChange={(type) => {
              setValues((current) => ({ ...current, type }));
              setErrors((current) => ({ ...current, type: undefined }));
            }}
          />
        </FieldFrame>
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
