import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import {
  enumValues,
  inEnumOrder,
  type CareKind,
  type CarePlace,
  type DayOfWeek,
  type DogSize,
  type EnumName,
  type EnumValue,
  type Housing,
} from '@/api/enums';
import { errorMessage } from '@/api/errors';
import { useCarerProfile, useDeleteCarerProfile, useMe, useSaveCarerProfile } from '@/api/profile';
import type { CarerProfile } from '@/api/types';
import { useSession } from '@/auth';
import {
  Button,
  ChoiceGroup,
  type ChoiceOption,
  ErrorState,
  FieldAnchor,
  LoadingState,
  Screen,
  SwitchRow,
  Text,
  TextField,
  useScrollToFirstError,
} from '@/components';
import {
  carerProfileFields,
  limits,
  serverFieldErrors,
  validateCarerProfile,
  type CarerProfileFormValues,
  type FieldErrors,
} from '@/lib/forms';
import { formatDistance } from '@/lib/geo';
import { useGuardedRouter } from '@/lib/navigation';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * « Je peux garder des chiens »: the block of my profile that says what I offer. « Me montrer
 * sur la carte » needs an area (« Ma zone »): without one the switch is off and disabled, with
 * a link to the area screen.
 */
export default function CarerProfileScreen() {
  const carer = useCarerProfile();
  // `?welcome=1`: reached from the welcome. Saving goes on to « Ma zone » (when there is none yet),
  // « Plus tard » leaves; nothing is required.
  const { welcome } = useLocalSearchParams<{ welcome?: string }>();

  let body;
  if (carer.isPending) body = <LoadingState />;
  else if (carer.isError) body = <ErrorState error={carer.error} onRetry={() => carer.refetch()} />;
  else body = <CarerProfileForm profile={carer.data} welcome={Boolean(welcome)} />;

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: t.carer.title }} />
      {body}
    </Screen>
  );
}

/** Chips of an enumeration, in the order of `enumValues` (days start on Monday). */
const options = <E extends EnumName>(name: E): ChoiceOption<EnumValue<E>>[] =>
  enumValues[name].map((value) => ({
    value: value as EnumValue<E>,
    label: enumLabel(name, value as EnumValue<E>),
  }));

function GroupError({ message }: { message?: string }) {
  return message ? (
    <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
      {message}
    </Text>
  ) : null;
}

function toValues(profile: CarerProfile): CarerProfileFormValues {
  return {
    isAvailable: profile.isAvailable,
    showOnMap: profile.showOnMap,
    careKinds: profile.careKinds,
    places: profile.places,
    acceptedSizes: profile.acceptedSizes,
    housing: profile.housing,
    hasEnclosedGarden: profile.hasEnclosedGarden,
    otherAnimals: profile.otherAnimals,
    usualDays: profile.usualDays,
    note: profile.note,
  };
}

function CarerProfileForm({ profile, welcome }: { profile: CarerProfile; welcome: boolean }) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const { user } = useSession();
  const me = useMe();
  const save = useSaveCarerProfile();
  const remove = useDeleteCarerProfile();
  const scrollToFirstError = useScrollToFirstError();
  const [values, setValues] = useState(() => toValues(profile));
  const [errors, setErrors] = useState<FieldErrors<(typeof carerProfileFields)[number]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const area = (me.data ?? user)?.homeArea ?? null;
  // Showing me on the map needs an area, whatever the form still remembers: the area may be gone.
  const showOnMap = values.showOnMap && area !== null;
  // `updatedAt` is null on the empty profile the API answers when there is none.
  const exists = profile.updatedAt !== null;

  function set<K extends keyof CarerProfileFormValues>(key: K, value: CarerProfileFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    if ((carerProfileFields as readonly string[]).includes(key)) {
      setErrors((current) => ({ ...current, [key]: undefined }));
    }
  }

  async function submit() {
    const found = validateCarerProfile(values);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      void scrollToFirstError(found);
      return;
    }
    try {
      await save.mutateAsync({
        ...values,
        showOnMap,
        // Taps arrive in any order: the request lists the values as the enumerations do.
        careKinds: inEnumOrder('CareKind', values.careKinds),
        places: inEnumOrder('CarePlace', values.places),
        acceptedSizes: inEnumOrder('DogSize', values.acceptedSizes),
        usualDays: inEnumOrder('DayOfWeek', values.usualDays),
        otherAnimals: values.otherAnimals.trim(),
        note: values.note.trim(),
      });
      // From the welcome, « Ma zone » is the next step (it only matters once there is none).
      if (welcome && area === null) {
        router.replace({ pathname: '/home-area', params: { welcome: '1' } });
      } else {
        router.back();
      }
    } catch (error) {
      const fieldErrors = serverFieldErrors(error, carerProfileFields);
      setErrors(fieldErrors);
      setFormError(errorMessage(error));
      void scrollToFirstError(fieldErrors);
    }
  }

  function confirmRemove() {
    setFormError(null);
    Alert.alert(t.carer.removeConfirmTitle, t.carer.removeConfirmMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.carer.removeConfirm,
        style: 'destructive',
        onPress: () =>
          remove.mutate(undefined, {
            onSuccess: () => router.back(),
            onError: (error) => setFormError(errorMessage(error)),
          }),
      },
    ]);
  }

  return (
    <>
      {welcome ? <Text color="textMuted">{t.welcome.carerStep}</Text> : null}
      <Text color="textMuted">{t.carer.intro}</Text>
      <SwitchRow
        label={t.carer.available}
        description={values.isAvailable ? t.carer.availableOnHint : t.carer.availableHint}
        value={values.isAvailable}
        onValueChange={(isAvailable) => set('isAvailable', isAvailable)}
      />
      {values.isAvailable ? (
        <>
          <FieldAnchor name="careKinds" style={{ gap: spacing.sm }}>
            <Text variant="label">{t.carer.kinds}</Text>
            <ChoiceGroup
              multiple
              accessibilityLabel={t.carer.kinds}
              options={options('CareKind')}
              value={values.careKinds}
              onChange={(next: CareKind[]) => set('careKinds', next)}
            />
            <GroupError message={errors.careKinds} />
          </FieldAnchor>
          <View style={{ gap: spacing.sm }}>
            <Text variant="label">{t.carer.places}</Text>
            <ChoiceGroup
              multiple
              accessibilityLabel={t.carer.places}
              options={options('CarePlace')}
              value={values.places}
              onChange={(next: CarePlace[]) => set('places', next)}
            />
          </View>
          <FieldAnchor name="acceptedSizes" style={{ gap: spacing.sm }}>
            <Text variant="label">{t.carer.sizes}</Text>
            <ChoiceGroup
              multiple
              accessibilityLabel={t.carer.sizes}
              options={options('DogSize')}
              value={values.acceptedSizes}
              onChange={(next: DogSize[]) => set('acceptedSizes', next)}
            />
            <GroupError message={errors.acceptedSizes} />
          </FieldAnchor>
          <View style={{ gap: spacing.sm }}>
            <Text variant="label">{t.carer.housing}</Text>
            <ChoiceGroup
              accessibilityLabel={t.carer.housing}
              options={options('Housing')}
              value={values.housing}
              // A second touch on the chosen housing clears it: it is optional.
              onChange={(next: Housing) => set('housing', next === values.housing ? null : next)}
            />
          </View>
          <SwitchRow
            label={t.carer.garden}
            value={values.hasEnclosedGarden}
            onValueChange={(next) => set('hasEnclosedGarden', next)}
          />
          <TextField
            name="otherAnimals"
            label={t.carer.otherAnimals}
            value={values.otherAnimals}
            onChangeText={(text) => set('otherAnimals', text)}
            error={errors.otherAnimals}
            hint={t.carer.otherAnimalsHint}
            maxLength={limits.carerOtherAnimals}
          />
          <View style={{ gap: spacing.sm }}>
            <Text variant="label">{t.carer.days}</Text>
            <ChoiceGroup
              multiple
              accessibilityLabel={t.carer.days}
              // Monday first: the API enumeration starts on Sunday, the week here does not.
              options={options('DayOfWeek')}
              value={values.usualDays}
              onChange={(next: DayOfWeek[]) => set('usualDays', next)}
            />
          </View>
          <TextField
            name="note"
            label={t.carer.note}
            value={values.note}
            onChangeText={(text) => set('note', text)}
            error={errors.note}
            hint={t.carer.noteHint}
            maxLength={limits.carerNote}
            multiline
          />
          <View style={{ gap: spacing.sm }}>
            <SwitchRow
              label={t.carer.showOnMap}
              description={
                area
                  ? format(t.carer.showOnMapHint, { radius: formatDistance(area.radiusMeters) })
                  : t.carer.showOnMapNeedsArea
              }
              value={showOnMap}
              disabled={area === null}
              onValueChange={(next) => set('showOnMap', next)}
            />
            {area === null ? (
              <Button
                label={t.carer.openHomeArea}
                variant="secondary"
                onPress={() => router.push('/home-area')}
              />
            ) : null}
          </View>
        </>
      ) : null}
      {formError ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {formError}
        </Text>
      ) : null}
      <View style={{ gap: spacing.md }}>
        <Button label={t.carer.save} loading={save.isPending} onPress={submit} />
        {welcome ? (
          <Button label={t.welcome.skip} variant="secondary" onPress={() => router.back()} />
        ) : null}
        {exists ? (
          <Button
            label={t.carer.remove}
            variant="danger"
            loading={remove.isPending}
            onPress={confirmRemove}
          />
        ) : null}
      </View>
    </>
  );
}
