import { useCallback, useEffect, useRef, useState } from 'react';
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
import { FieldFrame } from './FieldShell';
import { useScrollToFirstError } from './FormScroll';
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
  /** Values are trimmed. Throw an `ApiError` to show it on the form. */
  onSubmit: (values: ValidOrganizationValues, newPhotoIds: string[]) => Promise<void>;
}

type Errors = FieldErrors<keyof OrganizationFormValues>;

const kindOptions = enumValues.OrganizationKind.map((value) => ({
  value: value as OrganizationKind,
  label: enumLabel('OrganizationKind', value),
}));

type ScrollToErrors = (errors: Record<string, unknown>) => Promise<void>;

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
  onSubmit,
}: OrganizationFormProps) {
  const { spacing } = useTheme();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);
  // The scroll to a field in error is provided inside the screen (`ScrollBridge`), the submit is outside.
  const scrollToFirstError = useRef<ScrollToErrors>(async () => {});
  const setScrollToErrors = useCallback((scroll: ScrollToErrors) => {
    scrollToFirstError.current = scroll;
  }, []);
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
      void scrollToFirstError.current(found);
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
      void scrollToFirstError.current(fieldErrors);
    } finally {
      setSubmitting(false);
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
          onPress: submit,
        },
        reason: blocker ?? undefined,
      }}
    >
      <ScrollBridge onReady={setScrollToErrors} />
      {explanation ? <Banner tone="info" message={explanation} /> : null}

      <SectionHeader title={t.organization.sectionPage} first={!explanation} />
      <View style={section}>
        <TextField
          name="name"
          label={t.organization.name}
          value={values.name}
          onChangeText={(text) => set('name', text)}
          error={errors.name}
          hint={t.organization.nameHint}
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
            options={kindOptions}
            value={values.kind}
            onChange={(kind) => set('kind', kind)}
          />
        </FieldFrame>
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

/** Hands the scroll-to-first-error function of the screen (it needs the screen's context) to the form. */
function ScrollBridge({ onReady }: { onReady: (scroll: ScrollToErrors) => void }) {
  const scrollToFirstError = useScrollToFirstError();
  useEffect(() => onReady(scrollToFirstError), [onReady, scrollToFirstError]);
  return null;
}
