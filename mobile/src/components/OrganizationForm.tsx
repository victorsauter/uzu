import { useState } from 'react';
import { View } from 'react-native';

import { errorMessage } from '@/api/errors';
import { enumValues, type OrganizationKind } from '@/api/enums';
import type { GeoPoint, Photo } from '@/api/types';
import { DEFAULT_CENTER } from '@/lib/geo';
import { requestUserLocation } from '@/lib/location';
import {
  limits,
  organizationServerErrors,
  validateOrganization,
  type FieldErrors,
  type OrganizationFormValues,
  type ValidOrganizationValues,
} from '@/lib/forms';
import { enumLabel, t } from '@/strings';
import { useTheme } from '@/theme';

import { Banner } from './Banner';
import { Button } from './Button';
import { ChoiceGroup } from './Chip';
import { FieldAnchor, useScrollToFirstError } from './FormScroll';
import { MeetingPointPicker } from './MeetingPointPicker';
import {
  OrganizationPhotos,
  photosBlocker,
  uploadedDraftIds,
  useOrganizationPhotoDrafts,
} from './OrganizationPhotos';
import { Text } from './Text';
import { TextField } from './TextField';

export interface OrganizationFormProps {
  initial: OrganizationFormValues;
  submitLabel: string;
  /** A paragraph shown above the fields (what happens after sending). */
  explanation?: string;
  /**
   * The page being edited, with the photos it has: its photos are added and removed at once, apart
   * from « Enregistrer ». Absent for a page being created, whose photos are attached by `onSubmit`
   * (they are given to it, once uploaded).
   */
  page?: { id: string; photos: readonly Photo[] };
  /** Values are trimmed. Throw an `ApiError` to show it on the form. */
  onSubmit: (values: ValidOrganizationValues, newPhotoIds: string[]) => Promise<void>;
}

type Errors = FieldErrors<keyof OrganizationFormValues>;

const kindOptions = enumValues.OrganizationKind.map((value) => ({
  value: value as OrganizationKind,
  label: enumLabel('OrganizationKind', value),
}));

/** Create and edit form of a showcase page. Render it inside a scrolling `Screen`. */
export function OrganizationForm({
  initial,
  submitLabel,
  explanation,
  page,
  onSubmit,
}: OrganizationFormProps) {
  const { spacing } = useTheme();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);
  const scrollToFirstError = useScrollToFirstError();
  const photos = useOrganizationPhotoDrafts(page?.id, page?.photos.length ?? 0);
  const blocker = photosBlocker(photos.drafts, page !== undefined);
  // The API cannot clear a saved point: the owner may only move it.
  const pointSaved = initial.point !== null;

  const set = <K extends keyof OrganizationFormValues>(
    key: K,
    value: OrganizationFormValues[K],
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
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

  async function submit() {
    if (blocker) return;
    const found = validateOrganization(values);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0 || values.kind === null) {
      void scrollToFirstError(found);
      return;
    }
    setSubmitting(true);
    // On a page being created, the submit attaches the drafts once the page exists.
    if (!page) photos.hold();
    try {
      await onSubmit({ ...values, kind: values.kind }, uploadedDraftIds(photos.drafts));
    } catch (error) {
      photos.release();
      const fieldErrors = organizationServerErrors(error);
      setErrors(fieldErrors);
      setFormError(errorMessage(error));
      void scrollToFirstError(fieldErrors);
    } finally {
      setSubmitting(false);
    }
  }

  const point: GeoPoint | null = values.point;

  return (
    <>
      {explanation ? <Banner tone="info" message={explanation} /> : null}
      <TextField
        name="name"
        label={t.organization.name}
        value={values.name}
        onChangeText={(text) => set('name', text)}
        error={errors.name}
        hint={t.organization.nameHint}
        maxLength={limits.organizationName}
      />
      <FieldAnchor name="kind" style={{ gap: spacing.sm }}>
        <Text variant="label">{t.organization.kind}</Text>
        <ChoiceGroup
          accessibilityLabel={t.organization.kind}
          options={kindOptions}
          value={values.kind}
          onChange={(kind) => set('kind', kind)}
        />
        {errors.kind ? (
          <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
            {errors.kind}
          </Text>
        ) : (
          <Text variant="caption" color="textMuted">
            {t.organization.kindHint}
          </Text>
        )}
      </FieldAnchor>
      <TextField
        name="city"
        label={t.organization.city}
        value={values.city}
        onChangeText={(text) => set('city', text)}
        error={errors.city}
        hint={t.organization.cityHint}
        maxLength={limits.organizationCity}
      />
      <TextField
        name="description"
        label={t.organization.description}
        value={values.description}
        onChangeText={(text) => set('description', text)}
        error={errors.description}
        hint={t.organization.descriptionHint}
        maxLength={limits.organizationDescription}
        multiline
      />

      {point ? (
        <>
          <MeetingPointPicker
            name="point"
            label={t.organization.pointLabel}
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
              variant="secondary"
              onPress={() => set('point', null)}
            />
          )}
        </>
      ) : (
        <FieldAnchor name="point" style={{ gap: spacing.xs }}>
          <Text variant="label">{t.organization.pointLabel}</Text>
          <Text variant="caption" color="textMuted">
            {t.organization.pointAddHint}
          </Text>
          <Button
            label={t.organization.pointAdd}
            variant="secondary"
            loading={locating}
            onPress={() => void placePoint()}
          />
          {errors.point ? (
            <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
              {errors.point}
            </Text>
          ) : null}
        </FieldAnchor>
      )}
      <TextField
        name="addressLabel"
        label={t.organization.addressLabel}
        value={values.addressLabel}
        onChangeText={(text) => set('addressLabel', text)}
        error={errors.addressLabel}
        hint={t.organization.addressLabelHint}
        maxLength={limits.organizationAddressLabel}
      />

      <View style={{ gap: spacing.xs }}>
        <Text variant="heading">{t.organization.contactTitle}</Text>
        <Text color="textMuted">{t.organization.contactFormHint}</Text>
      </View>
      <TextField
        name="phone"
        label={t.organization.phone}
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

      <OrganizationPhotos photos={page?.photos ?? []} organizationId={page?.id} state={photos} />

      {formError ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {formError}
        </Text>
      ) : null}
      <View style={{ gap: spacing.sm }}>
        <Button
          label={submitLabel}
          loading={submitting}
          disabled={blocker !== null}
          onPress={submit}
        />
        {blocker ? (
          <Text variant="caption" color="textMuted" align="center">
            {blocker}
          </Text>
        ) : null}
      </View>
    </>
  );
}
