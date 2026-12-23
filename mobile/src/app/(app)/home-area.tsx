import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';

import { useDeleteHomeArea, useSetHomeArea } from '@/api/homeArea';
import { errorMessage } from '@/api/errors';
import { useMe } from '@/api/profile';
import type { GeoPoint, HomeArea } from '@/api/types';
import { useSession } from '@/auth';
import {
  Banner,
  BulletList,
  Button,
  Card,
  FormScreen,
  HomeAreaMap,
  MeetingPointPicker,
  SectionHeader,
  Text,
  TextField,
} from '@/components';
import { homeAreaServerErrors, limits, validateHomeArea } from '@/lib/forms';
import { DEFAULT_CENTER, formatDistance } from '@/lib/geo';
import { useFocusedRouter } from '@/lib/hooks';
import { useUserLocation } from '@/lib/location';
import { PLACE_STYLES } from '@/lib/mapKinds';
import { useGuardedRouter } from '@/lib/navigation';
import { backHeaderOptions } from '@/lib/stackHeader';
import { reverseGeocode } from '@/lib/reverseGeocode';
import { useFormSubmit } from '@/lib/useFormSubmit';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * « Ma zone »: where I live, roughly. The position is sent once, when I save;
 * the server rounds it to a grid cell and answers the cell centre, which is
 * all this screen (and the app) keeps and shows: a circle and a label.
 * A settings-like form (charter 5.4): the form when there is no area (« Enregistrer ma zone » docked),
 * the saved circle otherwise (« Modifier ma zone » docked, « Supprimer ma zone » as a soft danger
 * button, still confirmed).
 */
export default function HomeAreaScreen() {
  const { user } = useSession();
  const me = useMe();
  const router = useGuardedRouter();
  // For what follows the save: the person may have left the form in the meantime.
  const leave = useFocusedRouter();
  // `?welcome=1`: the last step of the welcome. Saving, or « Plus tard », goes back to the app.
  const { welcome } = useLocalSearchParams<{ welcome?: string }>();
  const profile = me.data ?? user;
  // `null`: follow the data (the form when there is no area, the circle when there is one).
  const [editing, setEditing] = useState<boolean | null>(null);

  if (!profile) {
    return me.isError ? (
      <FormScreen
        title={t.homeArea.title}
        onCancel={() => router.back()}
        status="error"
        error={{ error: me.error, onRetry: () => me.refetch() }}
      />
    ) : (
      <FormScreen title={t.homeArea.title} onCancel={() => router.back()} status="loading" />
    );
  }
  const area = profile.homeArea ?? null;
  const welcoming = Boolean(welcome);
  return (editing ?? area === null) ? (
    <HomeAreaForm
      area={area}
      welcome={welcoming}
      onSaved={() => (welcoming ? leave.back() : setEditing(false))}
      onCancel={area ? () => setEditing(false) : undefined}
      onSkip={welcoming && !area ? () => router.back() : undefined}
    />
  ) : (
    <SavedArea area={area!} welcome={welcoming} onEdit={() => setEditing(true)} />
  );
}

/** What the screen says first: the welcome step, the intro, and what is saved and shown. */
function Intro({ welcome }: { welcome: boolean }) {
  const { spacing } = useTheme();
  return (
    <>
      <View style={{ gap: spacing.sm }}>
        {welcome ? <Text color="textMuted">{t.welcome.areaStep}</Text> : null}
        <Text color="textMuted">{t.homeArea.intro}</Text>
      </View>
      <SectionHeader title={t.homeArea.privacyTitle} />
      <Card>
        <BulletList items={t.homeArea.privacy} color="textMuted" />
      </Card>
    </>
  );
}

/** The saved area as the server returned it: its circle, its label, and what can be done with it. */
function SavedArea({
  area,
  welcome,
  onEdit,
}: {
  area: HomeArea;
  welcome: boolean;
  onEdit: () => void;
}) {
  const theme = useTheme();
  const { spacing } = theme;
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
    // Nothing to cancel here: the back button of a page, where the form has « Annuler ».
    <FormScreen actionBar={{ primary: { label: t.homeArea.edit, onPress: onEdit } }}>
      <Stack.Screen options={backHeaderOptions({ title: t.homeArea.title, theme })} />
      <Intro welcome={welcome} />
      <SectionHeader title={t.homeArea.savedTitle} />
      <View style={{ gap: spacing.md }}>
        <HomeAreaMap area={area} />
        <Text variant="subheading">{format(t.homeArea.savedLabel, { label: area.label })}</Text>
        <Text color="textMuted">
          {format(t.homeArea.circleNote, { radius: formatDistance(area.radiusMeters) })}
        </Text>
      </View>
      {error ? (
        <View style={{ marginTop: spacing.xl }}>
          <Text color="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        </View>
      ) : null}
      <View style={{ marginTop: spacing.xl }}>
        <Button
          label={t.homeArea.remove}
          variant="dangerSoft"
          loading={remove.isPending}
          onPress={confirmRemove}
        />
      </View>
    </FormScreen>
  );
}

function HomeAreaForm({
  area,
  welcome,
  onSaved,
  onCancel,
  onSkip,
}: {
  area: HomeArea | null;
  welcome: boolean;
  onSaved: () => void;
  /** « Annuler »: back to the saved area, when there is one. */
  onCancel?: () => void;
  /** « Plus tard »: only from the welcome, where nothing is required. */
  onSkip?: () => void;
}) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const location = useUserLocation({ precise: true });
  const save = useSetHomeArea();
  // The point I chose on the map. Kept in memory only, until the form is left.
  const [pinned, setPinned] = useState<GeoPoint | null>(null);
  const [label, setLabel] = useState(area?.label ?? '');
  const labelEdited = useRef(false);
  // The point the last geocoder answer was for, and whether it found a commune.
  const [suggestion, setSuggestion] = useState<{ key: string; found: boolean } | null>(null);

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

  const { errors, formError, submitting, bridge, clearError, handleSubmit } = useFormSubmit({
    validate: validateHomeArea,
    fieldErrors: homeAreaServerErrors,
    submit: async () => {
      await save.mutateAsync({
        latitude: point.latitude,
        longitude: point.longitude,
        label: label.trim(),
      });
      onSaved();
    },
  });

  return (
    <FormScreen
      title={t.homeArea.title}
      // « Annuler » of the header goes back to the saved area when editing one, else leaves.
      onCancel={onCancel ?? (() => router.back())}
      actionBar={{
        primary: {
          label: t.homeArea.save,
          loading: submitting,
          onPress: () => handleSubmit({ label, placed }),
        },
        // « Plus tard »: only from the welcome, where nothing is required.
        secondary: onSkip ? { label: t.welcome.skip, onPress: onSkip } : undefined,
        error: formError,
      }}
    >
      {bridge}
      <Intro welcome={welcome} />
      <SectionHeader title={t.homeArea.title} />
      <View style={{ gap: spacing.md }}>
        {location.status === 'denied' || location.status === 'unavailable' ? (
          <Banner tone="info" message={t.homeArea.locationDenied} />
        ) : null}
        <MeetingPointPicker
          name="point"
          label={t.homeArea.pointLabel}
          hint={t.homeArea.pointHint}
          mapLabel={t.homeArea.mapA11y}
          kind={PLACE_STYLES.Carer}
          value={point}
          recenterOn={pinned ? null : (known ?? location.coords)}
          onChange={(next) => {
            setPinned(next);
            clearError('point');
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
            clearError('label');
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
      </View>
    </FormScreen>
  );
}
