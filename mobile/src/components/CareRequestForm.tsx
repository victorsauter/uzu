import { useState } from 'react';
import { View } from 'react-native';

import type { CareKind, CarePlace } from '@/api/enums';
import { ApiError, errorMessage } from '@/api/errors';
import type { DogSummary, UserSummary } from '@/api/types';
import {
  careLimits,
  carePeriod,
  defaultDurationFor,
  dogNames,
  latestCareStart,
  nightsBetween,
  repeatLabel,
  validateCareRequest,
  type CareRequestField,
  type CareRequestFormValues,
} from '@/lib/care';
import { formatDuration } from '@/lib/dates';
import { serverFieldErrors, type FieldErrors } from '@/lib/forms';
import { format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Banner } from './Banner';
import { ChoiceGroup } from './Chip';
import { CoatBlock } from './CoatBlock';
import { DateField } from './DateField';
import { DateTimeField } from './DateTimeField';
import { FieldMessage } from './FieldShell';
import { FieldAnchor, useScrollToErrorsBridge } from './FormScroll';
import { Icon } from './Icon';
import { ListGroup } from './ListGroup';
import { ListRow } from './ListRow';
import { SectionHeader } from './SectionHeader';
import { SegmentedControl } from './SegmentedControl';
import { Stepper } from './Stepper';
import { SwitchRow } from './SwitchRow';
import { FormScreen } from './templates';
import { Text } from './Text';
import { TextField } from './TextField';

/** A person the request can be addressed to: a friend or a walk buddy (or the profile it came from). */
export interface CarePerson {
  user: UserSummary;
  /** « Ami », « 3 balades ensemble ». */
  subtitle?: string;
}

export interface CareRequestFormProps {
  initial: CareRequestFormValues;
  /** The dogs I may ask a care for (primary owner or co-owner). */
  dogs: readonly DogSummary[];
  people: readonly CarePerson[];
  /** My commune (`homeArea.label`), or `null` without an area: publishing then needs « Ma zone ». */
  homeAreaLabel: string | null;
  onOpenHomeArea: () => void;
  /** « Annuler » (iOS) or the close icon (Android) at the left of the header. */
  onCancel?: () => void;
  /** Sends the request. Throw an `ApiError` to show it on the form. */
  onSubmit: (values: CareRequestFormValues) => Promise<void>;
}

const formFields: readonly CareRequestField[] = [
  'dogIds',
  'kind',
  'startsAt',
  'endsAt',
  'durationMinutes',
  'repeatUntil',
  'audience',
  'note',
];

const kindOptions: { kind: CareKind; hint: string }[] = [
  { kind: 'OneOffWalk', hint: t.care.kindWalkHint },
  { kind: 'DayCare', hint: t.care.kindDayHint },
  { kind: 'OvernightCare', hint: t.care.kindNightsHint },
];

/**
 * « Un coup de main pour {chien} »: what kind of help (three rows of one grouped card), when (with
 * a weekly repeat), where, to whom (a friend or walk buddy, and/or the feed), a note.
 * The fields follow the rules of each kind; the API stays the judge.
 *
 * It is a whole screen on the form template (charter 5.2): render it as the route's content. The
 * fawn block at the top names the dogs and the kind; « Envoyer la demande » is docked. It is
 * disabled, with its reason above it, until a kind is chosen; every other rule is checked when it
 * is pressed (the screen scrolls to the first field in error).
 */
export function CareRequestForm({
  initial,
  dogs,
  people,
  homeAreaLabel,
  onOpenHomeArea,
  onCancel,
  onSubmit,
}: CareRequestFormProps) {
  const { spacing } = useTheme();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors<CareRequestField>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [areaRefused, setAreaRefused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { scrollToFirstError, bridge } = useScrollToErrorsBridge();

  const set = <K extends keyof CareRequestFormValues>(key: K, value: CareRequestFormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    setFormError(null);
    setErrors((current) => {
      const next = { ...current };
      if (key === 'targetUserId' || key === 'isPublished') delete next.audience;
      else delete next[key as CareRequestField];
      return next;
    });
  };

  function chooseKind(kind: CareKind) {
    setValues((current) => ({
      ...current,
      kind,
      durationMinutes: current.kind === kind ? current.durationMinutes : defaultDurationFor(kind),
      // A walk always starts from the owner's home.
      place: kind === 'OneOffWalk' ? 'OwnerHome' : current.place,
    }));
    setErrors({});
    setFormError(null);
  }

  async function submit() {
    const found = validateCareRequest(values);
    setErrors(found);
    setFormError(null);
    setAreaRefused(false);
    if (Object.keys(found).length > 0) {
      void scrollToFirstError(found);
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit(values);
    } catch (error) {
      const fieldErrors = serverFieldErrors(error, formFields);
      setErrors(fieldErrors);
      setAreaRefused(error instanceof ApiError && error.code === 'care.home_area_required');
      setFormError(errorMessage(error));
      void scrollToFirstError(fieldErrors);
    } finally {
      setSubmitting(false);
    }
  }

  const chosenDogs = dogs.filter((dog) => values.dogIds.includes(dog.id));
  const title =
    chosenDogs.length > 0
      ? format(t.care.formTitle, { names: dogNames(chosenDogs) })
      : t.care.formTitleNoDog;
  const { startsAt, endsAt } = carePeriod(values);
  const nights = nightsBetween(startsAt, endsAt);
  const needsArea = values.isPublished && (homeAreaLabel === null || areaRefused);
  const placeOptions: { value: CarePlace; label: string }[] = [
    { value: 'OwnerHome', label: t.care.placeOwnerHome },
    { value: 'CarerHome', label: t.care.placeCarerHome },
  ];
  const section = { gap: spacing.md } as const;
  const check = <Icon name="check" size="md" color="primary" />;

  return (
    <FormScreen
      title={t.care.newTitle}
      onCancel={onCancel}
      preview={
        <CoatBlock
          coat="fawn"
          kicker={t.care.newTitle}
          title={title}
          text={values.kind ? t.enums.CareKind[values.kind] : undefined}
        />
      }
      actionBar={{
        primary: {
          label: t.care.send,
          loading: submitting,
          disabled: !values.kind,
          onPress: submit,
        },
        reason: t.care.sendNeedsKind,
      }}
    >
      {bridge}
      {dogs.length > 1 ? (
        <>
          <SectionHeader title={t.care.dogs} />
          <FieldAnchor name="dogIds" style={{ gap: spacing.xs }}>
            <ChoiceGroup
              multiple
              accessibilityLabel={t.care.dogs}
              options={dogs.map((dog) => ({ value: dog.id, label: dog.name }))}
              value={values.dogIds}
              onChange={(ids) => set('dogIds', ids)}
            />
            <FieldMessage error={errors.dogIds} hint={t.care.dogsHint} />
          </FieldAnchor>
        </>
      ) : errors.dogIds ? (
        <FieldAnchor name="dogIds" style={{ marginTop: spacing.md }}>
          <FieldMessage error={errors.dogIds} />
        </FieldAnchor>
      ) : null}

      <SectionHeader title={t.care.kindTitle} />
      <FieldAnchor name="kind" style={{ gap: spacing.xs }}>
        <View accessibilityRole="radiogroup" accessibilityLabel={t.care.kindTitle}>
          <ListGroup>
            {kindOptions.map(({ kind, hint }) => {
              const selected = values.kind === kind;
              return (
                <ListRow
                  key={kind}
                  role="radio"
                  selected={selected}
                  title={t.enums.CareKind[kind]}
                  subtitle={hint}
                  trailing={selected ? check : undefined}
                  onPress={() => chooseKind(kind)}
                />
              );
            })}
          </ListGroup>
        </View>
        <FieldMessage error={errors.kind} />
      </FieldAnchor>

      {values.kind ? (
        <>
          <SectionHeader title={t.care.whenTitle} />
          <View style={section}>
            <DateTimeField
              name="startsAt"
              label={t.care.startsAt}
              value={values.startsAt}
              onChange={(date) => set('startsAt', date)}
              minimumDate={new Date()}
              maximumDate={latestCareStart()}
              dateA11yLabel={t.care.pickDate}
              timeA11yLabel={t.care.pickTime}
              error={errors.startsAt}
            />
            {values.kind === 'OvernightCare' ? (
              <DateTimeField
                name="endsAt"
                label={t.care.endsAt}
                value={values.endsAt}
                onChange={(date) => set('endsAt', date)}
                minimumDate={values.startsAt}
                dateA11yLabel={t.care.pickEndDate}
                timeA11yLabel={t.care.pickEndTime}
                error={errors.endsAt}
                hint={
                  nights >= 1
                    ? `${plural(t.care.nightsCount, nights)}. ${t.care.nightsHint}`
                    : t.care.nightsHint
                }
              />
            ) : (
              <FieldAnchor name="durationMinutes">
                <Stepper
                  label={t.care.duration}
                  value={values.durationMinutes}
                  onChange={(minutes) => set('durationMinutes', minutes)}
                  min={
                    values.kind === 'OneOffWalk'
                      ? careLimits.walkMinMinutes
                      : careLimits.dayMinMinutes
                  }
                  max={
                    values.kind === 'OneOffWalk'
                      ? careLimits.walkMaxMinutes
                      : careLimits.dayMaxMinutes
                  }
                  step={
                    values.kind === 'OneOffWalk'
                      ? careLimits.walkStepMinutes
                      : careLimits.dayStepMinutes
                  }
                  formatValue={formatDuration}
                  error={errors.durationMinutes}
                  hint={
                    values.kind === 'OneOffWalk' ? t.care.walkDurationHint : t.care.dayDurationHint
                  }
                />
              </FieldAnchor>
            )}
            <SwitchRow
              label={repeatLabel(values.startsAt)}
              description={t.care.repeatHint}
              value={values.repeatWeekly}
              onValueChange={(repeat) => set('repeatWeekly', repeat)}
            />
            {values.repeatWeekly ? (
              <DateField
                name="repeatUntil"
                label={t.care.repeatUntil}
                optional
                value={values.repeatUntil}
                onChange={(date) => set('repeatUntil', date)}
                minimumDate={values.startsAt}
                pickLabel={t.care.repeatUntilPick}
                clearLabel={t.care.repeatUntilClear}
                error={errors.repeatUntil}
              />
            ) : null}
          </View>

          <SectionHeader title={t.care.whereTitle} />
          <View style={section}>
            {values.kind === 'OneOffWalk' ? (
              <View style={{ gap: spacing.xs }}>
                <Text variant="label">{t.care.placeWalk}</Text>
                <Text variant="caption" color="textMuted">
                  {t.care.placeWalkOnly}
                </Text>
              </View>
            ) : (
              <SegmentedControl
                accessibilityLabel={t.care.whereTitle}
                options={placeOptions}
                value={values.place}
                onChange={(place) => set('place', place)}
              />
            )}
            <Text variant="caption" color="textMuted">
              {t.care.addressNote}
            </Text>
          </View>

          <SectionHeader title={t.care.whoTitle} />
          <FieldAnchor name="audience" style={{ gap: spacing.md }}>
            <Text variant="caption" color="textMuted">
              {t.care.whoHint}
            </Text>
            <View accessibilityRole="radiogroup" accessibilityLabel={t.care.whoTitle}>
              <ListGroup>
                <ListRow
                  role="radio"
                  selected={values.targetUserId === null}
                  title={t.care.nobody}
                  trailing={values.targetUserId === null ? check : undefined}
                  onPress={() => set('targetUserId', null)}
                />
                {people.map(({ user, subtitle }) => {
                  const selected = values.targetUserId === user.id;
                  return (
                    <ListRow
                      key={user.id}
                      role="radio"
                      selected={selected}
                      title={user.displayName}
                      subtitle={subtitle}
                      avatar={<Avatar name={user.displayName} photo={user} size="md" />}
                      trailing={selected ? check : undefined}
                      onPress={() => set('targetUserId', user.id)}
                    />
                  );
                })}
              </ListGroup>
            </View>
            {people.length === 0 ? (
              <Text variant="caption" color="textMuted">
                {t.care.whoEmpty}
              </Text>
            ) : null}
            <SwitchRow
              label={t.care.publish}
              description={
                homeAreaLabel
                  ? format(t.care.publishHint, { area: homeAreaLabel })
                  : t.care.publishNeedsArea
              }
              value={values.isPublished}
              onValueChange={(publish) => set('isPublished', publish)}
            />
            {needsArea ? (
              <Banner
                tone="warning"
                message={t.care.publishNeedsArea}
                action={{ label: t.care.openHomeArea, onPress: onOpenHomeArea }}
              />
            ) : null}
            <FieldMessage error={errors.audience} />
          </FieldAnchor>

          <SectionHeader title={t.care.noteSection} />
          <TextField
            name="note"
            label={t.care.note}
            optional
            value={values.note}
            onChangeText={(text) => set('note', text)}
            error={errors.note}
            hint={t.care.noteHint}
            maxLength={careLimits.note}
            multiline
          />

          {formError && !areaRefused ? (
            <View style={{ marginTop: spacing.xl }}>
              <Text color="danger" accessibilityLiveRegion="polite">
                {formError}
              </Text>
            </View>
          ) : null}
        </>
      ) : null}
    </FormScreen>
  );
}
