import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useGuardedRouter } from '@/lib/navigation';
import { useCreateReport } from '@/api/reports';
import {
  Banner,
  ChoiceGroup,
  FieldFrame,
  FormScreen,
  SectionHeader,
  TextField,
} from '@/components';
import {
  limits,
  reportFields,
  serverFieldErrors,
  validateReport,
  type ReportFormValues,
} from '@/lib/forms';
import {
  isContentReportKind,
  isReportKind,
  reportTarget,
  reportTypesFor,
  type ReportKind,
} from '@/lib/report';
import { useFormSubmit } from '@/lib/useFormSubmit';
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
  const [sent, setSent] = useState(false);
  const { errors, formError, submitting, bridge, clearError, handleSubmit } = useFormSubmit({
    validate: validateReport,
    fieldErrors: (error) => serverFieldErrors(error, reportFields),
    submit: async (current) => {
      await create.mutateAsync({
        type: current.type!,
        facts: current.facts.trim(),
        ...reportTarget(kind, id),
      });
      setSent(true);
    },
  });

  // A message gets the content categories, the others the incident categories.
  const typeOptions = reportTypesFor(kind).map((value) => ({
    value,
    label: enumLabel('ReportType', value),
  }));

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
        primary: {
          label: t.report.submit,
          loading: submitting,
          onPress: () => handleSubmit(values),
        },
        error: formError,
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
              clearError('type');
            }}
          />
        </FieldFrame>
        <TextField
          name="facts"
          label={t.report.facts}
          value={values.facts}
          onChangeText={(facts) => {
            setValues((current) => ({ ...current, facts }));
            clearError('facts');
          }}
          error={errors.facts}
          hint={isContentReportKind(kind) ? t.report.factsHintContent : t.report.factsHint}
          maxLength={limits.reportFacts}
          multiline
        />
      </View>
    </FormScreen>
  );
}
