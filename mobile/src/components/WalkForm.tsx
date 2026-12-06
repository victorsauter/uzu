import { useCallback, useEffect, useRef, useState } from 'react';
import { View, type ScrollViewInstance } from 'react-native';

import { enumValues, type DogSize, type LeashRule, type WalkAccess } from '@/api/enums';
import { ApiError, errorMessage } from '@/api/errors';
import type { GeoPoint } from '@/api/types';
import type { LocationStatus } from '@/lib/location';
import { formatDuration, formatLongWalkStart, latestWalkStart } from '@/lib/dates';
import { openAppSettings } from '@/lib/linking';
import {
  limits,
  serverFieldErrors,
  validateWalk,
  walkFields,
  type FieldErrors,
  type WalkFormValues,
} from '@/lib/forms';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Banner } from './Banner';
import { ChoiceGroup } from './Chip';
import { DateTimeField } from './DateTimeField';
import { DurationField } from './DurationField';
import { FieldFrame } from './FieldShell';
import { FieldAnchor, useScrollToFirstError } from './FormScroll';
import { MeetingPointPreview } from './MeetingPointPreview';
import { SectionHeader } from './SectionHeader';
import { SegmentedControl } from './SegmentedControl';
import { Stepper } from './Stepper';
import { SwitchRow } from './SwitchRow';
import { FormScreen } from './templates';
import { Text } from './Text';
import { TextField } from './TextField';
import { WalkPreview } from './WalkPreview';

export interface WalkFormProps {
  initial: WalkFormValues;
  /** Title of the header (« Nouvelle balade »). */
  title: string;
  /** « Annuler » (iOS) or the close icon (Android) at the left of the header. */
  onCancel?: () => void;
  submitLabel: string;
  /**
   * The user's position, when it arrives after the form opened: a new walk's
   * pin follows it until the person moves the pin.
   */
  userLocation?: GeoPoint | null;
  /**
   * How the user's position went: when it was refused or is unavailable, the
   * map starts on a default area and the form says so. Creation only.
   */
  locationStatus?: LocationStatus;
  /**
   * The meeting point is already a real choice (editing a walk: the saved
   * point counts as placed). Otherwise the pin must be touched or dragged
   * before the form can be submitted, so a new walk is never published at
   * the default centre, or at the organiser's own position, by accident.
   */
  pinPlaced?: boolean;
  /** Shows the « Répéter chaque semaine » switch: only when creating a walk. */
  allowRepeat?: boolean;
  /**
   * Organisations the person may organise for (creation only): when there is
   * at least one, the « Organiser pour » field offers « Moi » and each of them.
   */
  organizations?: readonly { id: string; name: string }[];
  /** Creates or updates the walk. Throw an `ApiError` to show it on the form. */
  onSubmit: (values: WalkFormValues) => Promise<void>;
}

type ScrollToErrors = (errors: Record<string, unknown>) => Promise<void>;

type WalkErrors = FieldErrors<keyof WalkFormValues>;

/** Conflict codes of the API that concern one field of the form. */
const conflictFields: Partial<Record<string, keyof WalkFormValues>> = {
  'walk.capacity_below_registered': 'maxDogs',
  'walk.size_in_use': 'allowedSizes',
  'walk.organization_forbidden': 'organizationId',
};

/** Field errors of a failed submission: validation errors, or a conflict on its field. */
export function walkSubmitErrors(error: unknown): WalkErrors {
  const errors: WalkErrors = serverFieldErrors(error, walkFields);
  const field = error instanceof ApiError && error.code ? conflictFields[error.code] : undefined;
  if (field) errors[field] = errorMessage(error);
  return errors;
}

/**
 * Create and edit form of a walk (charter 6.6), on the form template: header, the fawn preview,
 * three sections and the docked submit button. It is a whole screen: render it as the route's content.
 */
export function WalkForm({
  initial,
  title,
  onCancel,
  submitLabel,
  userLocation,
  locationStatus,
  pinPlaced = false,
  allowRepeat = false,
  organizations = [],
  onSubmit,
}: WalkFormProps) {
  const { spacing } = useTheme();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<WalkErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pinMoved, setPinMoved] = useState(false);
  const pinChosen = pinPlaced || pinMoved;
  const scrollRef = useRef<ScrollViewInstance>(null);
  // The scroll to a field in error is provided inside the screen (`ScrollBridge`), the submit is outside.
  const scrollToErrors = useRef<ScrollToErrors>(async () => {});
  const setScrollToErrors = useCallback((scroll: ScrollToErrors) => {
    scrollToErrors.current = scroll;
  }, []);

  const set = <K extends keyof WalkFormValues>(key: K, value: WalkFormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    // The message of the last refusal no longer applies once the form changes.
    setFormError(null);
  };

  // Until the person moves the pin, a new walk's meeting point follows their position.
  const current: WalkFormValues =
    userLocation && !pinMoved ? { ...values, location: userLocation } : values;

  async function submit() {
    const found = validateWalk(current);
    if (!pinChosen && !found.location) found.location = t.walk.meetingPointRequired;
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      void scrollToErrors.current(found);
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit(current);
    } catch (error) {
      const fieldErrors = walkSubmitErrors(error);
      setErrors(fieldErrors);
      setFormError(errorMessage(error));
      // A refusal without a field has its message at the end of the form: bring it into view.
      if (Object.keys(fieldErrors).length > 0) void scrollToErrors.current(fieldErrors);
      else setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 0);
    } finally {
      setSubmitting(false);
    }
  }

  const sizeOptions = enumValues.DogSize.map((value) => ({
    value: value as DogSize,
    label: enumLabel('DogSize', value),
  }));
  const leashOptions = enumValues.LeashRule.map((value) => ({
    value: value as LeashRule,
    label: enumLabel('LeashRule', value),
  }));
  const ME = 'me';
  const organizerOptions = [
    { value: ME, label: t.walk.organizeForMe },
    ...organizations.map((organization) => ({ value: organization.id, label: organization.name })),
  ];
  const accessOptions = enumValues.WalkAccess.map((value) => ({
    value: value as WalkAccess,
    label: enumLabel('WalkAccess', value),
  }));

  const section = { gap: spacing.md } as const;
  const preview = (
    <WalkPreview
      title={current.title.trim() || t.walk.previewTitleEmpty}
      when={`${formatLongWalkStart(current.startsAt)} · ${formatDuration(current.durationMinutes)}`}
    />
  );

  return (
    <FormScreen
      title={title}
      onCancel={onCancel}
      preview={preview}
      scrollRef={scrollRef}
      actionBar={{ primary: { label: submitLabel, loading: submitting, onPress: submit } }}
    >
      <ScrollBridge onReady={setScrollToErrors} />
      <SectionHeader title={t.walk.sectionWalk} compact />
      <View style={section}>
        <TextField
          name="title"
          label={t.walk.title}
          value={values.title}
          onChangeText={(text) => set('title', text)}
          error={errors.title}
          placeholder={t.walk.titleHint}
          maxLength={limits.walkTitle}
          autoCapitalize="sentences"
        />
        <TextField
          name="description"
          label={t.walk.description}
          optional
          value={values.description}
          onChangeText={(text) => set('description', text)}
          error={errors.description}
          placeholder={t.walk.descriptionHint}
          maxLength={limits.walkDescription}
          multiline
          lines={1}
        />
        <DateTimeField
          name="startsAt"
          label={t.walk.startsAt}
          value={values.startsAt}
          onChange={(date) => set('startsAt', date)}
          minimumDate={new Date()}
          maximumDate={latestWalkStart()}
          dateA11yLabel={t.walk.pickDate}
          timeA11yLabel={t.walk.pickTime}
          error={errors.startsAt}
          shortDay
          trailing={{
            label: t.walk.duration,
            error: errors.durationMinutes,
            children: (
              <DurationField
                name="durationMinutes"
                value={values.durationMinutes}
                onChange={(minutes) => set('durationMinutes', minutes)}
                min={limits.walkDurationMin}
                max={limits.walkDurationMax}
                step={limits.walkDurationStep}
                error={errors.durationMinutes}
                hint={durationRangeHint()}
              />
            ),
          }}
        />
        {organizations.length > 0 ? (
          <FieldFrame
            name="organizationId"
            label={t.walk.organizeFor}
            hint={t.walk.organizeForHint}
            error={errors.organizationId}
          >
            <ChoiceGroup
              accessibilityLabel={t.walk.organizeFor}
              options={organizerOptions}
              value={values.organizationId ?? ME}
              onChange={(choice) => set('organizationId', choice === ME ? null : choice)}
            />
          </FieldFrame>
        ) : null}
      </View>

      <SectionHeader title={t.walk.meetingPoint} compact />
      <View style={section}>
        {locationStatus === 'denied' || locationStatus === 'unavailable' ? (
          <Banner
            tone="warning"
            message={t.walk.meetingPointNoLocation}
            action={
              locationStatus === 'denied'
                ? { label: t.common.openSettings, onPress: () => void openAppSettings() }
                : undefined
            }
          />
        ) : null}
        {/* The field and the small map are one group: 8 apart, not the 12 of the section. */}
        <View style={{ gap: spacing.sm }}>
          <TextField
            name="locationLabel"
            label={t.walk.locationLabel}
            value={values.locationLabel}
            onChangeText={(text) => set('locationLabel', text)}
            error={errors.locationLabel}
            placeholder={t.walk.locationLabelHint}
            maxLength={limits.walkLocationLabel}
          />
          <MeetingPointPreview
            name="location"
            value={current.location}
            recenterOn={pinMoved ? null : userLocation}
            onChange={(point) => {
              setPinMoved(true);
              set('location', point);
            }}
            error={errors.location}
          />
        </View>
      </View>

      <SectionHeader title={t.walk.sectionDogs} compact />
      <View style={section}>
        <FieldAnchor name="maxDogs">
          <Stepper
            label={t.walk.maxDogs}
            value={values.maxDogs}
            onChange={(count) => set('maxDogs', count)}
            min={limits.walkDogsMin}
            max={limits.walkDogsMax}
            error={errors.maxDogs}
          />
        </FieldAnchor>
        <FieldFrame name="allowedSizes" label={t.walk.sizes} error={errors.allowedSizes}>
          <ChoiceGroup
            multiple
            accessibilityLabel={t.walk.sizes}
            options={sizeOptions}
            value={values.allowedSizes}
            onChange={(sizes) => set('allowedSizes', sizes)}
          />
        </FieldFrame>
        <FieldFrame name="leashRule" label={t.walk.leash} error={errors.leashRule}>
          <SegmentedControl
            accessibilityLabel={t.walk.leash}
            options={leashOptions}
            value={values.leashRule}
            onChange={(rule) => set('leashRule', rule)}
          />
        </FieldFrame>
        <TextField
          name="rules"
          label={t.walk.rules}
          optional
          value={values.rules}
          onChangeText={(text) => set('rules', text)}
          error={errors.rules}
          placeholder={t.walk.rulesHint}
          maxLength={limits.walkRules}
          multiline
          lines={1}
        />
        <FieldFrame name="access" label={t.walk.access} error={errors.access}>
          <SegmentedControl
            accessibilityLabel={t.walk.access}
            options={accessOptions}
            value={values.access}
            onChange={(access) => set('access', access)}
          />
        </FieldFrame>
        {allowRepeat ? (
          <SwitchRow
            variant="field"
            label={t.walk.repeatWeekly}
            description={t.walk.repeatWeeklyHint}
            value={values.repeatWeekly}
            onValueChange={(repeat) => set('repeatWeekly', repeat)}
          />
        ) : null}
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

/** Hands the scroll-to-first-error function of the screen (it needs the screen's context) to the form. */
function ScrollBridge({ onReady }: { onReady: (scroll: ScrollToErrors) => void }) {
  const scrollToFirstError = useScrollToFirstError();
  useEffect(() => onReady(scrollToFirstError), [onReady, scrollToFirstError]);
  return null;
}

/** « Entre 15 min et 8 h. » */
function durationRangeHint(): string {
  return format(t.walk.durationRange, {
    min: formatDuration(limits.walkDurationMin),
    max: formatDuration(limits.walkDurationMax),
  });
}
