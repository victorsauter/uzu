import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useCreateChangeRequest, useOrganization, waitingChangeRequest } from '@/api/organizations';
import { useRefusedAtOpening } from '@/api/refusals';
import type { OrganizationDetail } from '@/api/types';
import {
  Banner,
  ChoiceGroup,
  FieldFrame,
  FormScreen,
  organizationKindOptions,
  SectionHeader,
  TextField,
} from '@/components';
import {
  changeRequestFields,
  limits,
  organizationNameHint,
  serverFieldErrors,
  toChangeRequest,
  validateChangeRequest,
  type ChangeRequestFormValues,
} from '@/lib/forms';
import { useFocusedRouter } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { useFormSubmit } from '@/lib/useFormSubmit';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * The owner asks for another name, another type or both (V2 §4.14, mock-ups O2). Opened over
 * « Modifier l'organisation », which keeps what was typed in it: sending the request saves nothing of it.
 */
export default function OrganizationChangeRequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useGuardedRouter();
  const organization = useOrganization(id);
  const refused = useRefusedAtOpening(organization);
  const header = { title: t.organization.change.ask, onCancel: () => router.back() };

  if (organization.isPending) return <FormScreen {...header} status="loading" />;
  // Only when there is nothing to ask about (ADR 0079): once open, the form keeps what was typed.
  if (organization.isLoadingError || refused) {
    return (
      <FormScreen
        {...header}
        status="error"
        error={{
          error: organization.error,
          notFoundTitle: t.organization.notFoundTitle,
          onRetry: () => organization.refetch(),
        }}
      />
    );
  }
  return <ChangeRequestForm organization={organization.data} {...header} />;
}

function ChangeRequestForm({
  organization,
  title,
  onCancel,
}: {
  organization: OrganizationDetail;
  title: string;
  onCancel: () => void;
}) {
  const { spacing } = useTheme();
  // For what follows the sending: the person may have left the form in the meantime.
  const leave = useFocusedRouter();
  const create = useCreateChangeRequest(organization.id);
  const [values, setValues] = useState<ChangeRequestFormValues>({
    name: organization.name,
    kind: organization.kind,
  });
  const body = toChangeRequest(values, organization);
  // Not the one just sent, which the page already shows while this screen leaves.
  const waiting = !create.isSuccess && waitingChangeRequest(organization) !== null;
  const reason = waiting
    ? t.errors['organization_change.already_pending']
    : body === null
      ? t.errors['organization_change.unchanged']
      : undefined;

  const { errors, formError, submitting, bridge, clearError, handleSubmit } = useFormSubmit({
    validate: validateChangeRequest,
    fieldErrors: (error) => serverFieldErrors(error, changeRequestFields),
    submit: async () => {
      if (!body) return;
      await create.mutateAsync(body);
      leave.back();
    },
  });

  const set = <K extends keyof ChangeRequestFormValues>(
    key: K,
    value: ChangeRequestFormValues[K],
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
    clearError(key);
  };
  const today = (value: string) => format(t.organization.change.today, { value });

  return (
    <FormScreen
      title={title}
      onCancel={onCancel}
      actionBar={{
        primary: {
          label: t.organization.change.send,
          loading: submitting,
          disabled: reason !== undefined,
          onPress: () => handleSubmit(values),
        },
        reason,
        error: formError,
      }}
    >
      {bridge}
      <Banner tone="info" message={t.organization.change.explanation} />

      <SectionHeader title={t.organization.change.section} />
      <View style={{ gap: spacing.lg }}>
        <TextField
          name="name"
          label={t.organization.change.newName}
          value={values.name}
          onChangeText={(name) => set('name', name)}
          error={errors.name}
          hint={`${today(organization.name)}\n${organizationNameHint}`}
          maxLength={limits.organizationName}
        />
        <FieldFrame
          name="kind"
          label={t.organization.change.newKind}
          error={errors.kind}
          hint={today(enumLabel('OrganizationKind', organization.kind))}
        >
          <ChoiceGroup
            accessibilityLabel={t.organization.change.newKind}
            options={organizationKindOptions}
            value={values.kind}
            onChange={(kind) => set('kind', kind)}
          />
        </FieldFrame>
      </View>
    </FormScreen>
  );
}
