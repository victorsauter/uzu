import { useState } from 'react';
import { View } from 'react-native';

import { enumValues, type OrganizationKind } from '@/api/enums';
import type { GeoPoint, Photo } from '@/api/types';
import { DEFAULT_CENTER } from '@/lib/geo';
import { requestUserLocation } from '@/lib/location';
import { organizationStyle } from '@/lib/mapKinds';
import {
  limits,
  organizationNameHint,
  organizationServerErrors,
  validateOrganization,
  type OrganizationFormValues,
  type ValidOrganizationValues,
} from '@/lib/forms';
import { useFormSubmit } from '@/lib/useFormSubmit';
import { enumLabel, t } from '@/strings';
import { useTheme } from '@/theme';

import { Banner } from './Banner';
import { Button } from './Button';
import { ChoiceGroup } from './Chip';
import { FactGrid } from './FactGrid';
import { FieldFrame } from './FieldShell';
import { MeetingPointPicker } from './MeetingPointPicker';
import {
  OrganizationPhotos,
  photosBlocker,
  uploadedDraftIds,
  useOrganizationPhotoDrafts,
} from './OrganizationPhotos';
import { SectionHeader } from './SectionHeader';
import { FormScreen } from './templates';
import { Text } from './Text';
import { TextField } from './TextField';

export interface LockedNameAndKind {
  name: string;
  kind: OrganizationKind;
  /** Whether the organisation is approved today: the sentence under the cells says so. */
  approved: boolean;
  /** A request already waits: the button is disabled and says why. */
  waiting: boolean;
  /** Opens the request over the form, which stays as it is. */
  onAsk: () => void;
}

export interface OrganizationFormProps {
  initial: OrganizationFormValues;
  /** Title of the header (« Créer une organisation »). */
  title: string;
  /** « Annuler » (iOS) or the close icon (Android) at the left of the header. */
  onCancel?: () => void;
  submitLabel: string;
  /** A paragraph shown above the fields (what happens after sending). */
  explanation?: string;
  /**
   * The page being edited, with the photos it has: its photos are added and removed at once, apart
   * from « Enregistrer ». Absent for a page being created, whose photos are attached by `onSubmit`
   * (they are given to it, once uploaded).
   */
  page?: { id: string; photos: readonly Photo[] };
  /**
   * The name and the kind no longer change here (ADR 0078): today's are shown in place of their
   * fields, with « Demander un changement » under them. They are also the ones `onSubmit` is given.
   */
  locked?: LockedNameAndKind;
  /** Values are trimmed. Throw an `ApiError` to show it on the form. */
  onSubmit: (values: ValidOrganizationValues, newPhotoIds: string[]) => Promise<void>;
}

export const organizationKindOptions = enumValues.OrganizationKind.map((value) => ({
  value: value as OrganizationKind,
  label: enumLabel('OrganizationKind', value),
}));

/** The name and the kind of an organisation approved once (mock-ups O1), in place of their fields. */
function LockedNameAndKindBlock({ name, kind, approved, waiting, onAsk }: LockedNameAndKind) {
  const { spacing } = useTheme();
  return (
    // 24 above the next field: the gap of the section (12) and 12 more.
    <View style={{ gap: spacing.md, marginBottom: spacing.md }}>
      <View style={{ gap: spacing.sm }}>
        <FactGrid
          columns={1}
          facts={[
            { label: t.organization.name, value: name },
            { label: t.organization.kind, value: enumLabel('OrganizationKind', kind) },
          ]}
        />
        <Text variant="caption" color="textMuted">
          {approved ? t.organization.change.locked : t.organization.change.lockedNotApproved}
        </Text>
      </View>
      <View style={{ gap: spacing.sm }}>
        {waiting ? (
          <Text variant="caption" color="textMuted" align="center">
            {t.errors['organization_change.already_pending']}
          </Text>
        ) : null}
        <Button
          label={t.organization.change.ask}
          variant="tonal"
          disabled={waiting}
          onPress={onAsk}
        />
      </View>
    </View>
  );
}

/**
 * Create and edit form of a showcase page (charter 5.2), on the form template: a whole screen with
 * its header, sections and the docked submit button. While photos are on their way the button is
 * disabled and says why above it; the other fields are checked when it is pressed.
 */
export function OrganizationForm({
  initial,
  title,
  onCancel,
  submitLabel,
  explanation,
  page,
  locked,
  onSubmit,
}: OrganizationFormProps) {
  const { spacing } = useTheme();
  const [typed, setValues] = useState(initial);
  const values = locked ? { ...typed, name: locked.name, kind: locked.kind } : typed;
  const [locating, setLocating] = useState(false);
  const photos = useOrganizationPhotoDrafts(page?.id, page?.photos.length ?? 0);
  const blocker = photosBlocker(photos.drafts, page !== undefined);
  // The API cannot clear a saved point: the owner may only move it.
  const pointSaved = initial.point !== null;
  const { errors, formError, submitting, bridge, clearError, handleSubmit } = useFormSubmit({
    validate: validateOrganization,
    fieldErrors: organizationServerErrors,
    submit: async (current) => {
      // On a page being created, the submit attaches the drafts once the page exists.
      if (!page) photos.hold();
      try {
        // `validateOrganization` refuses a form without a kind.
        await onSubmit({ ...current, kind: current.kind! }, uploadedDraftIds(photos.drafts));
      } catch (error) {
        photos.release();
        throw error;
      }
    },
  });

  const set = <K extends keyof OrganizationFormValues>(
    key: K,
    value: OrganizationFormValues[K],
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
    clearError(key);
  };

  /** Puts the pin on the phone's position, else on the default centre, for the owner to move. */
  async function placePoint() {
    setLocating(true);
    try {
      const location = await requestUserLocation();
      set('point', location.coords ?? DEFAULT_CENTER);
    } finally {
      setLocating(false);
    }
  }

  const point: GeoPoint | null = values.point;
  const section = { gap: spacing.md } as const;

  return (
    <FormScreen
      title={title}
      onCancel={onCancel}
      actionBar={{
        primary: {
          label: submitLabel,
          loading: submitting,
          disabled: blocker !== null,
          onPress: () => (blocker ? undefined : handleSubmit(values)),
        },
        reason: blocker ?? undefined,
        error: formError,
      }}
    >
      {bridge}
      {explanation ? <Banner tone="info" message={explanation} /> : null}

      <SectionHeader title={t.organization.sectionPage} first={!explanation} />
      <View style={section}>
        {locked ? (
          <LockedNameAndKindBlock {...locked} />
        ) : (
          <>
            <TextField
              name="name"
              label={t.organization.name}
              value={values.name}
              onChangeText={(text) => set('name', text)}
              error={errors.name}
              hint={organizationNameHint}
              maxLength={limits.organizationName}
            />
            <FieldFrame
              name="kind"
              label={t.organization.kind}
              error={errors.kind}
              hint={t.organization.kindHint}
            >
              <ChoiceGroup
                accessibilityLabel={t.organization.kind}
                options={organizationKindOptions}
                value={values.kind}
                onChange={(kind) => set('kind', kind)}
              />
            </FieldFrame>
          </>
        )}
        <TextField
          name="city"
          label={t.organization.city}
          optional
          value={values.city}
          onChangeText={(text) => set('city', text)}
          error={errors.city}
          placeholder={t.organization.cityPlaceholder}
          maxLength={limits.organizationCity}
        />
        <TextField
          name="description"
          label={t.organization.description}
          optional
          value={values.description}
          onChangeText={(text) => set('description', text)}
          error={errors.description}
          placeholder={t.organization.descriptionPlaceholder}
          maxLength={limits.organizationDescription}
          multiline
        />
      </View>

      <SectionHeader title={t.organization.sectionPlace} />
      <View style={section}>
        {point ? (
          <>
            <MeetingPointPicker
              name="point"
              label={t.organization.pointLabel}
              optional
              // Until a kind is chosen, the neutral pin of a professional.
              kind={organizationStyle(values.kind ?? 'OtherProfessional')}
              hint={pointSaved ? t.organization.pointHintSaved : t.organization.pointHint}
              mapLabel={t.organization.pointMapA11y}
              value={point}
              recenterOn={null}
              onChange={(next) => set('point', next)}
              error={errors.point}
            />
            {pointSaved ? null : (
              <Button
                label={t.organization.pointRemove}
                variant="tonal"
                onPress={() => set('point', null)}
              />
            )}
          </>
        ) : (
          <FieldFrame
            name="point"
            label={t.organization.pointLabel}
            optional
            hint={t.organization.pointAddHint}
            error={errors.point}
          >
            <Button
              label={t.organization.pointAdd}
              variant="tonal"
              loading={locating}
              onPress={() => void placePoint()}
            />
          </FieldFrame>
        )}
        <TextField
          name="addressLabel"
          label={t.organization.addressLabel}
          optional
          value={values.addressLabel}
          onChangeText={(text) => set('addressLabel', text)}
          error={errors.addressLabel}
          hint={t.organization.addressLabelHint}
          placeholder={t.organization.addressLabelPlaceholder}
          maxLength={limits.organizationAddressLabel}
        />
      </View>

      <SectionHeader title={t.organization.contactTitle} />
      <View style={section}>
        <Text color="textMuted">{t.organization.contactFormHint}</Text>
        <TextField
          name="phone"
          label={t.organization.phone}
          optional
          value={values.phone}
          onChangeText={(text) => set('phone', text)}
          error={errors.phone}
          hint={t.organization.phoneHint}
          maxLength={limits.organizationPhone}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
        />
        <TextField
          name="website"
          label={t.organization.website}
          optional
          value={values.website}
          onChangeText={(text) => set('website', text)}
          error={errors.website}
          hint={t.organization.websiteHint}
          maxLength={limits.organizationWebsite}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="URL"
        />
        <TextField
          name="publicEmail"
          label={t.organization.publicEmail}
          optional
          value={values.publicEmail}
          onChangeText={(text) => set('publicEmail', text)}
          error={errors.publicEmail}
          hint={t.organization.publicEmailHint}
          maxLength={limits.organizationEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="emailAddress"
        />
      </View>

      <SectionHeader title={t.organization.photosTitle} />
      <OrganizationPhotos photos={page?.photos ?? []} organizationId={page?.id} state={photos} />
    </FormScreen>
  );
}
