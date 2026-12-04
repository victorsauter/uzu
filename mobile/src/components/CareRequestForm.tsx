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
import { Button } from './Button';
import { Card } from './Card';
import { ChoiceGroup } from './Chip';
import { DateField } from './DateField';
import { DateTimeField } from './DateTimeField';
import { FieldAnchor, useScrollToFirstError } from './FormScroll';
import { Icon } from './Icon';
import { ListItem } from './ListItem';
import { Stepper } from './Stepper';
import { SwitchRow } from './SwitchRow';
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

function GroupError({ message }: { message?: string }) {
  return message ? (
    <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
      {message}
    </Text>
  ) : null;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      <Text variant="heading">{title}</Text>
      {children}
    </View>
  );
}

/**
 * « Un coup de main pour {chien} »: what kind of help (three option cards), when (with a weekly
 * repeat), where, to whom (a friend or walk buddy, and/or the feed), a note, « Envoyer la demande ».
 * The fields follow the rules of each kind; the API stays the judge. Render it inside a scrolling
 * `Screen`.
 */
export function CareRequestForm({
  initial,
  dogs,
  people,
  homeAreaLabel,
  onOpenHomeArea,
  onSubmit,
}: CareRequestFormProps) {
  const { spacing } = useTheme();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors<CareRequestField>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [areaRefused, setAreaRefused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const scrollToFirstError = useScrollToFirstError();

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

  return (
    <>
      <Text variant="title">{title}</Text>

      {dogs.length > 1 ? (
        <FieldAnchor name="dogIds" style={{ gap: spacing.sm }}>
          <Text variant="label">{t.care.dogs}</Text>
          <ChoiceGroup
            multiple
            accessibilityLabel={t.care.dogs}
            options={dogs.map((dog) => ({ value: dog.id, label: dog.name }))}
            value={values.dogIds}
            onChange={(ids) => set('dogIds', ids)}
          />
          {errors.dogIds ? (
            <GroupError message={errors.dogIds} />
          ) : (
            <Text variant="caption" color="textMuted">
              {t.care.dogsHint}
            </Text>
          )}
        </FieldAnchor>
      ) : (
        <FieldAnchor name="dogIds">
          <GroupError message={errors.dogIds} />
        </FieldAnchor>
      )}

      <FieldAnchor name="kind" style={{ gap: spacing.md }}>
        <Text variant="heading">{t.care.kindTitle}</Text>
        <View accessibilityRole="radiogroup" style={{ gap: spacing.sm }}>
          {kindOptions.map(({ kind, hint }) => {
            const selected = values.kind === kind;
            return (
              <Card key={kind} style={{ padding: 0, gap: 0 }}>
                <ListItem
                  role="radio"
                  selected={selected}
                  title={t.enums.CareKind[kind]}
                  subtitle={hint}
                  right={selected ? <Icon name="check" size="md" color="primary" /> : undefined}
                  onPress={() => chooseKind(kind)}
                />
              </Card>
            );
          })}
        </View>
        <GroupError message={errors.kind} />
      </FieldAnchor>

      {values.kind ? (
        <>
          <Section title={t.care.whenTitle}>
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
          </Section>

          <Section title={t.care.whereTitle}>
            {values.kind === 'OneOffWalk' ? (
              <View style={{ gap: spacing.xs }}>
                <Text variant="label">{t.care.placeWalk}</Text>
                <Text variant="caption" color="textMuted">
                  {t.care.placeWalkOnly}
                </Text>
              </View>
            ) : (
              <ChoiceGroup
                accessibilityLabel={t.care.whereTitle}
                options={placeOptions}
                value={values.place}
                onChange={(place) => set('place', place)}
              />
            )}
            <Text variant="caption" color="textMuted">
              {t.care.addressNote}
            </Text>
          </Section>

          <FieldAnchor name="audience" style={{ gap: spacing.md }}>
            <Text variant="heading">{t.care.whoTitle}</Text>
            <Text variant="caption" color="textMuted">
              {t.care.whoHint}
            </Text>
            <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
              <View accessibilityRole="radiogroup" accessibilityLabel={t.care.whoTitle}>
                <ListItem
                  role="radio"
                  selected={values.targetUserId === null}
                  title={t.care.nobody}
                  right={
                    values.targetUserId === null ? (
                      <Icon name="check" size="md" color="primary" />
                    ) : undefined
                  }
                  onPress={() => set('targetUserId', null)}
                />
                {people.map(({ user, subtitle }) => {
                  const selected = values.targetUserId === user.id;
                  return (
                    <ListItem
                      key={user.id}
                      role="radio"
                      selected={selected}
                      title={user.displayName}
                      subtitle={subtitle}
                      left={<Avatar name={user.displayName} photo={user} size="sm" />}
                      right={selected ? <Icon name="check" size="md" color="primary" /> : undefined}
                      onPress={() => set('targetUserId', user.id)}
                    />
                  );
                })}
              </View>
            </Card>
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
            <GroupError message={errors.audience} />
          </FieldAnchor>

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
            <Text color="danger" accessibilityLiveRegion="polite">
              {formError}
            </Text>
          ) : null}
          <Button label={t.care.send} loading={submitting} onPress={submit} />
        </>
      ) : null}
    </>
  );
}
