import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { enumValues } from '@/api/enums';
import { errorMessage } from '@/api/errors';
import type { AvatarPhotoFields } from '@/api/photo';
import type { PickedPhoto } from '@/api/photoUpload';
import {
  dogFields,
  isFieldRefusal,
  limits,
  serverFieldErrors,
  validateDog,
  type DogFormValues,
  type FieldErrors,
} from '@/lib/forms';
import { enumLabel, t } from '@/strings';
import { useTheme } from '@/theme';

import { ChoiceGroup } from './Chip';
import { DateField } from './DateField';
import { FieldFrame } from './FieldShell';
import { useScrollToFirstError } from './FormScroll';
import { PhotoPicker } from './PhotoPicker';
import { SectionHeader } from './SectionHeader';
import { FormScreen } from './templates';
import { Text } from './Text';
import { TextField } from './TextField';

export interface DogFormProps {
  initial: DogFormValues;
  /** Title of the header (« Nouveau chien »). */
  title: string;
  /** « Annuler » (iOS) or the close icon (Android) at the left of the header. */
  onCancel?: () => void;
  /** The dog being edited, as the API returned it: its current photo (edit only). */
  dog?: AvatarPhotoFields | null;
  /** A sentence above the photo (the welcome of the first dog). */
  intro?: string;
  submitLabel: string;
  /** A second action docked at the left of the submit button (« Plus tard » of the welcome). */
  secondary?: { label: string; onPress: () => void };
  /** Creates or updates the dog. Throw an `ApiError` to show it on the form. */
  onSubmit: (values: DogFormValues, photo: PickedPhoto | null) => Promise<void>;
  /**
   * Deletes the dog's current photo on the server (edit only). When given, a
   * « Supprimer la photo » button shows while the dog has a photo; the picker
   * confirms first and shows the error of a failed deletion.
   */
  onRemovePhoto?: () => Promise<unknown>;
}

type ScrollToErrors = (errors: Record<string, unknown>) => Promise<void>;

/**
 * Create and edit form of a dog (charter 5.2), on the form template: a whole screen, with its
 * header, four sections and the docked submit button. Required fields are checked when the button
 * is pressed (the button is never disabled), with the errors on the fields.
 */
export function DogForm({
  initial,
  title,
  onCancel,
  dog,
  intro,
  submitLabel,
  secondary,
  onSubmit,
  onRemovePhoto,
}: DogFormProps) {
  const { spacing } = useTheme();
  const [values, setValues] = useState(initial);
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [errors, setErrors] = useState<FieldErrors<keyof DogFormValues>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // The scroll to a field in error is provided inside the screen (`ScrollBridge`), the submit is outside.
  const scrollToFirstError = useRef<ScrollToErrors>(async () => {});
  const setScrollToErrors = useCallback((scroll: ScrollToErrors) => {
    scrollToFirstError.current = scroll;
  }, []);

  const set = <K extends keyof DogFormValues>(key: K, value: DogFormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  async function submit() {
    const found = validateDog(values);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      void scrollToFirstError.current(found);
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit(values, photo);
    } catch (error) {
      const serverErrors = serverFieldErrors(error, dogFields);
      setErrors(serverErrors);
      setFormError(isFieldRefusal(error) ? null : errorMessage(error));
      void scrollToFirstError.current(serverErrors);
    } finally {
      setSubmitting(false);
    }
  }

  const options = <
    E extends 'DogSize' | 'Sociability' | 'Reactivity' | 'LeashHabit' | 'DogLegalCategory',
  >(
    name: E,
  ) =>
    enumValues[name].map((value) => ({
      value: value as string,
      label: enumLabel(name, value as never),
    }));

  const section = { gap: spacing.md } as const;

  return (
    <FormScreen
      title={title}
      onCancel={onCancel}
      actionBar={{
        primary: { label: submitLabel, loading: submitting, onPress: submit },
        secondary: secondary
          ? { label: secondary.label, onPress: secondary.onPress, disabled: submitting }
          : undefined,
      }}
    >
      <ScrollBridge onReady={setScrollToErrors} />
      {intro ? <Text color="textMuted">{intro}</Text> : null}
      <View style={{ marginTop: spacing.md }}>
        <PhotoPicker
          name={values.name}
          placeholderIcon="paw"
          photo={dog}
          picked={photo}
          onPick={setPhoto}
          onRemove={
            onRemovePhoto
              ? async () => {
                  await onRemovePhoto();
                  // A photo chosen but not saved yet is dropped with the old one.
                  setPhoto(null);
                }
              : undefined
          }
          disabled={submitting}
        />
      </View>

      <SectionHeader title={t.dog.sectionIdentity} />
      <View style={section}>
        <TextField
          name="name"
          label={t.dog.name}
          value={values.name}
          onChangeText={(text) => set('name', text)}
          error={errors.name}
          maxLength={limits.dogName}
          autoCapitalize="words"
          returnKeyType="next"
        />
        <DateField
          name="birthDate"
          label={t.dog.birthDate}
          optional
          value={values.birthDate}
          onChange={(date) => set('birthDate', date)}
          maximumDate={new Date()}
          pickLabel={t.dog.birthDatePick}
          clearLabel={t.dog.birthDateClear}
          error={errors.birthDate}
        />
        <TextField
          name="breed"
          label={t.dog.breed}
          optional
          value={values.breed}
          onChangeText={(text) => set('breed', text)}
          error={errors.breed}
          placeholder={t.dog.breedPlaceholder}
          maxLength={limits.dogBreed}
        />
        <TextField
          name="description"
          label={t.dog.description}
          optional
          value={values.description}
          onChangeText={(text) => set('description', text)}
          error={errors.description}
          placeholder={t.dog.descriptionPlaceholder}
          maxLength={limits.dogDescription}
          multiline
        />
      </View>

      <SectionHeader title={t.dog.characterTitle} />
      <View style={section}>
        {(
          [
            ['size', t.dog.size, 'DogSize'],
            ['sociability', t.dog.sociability, 'Sociability'],
            ['reactivity', t.dog.reactivity, 'Reactivity'],
            ['leashHabit', t.dog.leashHabit, 'LeashHabit'],
          ] as const
        ).map(([key, label, enumName]) => (
          <FieldFrame key={key} name={key} label={label} error={errors[key]}>
            <ChoiceGroup
              accessibilityLabel={label}
              options={options(enumName)}
              value={values[key]}
              onChange={(value) => set(key, value as never)}
            />
          </FieldFrame>
        ))}
      </View>

      <SectionHeader title={t.dog.favoritesTitle} />
      <View style={section}>
        {(
          [
            ['favoriteToy', t.dog.favoriteToy, t.dog.favoriteToyPlaceholder],
            ['favoriteTreat', t.dog.favoriteTreat, t.dog.favoriteTreatPlaceholder],
            ['favoriteTerrain', t.dog.favoriteTerrain, t.dog.favoriteTerrainPlaceholder],
          ] as const
        ).map(([key, label, placeholder]) => (
          <TextField
            key={key}
            name={key}
            label={label}
            optional
            value={values[key]}
            onChangeText={(text) => set(key, text)}
            error={errors[key]}
            placeholder={placeholder}
            maxLength={limits.dogFavorite}
          />
        ))}
      </View>

      <SectionHeader title={t.dog.sectionLegal} />
      <FieldFrame
        name="legalCategory"
        label={t.dog.legalCategory}
        optional
        hint={t.dog.legalCategoryHint}
        error={errors.legalCategory}
      >
        <ChoiceGroup
          accessibilityLabel={t.dog.legalCategory}
          options={options('DogLegalCategory')}
          value={values.legalCategory}
          onChange={(value) => set('legalCategory', value as DogFormValues['legalCategory'])}
        />
      </FieldFrame>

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
