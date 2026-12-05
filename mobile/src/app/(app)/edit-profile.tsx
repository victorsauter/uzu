import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { enumValues, type InterestTag } from '@/api/enums';
import { useMyDogs } from '@/api/dogs';
import { errorMessage } from '@/api/errors';
import type { PickedPhoto } from '@/api/photoUpload';
import { useDeleteMyPhoto } from '@/api/photos';
import { useUpdateProfile, useUploadMyPhoto } from '@/api/profile';
import { useSession } from '@/auth';
import {
  Button,
  ChoiceGroup,
  FieldAnchor,
  PhotoPicker,
  Screen,
  SwitchRow,
  Text,
  TextField,
  useScrollToFirstError,
} from '@/components';
import {
  limits,
  profileFields,
  serverFieldErrors,
  validateProfile,
  type FieldErrors,
  type ProfileFormValues,
} from '@/lib/forms';
import { useFocusedRouter } from '@/lib/hooks';
import { formHeaderOptions } from '@/lib/stackHeader';
import { takePendingInvitation } from '@/lib/pendingInvitation';
import { endWelcome } from '@/lib/welcomeNudge';
import { SigningExpiryFrame } from '@/signing';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

/** Edit my profile; `?welcome=1` adds the first-run sentence (new member). */
export default function EditProfileScreen() {
  const { welcome } = useLocalSearchParams<{ welcome?: string }>();
  const router = useFocusedRouter();
  return (
    // A modal sheet covers the banner of the root layout: it brings its own.
    <SigningExpiryFrame>
      <Screen>
        <Stack.Screen
          options={formHeaderOptions({ title: t.profile.editTitle, onCancel: () => router.back() })}
        />
        <EditProfileForm welcome={Boolean(welcome)} />
      </Screen>
    </SigningExpiryFrame>
  );
}

/** Rendered inside `Screen`, so a failed save can scroll to the first field in error. */
function EditProfileForm({ welcome }: { welcome: boolean }) {
  const { user } = useSession();
  const { spacing } = useTheme();
  const scrollToFirstError = useScrollToFirstError();
  const router = useFocusedRouter();
  const update = useUpdateProfile();
  const dogs = useMyDogs();
  const uploadPhoto = useUploadMyPhoto();
  const deletePhoto = useDeleteMyPhoto();
  const [values, setValues] = useState<ProfileFormValues>({
    // The API default name is a placeholder: start from an empty field instead.
    displayName: welcome ? '' : (user?.displayName ?? ''),
    bio: user?.bio ?? '',
    interestTags: user?.interestTags ?? [],
    showLastActive: user?.showLastActive ?? true,
  });
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [errors, setErrors] = useState<FieldErrors<keyof ProfileFormValues>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | undefined>();
  const saving = update.isPending || uploadPhoto.isPending;

  // However the welcome is left, whatever was waiting for it (an invitation link) may go on.
  useEffect(() => (welcome ? endWelcome : undefined), [welcome]);

  /**
   * An invitation link that came before the account existed goes first: accepting
   * it gives this new member a dog, so « Ajoute ton premier chien » would be
   * asked in vain. Returns false when no link is waiting.
   */
  function goToPendingInvitation(): boolean {
    const token = takePendingInvitation();
    if (!token) return false;
    router.replace({ pathname: '/invitation/[token]', params: { token } });
    return true;
  }

  async function save() {
    const found = validateProfile(values);
    setErrors(found);
    setFormError(null);
    setPhotoError(undefined);
    if (Object.keys(found).length > 0) {
      void scrollToFirstError(found);
      return;
    }

    try {
      await update.mutateAsync({
        displayName: values.displayName.trim(),
        bio: values.bio.trim(),
        interestTags: values.interestTags,
        showLastActive: values.showLastActive,
      });
    } catch (error) {
      const serverErrors = serverFieldErrors(error, profileFields);
      setErrors(serverErrors);
      setFormError(errorMessage(error));
      void scrollToFirstError(serverErrors);
      return;
    }
    if (photo) {
      try {
        await uploadPhoto.mutateAsync(photo);
      } catch (error) {
        setPhotoError(errorMessage(error));
        setFormError(t.profile.photoSaveFailed);
        return;
      }
    }
    // A member without a dog is a member like any other: the next step is a choice, not an obligation.
    if (welcome) {
      if (goToPendingInvitation()) return;
      const mine = dogs.data ?? (await dogs.refetch()).data;
      if (mine?.length === 0) {
        router.replace('/welcome');
        return;
      }
    }
    router.back();
  }

  const name = values.displayName || user?.displayName || '';
  return (
    <>
      {welcome ? <Text color="textMuted">{t.profile.welcome}</Text> : null}
      <Text variant="subheading">{t.profile.photoSection}</Text>
      <PhotoPicker
        name={name}
        photo={user}
        picked={photo}
        onPick={(picked) => {
          setPhoto(picked);
          setPhotoError(undefined);
        }}
        onRemove={async () => {
          await deletePhoto.mutateAsync();
          setPhoto(null);
        }}
        error={photoError}
        disabled={saving}
      />
      <TextField
        name="displayName"
        label={t.profile.displayName}
        value={values.displayName}
        onChangeText={(text) => {
          setValues((current) => ({ ...current, displayName: text }));
          setErrors((current) => ({ ...current, displayName: undefined }));
        }}
        error={errors.displayName}
        maxLength={limits.displayName}
        autoCapitalize="words"
      />
      <TextField
        name="bio"
        label={t.profile.bio}
        value={values.bio}
        onChangeText={(text) => {
          setValues((current) => ({ ...current, bio: text }));
          setErrors((current) => ({ ...current, bio: undefined }));
        }}
        error={errors.bio}
        hint={t.profile.bioHint}
        maxLength={limits.bio}
        multiline
      />
      <FieldAnchor name="interestTags" style={{ gap: spacing.sm }}>
        <Text variant="label">{t.profile.interests}</Text>
        <Text variant="caption" color="textMuted">
          {format(t.profile.interestsHint, { max: limits.interestTags })}
        </Text>
        <ChoiceGroup
          multiple
          accessibilityLabel={t.profile.interests}
          options={enumValues.InterestTag.map((value) => ({
            value,
            label: enumLabel('InterestTag', value),
          }))}
          value={values.interestTags}
          onChange={(interestTags: InterestTag[]) => {
            // The API refuses a ninth tag: stop at the limit and say so, instead of failing on save.
            if (interestTags.length > limits.interestTags) {
              setErrors((current) => ({
                ...current,
                interestTags: format(t.profile.interestsMax, { max: limits.interestTags }),
              }));
              return;
            }
            setValues((current) => ({ ...current, interestTags }));
            setErrors((current) => ({ ...current, interestTags: undefined }));
          }}
        />
        {errors.interestTags ? (
          <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
            {errors.interestTags}
          </Text>
        ) : null}
      </FieldAnchor>
      <SwitchRow
        label={t.profile.showLastActive}
        description={t.profile.showLastActiveHint}
        value={values.showLastActive}
        onValueChange={(showLastActive) => setValues((current) => ({ ...current, showLastActive }))}
      />
      {formError ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {formError}
        </Text>
      ) : null}
      <Button label={t.common.save} loading={saving} onPress={save} />
      {welcome ? (
        <Button
          label={t.profile.later}
          variant="tonal"
          onPress={() => {
            if (!goToPendingInvitation()) router.back();
          }}
        />
      ) : null}
    </>
  );
}
