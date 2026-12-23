import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { enumValues, type InterestTag } from '@/api/enums';
import { useMyDogs } from '@/api/dogs';
import { errorMessage } from '@/api/errors';
import type { PickedPhoto } from '@/api/photoUpload';
import { useDeleteMyPhoto } from '@/api/photos';
import { useUpdateProfile, useUploadMyPhoto } from '@/api/profile';
import { useSession } from '@/auth';
import {
  ChoiceGroup,
  FieldFrame,
  FormScreen,
  PhotoPicker,
  SectionHeader,
  SwitchRow,
  Text,
  TextField,
} from '@/components';
import {
  limits,
  profileFields,
  serverFieldErrors,
  validateProfile,
  type ProfileFormValues,
} from '@/lib/forms';
import { useFocusedRouter } from '@/lib/hooks';
import { takePendingInvitation } from '@/lib/pendingInvitation';
import { useFormSubmit } from '@/lib/useFormSubmit';
import { endWelcome } from '@/lib/welcomeNudge';
import { SigningExpiryFrame } from '@/signing';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

/** Edit my profile; `?welcome=1` adds the first-run sentence (new member). */
export default function EditProfileScreen() {
  const { welcome } = useLocalSearchParams<{ welcome?: string }>();
  return (
    // A modal sheet covers the banner of the root layout: it brings its own.
    <SigningExpiryFrame>
      <EditProfileForm welcome={Boolean(welcome)} />
    </SigningExpiryFrame>
  );
}

/**
 * The form of my profile (charter 5.2), on the form template: my photo, what I say about myself,
 * and whether the others see when I am active; « Enregistrer » is docked, with « Plus tard »
 * beside it in the welcome only.
 */
function EditProfileForm({ welcome }: { welcome: boolean }) {
  const { user } = useSession();
  const { spacing } = useTheme();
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
  const [photoError, setPhotoError] = useState<string | undefined>();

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

  const { errors, formError, submitting, bridge, clearError, setError, handleSubmit } =
    useFormSubmit({
      validate: validateProfile,
      fieldErrors: (error) => serverFieldErrors(error, profileFields),
      submit: async (current, refuse) => {
        await update.mutateAsync({
          displayName: current.displayName.trim(),
          bio: current.bio.trim(),
          interestTags: current.interestTags,
          showLastActive: current.showLastActive,
        });
        if (photo) {
          try {
            await uploadPhoto.mutateAsync(photo);
          } catch (error) {
            // The rest is saved: say which part is missing, and why next to the photo.
            setPhotoError(errorMessage(error));
            refuse(t.profile.photoSaveFailed);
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
      },
    });

  const set = <K extends keyof ProfileFormValues>(key: K, value: ProfileFormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    clearError(key);
  };

  function chooseInterests(interestTags: InterestTag[]) {
    // The API refuses a ninth tag: stop at the limit and say so, instead of failing on save.
    if (interestTags.length > limits.interestTags) {
      setError('interestTags', format(t.profile.interestsMax, { max: limits.interestTags }));
      return;
    }
    set('interestTags', interestTags);
  }

  return (
    <FormScreen
      title={t.profile.editTitle}
      onCancel={() => router.back()}
      actionBar={{
        primary: {
          label: t.common.save,
          loading: submitting,
          onPress: () => {
            setPhotoError(undefined);
            return handleSubmit(values);
          },
        },
        secondary: welcome
          ? {
              label: t.profile.later,
              onPress: () => {
                if (!goToPendingInvitation()) router.back();
              },
            }
          : undefined,
        error: formError,
      }}
    >
      {bridge}
      {welcome ? <Text color="textMuted">{t.profile.welcome}</Text> : null}
      <SectionHeader title={t.profile.photoSection} first={!welcome} />
      <PhotoPicker
        name={values.displayName || user?.displayName || ''}
        photo={user}
        picked={photo}
        onPick={(picked) => {
          setPhoto(picked);
          setPhotoError(undefined);
          clearError();
        }}
        onRemove={async () => {
          await deletePhoto.mutateAsync();
          setPhoto(null);
        }}
        error={photoError}
        disabled={submitting}
      />

      <SectionHeader title={t.profile.about} />
      <View style={{ gap: spacing.md }}>
        <TextField
          name="displayName"
          label={t.profile.displayName}
          value={values.displayName}
          onChangeText={(text) => set('displayName', text)}
          error={errors.displayName}
          maxLength={limits.displayName}
          autoCapitalize="words"
        />
        <TextField
          name="bio"
          label={t.profile.bio}
          optional
          value={values.bio}
          onChangeText={(text) => set('bio', text)}
          error={errors.bio}
          hint={t.profile.bioHint}
          maxLength={limits.bio}
          multiline
        />
        <FieldFrame
          name="interestTags"
          label={t.profile.interests}
          optional
          hint={format(t.profile.interestsHint, { max: limits.interestTags })}
          error={errors.interestTags}
        >
          <ChoiceGroup
            multiple
            accessibilityLabel={t.profile.interests}
            options={enumValues.InterestTag.map((value) => ({
              value,
              label: enumLabel('InterestTag', value),
            }))}
            value={values.interestTags}
            onChange={chooseInterests}
          />
        </FieldFrame>
      </View>

      <View style={{ marginTop: spacing.xl }}>
        <SwitchRow
          label={t.profile.showLastActive}
          description={t.profile.showLastActiveHint}
          value={values.showLastActive}
          onValueChange={(showLastActive) => set('showLastActive', showLastActive)}
        />
      </View>
    </FormScreen>
  );
}
