import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';

import { useDeleteHomeArea, useSetHomeArea } from '@/api/homeArea';
import { ApiError, errorMessage } from '@/api/errors';
import { useMe } from '@/api/profile';
import type { GeoPoint, HomeArea } from '@/api/types';
import { useSession } from '@/auth';
import {
  Button,
  Card,
  ErrorState,
  HomeAreaMap,
  LoadingState,
  MeetingPointPicker,
  Screen,
  Text,
  TextField,
  useScrollToFirstError,
  Banner,
} from '@/components';
import {
  homeAreaFields,
  limits,
  serverFieldErrors,
  validateHomeArea,
  type FieldErrors,
} from '@/lib/forms';
import { DEFAULT_CENTER, formatDistance } from '@/lib/geo';
import { useUserLocation } from '@/lib/location';
import { useGuardedRouter } from '@/lib/navigation';
import { reverseGeocode } from '@/lib/reverseGeocode';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * « Ma zone »: where I live, roughly. The position is sent once, when I save;
 * the server rounds it to a grid cell and answers the cell centre, which is
 * all this screen (and the app) keeps and shows: a circle and a label.
 */
export default function HomeAreaScreen() {
  const { user } = useSession();
  const me = useMe();
  const router = useGuardedRouter();
  // `?welcome=1`: the last step of the welcome. Saving, or « Plus tard », goes back to the app.
  const { welcome } = useLocalSearchParams<{ welcome?: string }>();
  const profile = me.data ?? user;
  // `null`: follow the data (the form when there is no area, the circle when there is one).
  const [editing, setEditing] = useState<boolean | null>(null);

  let body;
  if (!profile) {
    body = me.isError ? (
      <ErrorState error={me.error} onRetry={() => me.refetch()} />
    ) : (
      <LoadingState />
    );
  } else {
    const area = profile.homeArea ?? null;
    body =
      (editing ?? area === null) ? (
        <HomeAreaForm
          area={area}
          onSaved={() => (welcome ? router.back() : setEditing(false))}
          onCancel={area ? () => setEditing(false) : undefined}
          onSkip={welcome && !area ? () => router.back() : undefined}
        />
      ) : (
        <SavedArea area={area!} onEdit={() => setEditing(true)} />
      );
  }

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: t.homeArea.title }} />
      {welcome ? <Text color="textMuted">{t.welcome.areaStep}</Text> : null}
      <Text color="textMuted">{t.homeArea.intro}</Text>
      <Card>
        <Text variant="label">{t.homeArea.privacyTitle}</Text>
        {t.homeArea.privacy.map((line) => (
          <Text key={line} color="textMuted">
            {`• ${line}`}
          </Text>
        ))}
      </Card>
      {body}
    </Screen>
  );
}

/** The saved area as the server returned it: its circle, its label, and what can be done with it. */
function SavedArea({ area, onEdit }: { area: HomeArea; onEdit: () => void }) {
  const { spacing } = useTheme();
  const remove = useDeleteHomeArea();
  const [error, setError] = useState<string | null>(null);

  function confirmRemove() {
    setError(null);
    Alert.alert(t.homeArea.removeConfirmTitle, t.homeArea.removeConfirmMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.homeArea.removeConfirm,
        style: 'destructive',
        onPress: () => remove.mutate(undefined, { onError: (e) => setError(errorMessage(e)) }),
      },
    ]);
  }

  return (
    <>
      <Text variant="heading">{t.homeArea.savedTitle}</Text>
      <HomeAreaMap area={area} />
      <Text variant="subheading">{format(t.homeArea.savedLabel, { label: area.label })}</Text>
      <Text color="textMuted">
        {format(t.homeArea.circleNote, { radius: formatDistance(area.radiusMeters) })}
      </Text>
      {error ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <View style={{ gap: spacing.md }}>
        <Button label={t.homeArea.edit} variant="secondary" onPress={onEdit} />
        <Button
          label={t.homeArea.remove}
          variant="danger"
          loading={remove.isPending}
          onPress={confirmRemove}
        />
      </View>
    </>
  );
}

function HomeAreaForm({
  area,
  onSaved,
  onCancel,
  onSkip,
}: {
  area: HomeArea | null;
  onSaved: () => void;
  onCancel?: () => void;
  /** « Plus tard »: only from the welcome, where nothing is required. */
  onSkip?: () => void;
}) {
  const { spacing } = useTheme();
  const location = useUserLocation({ precise: true });
  const save = useSetHomeArea();
  const scrollToFirstError = useScrollToFirstError();
  // The point I chose on the map. Kept in memory only, until the form is left.
  const [pinned, setPinned] = useState<GeoPoint | null>(null);
  const [label, setLabel] = useState(area?.label ?? '');
  const labelEdited = useRef(false);
  // The point the last geocoder answer was for, and whether it found a commune.
  const [suggestion, setSuggestion] = useState<{ key: string; found: boolean } | null>(null);
  const [errors, setErrors] = useState<FieldErrors<(typeof homeAreaFields)[number]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  // The pin starts on the saved cell centre, else on the phone's position, else on the default
  // centre (then nothing is chosen until it is moved). Refusing the location changes nothing else.
  const known = area ? { latitude: area.latitude, longitude: area.longitude } : null;
  const point = pinned ?? known ?? location.coords ?? DEFAULT_CENTER;
  const placed = pinned !== null || known !== null || location.coords !== null;
  const suggestFrom = pinned ?? (known ? null : location.coords);
  const suggestLatitude = suggestFrom?.latitude;
  const suggestLongitude = suggestFrom?.longitude;
  const suggestKey = suggestFrom ? `${suggestLatitude},${suggestLongitude}` : null;
  const suggesting = suggestKey !== null && suggestion?.key !== suggestKey;
  const suggestionFailed =
    suggestKey !== null && suggestion?.key === suggestKey && !suggestion.found;

  // A label is proposed from the point by the phone's geocoder, unless I already typed mine.
  useEffect(() => {
    if (suggestLatitude === undefined || suggestLongitude === undefined) return;
    let current = true;
    void reverseGeocode({ latitude: suggestLatitude, longitude: suggestLongitude }).then((name) => {
      if (!current) return;
      setSuggestion({ key: `${suggestLatitude},${suggestLongitude}`, found: name !== null });
      if (name !== null && !labelEdited.current) setLabel(name);
    });
    return () => {
      current = false;
    };
  }, [suggestLatitude, suggestLongitude]);

  async function submit() {
    const found = validateHomeArea({ label, placed });
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      void scrollToFirstError(found);
      return;
    }
    try {
      await save.mutateAsync({
        latitude: point.latitude,
        longitude: point.longitude,
        label: label.trim(),
      });
      onSaved();
    } catch (error) {
      const fieldErrors = serverFieldErrors(error, homeAreaFields);
      // The point is refused: it is two fields on the wire, one on the screen.
      if (
        error instanceof ApiError &&
        Object.keys(error.fieldErrors).some((name) => /^(latitude|longitude)$/i.test(name))
      ) {
        fieldErrors.point = t.common.fieldInvalid;
      }
      setErrors(fieldErrors);
      setFormError(errorMessage(error));
      void scrollToFirstError(fieldErrors);
    }
  }

  return (
    <>
      {location.status === 'denied' || location.status === 'unavailable' ? (
        <Banner tone="info" message={t.homeArea.locationDenied} />
      ) : null}
      <MeetingPointPicker
        name="point"
        label={t.homeArea.pointLabel}
        hint={t.homeArea.pointHint}
        mapLabel={t.homeArea.mapA11y}
        value={point}
        recenterOn={pinned ? null : (known ?? location.coords)}
        onChange={(next) => {
          setPinned(next);
          setErrors((current) => ({ ...current, point: undefined }));
        }}
        error={errors.point}
      />
      <TextField
        name="label"
        label={t.homeArea.label}
        value={label}
        onChangeText={(next) => {
          labelEdited.current = true;
          setLabel(next);
          setErrors((current) => ({ ...current, label: undefined }));
        }}
        error={errors.label}
        hint={
          suggesting
            ? t.homeArea.labelSuggesting
            : suggestionFailed
              ? t.homeArea.labelUnavailable
              : t.homeArea.labelHint
        }
        maxLength={limits.homeAreaLabel}
        autoCapitalize="words"
      />
      {formError ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {formError}
        </Text>
      ) : null}
      <View style={{ gap: spacing.md }}>
        <Button label={t.homeArea.save} loading={save.isPending} onPress={submit} />
        {onCancel ? (
          <Button label={t.homeArea.cancelEdit} variant="secondary" onPress={onCancel} />
        ) : null}
        {onSkip ? <Button label={t.welcome.skip} variant="secondary" onPress={onSkip} /> : null}
      </View>
    </>
  );
}
