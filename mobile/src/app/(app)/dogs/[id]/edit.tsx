import { useLocalSearchParams } from 'expo-router';
import { Alert } from 'react-native';

import { useDog, useUpdateDog, useUploadDogPhoto } from '@/api/dogs';
import { errorMessage } from '@/api/errors';
import { useDeleteDogPhoto } from '@/api/photos';
import type { PickedPhoto } from '@/api/photoUpload';
import { useRefusedAtOpening } from '@/api/refusals';
import { DogForm, FormScreen } from '@/components';
import { dogRights } from '@/lib/dogMembers';
import { dogFormFrom, toUpdateDogRequest } from '@/lib/forms';
import { useFocusedRouter } from '@/lib/hooks';
import { t } from '@/strings';

export default function EditDogScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useFocusedRouter();
  const dog = useDog(id);
  const refused = useRefusedAtOpening(dog);
  const updateDog = useUpdateDog(id);
  const uploadPhoto = useUploadDogPhoto();
  const deletePhoto = useDeleteDogPhoto();

  /**
   * The dog is already saved when the photo fails: never leave the person on
   * a form whose error suggests nothing was saved. Offer to resend or to leave.
   */
  async function sendPhoto(photo: PickedPhoto) {
    try {
      await uploadPhoto.mutateAsync({ id, photo });
      router.back();
    } catch (error) {
      Alert.alert(t.dog.updatedPhotoFailed, errorMessage(error), [
        { text: t.dog.photoLater, style: 'cancel', onPress: () => router.back() },
        { text: t.dog.photoRetry, onPress: () => void sendPhoto(photo) },
      ]);
    }
  }

  if (dog.isPending) {
    return <FormScreen title={t.dog.editTitle} onCancel={() => router.back()} status="loading" />;
  }
  // The error only when there is nothing to edit (never read, or gone when the form opens): a dog read
  // again under the form (a refused save does it) may fail, and what was typed stays.
  if (dog.isLoadingError || refused || !dogRights(dog.data.myRole).canEdit) {
    return (
      <FormScreen
        title={t.dog.editTitle}
        onCancel={() => router.back()}
        status="error"
        error={
          dog.isLoadingError || refused
            ? {
                error: dog.error,
                notFoundTitle: t.dog.notFoundTitle,
                onRetry: () => dog.refetch(),
              }
            : { message: t.errors['dog.forbidden'] }
        }
      />
    );
  }
  return (
    <DogForm
      key={dog.data.id}
      title={t.dog.editTitle}
      onCancel={() => router.back()}
      initial={dogFormFrom(dog.data)}
      dog={dog.data}
      onRemovePhoto={() => deletePhoto.mutateAsync(id)}
      submitLabel={t.common.save}
      onSubmit={async (values, photo) => {
        await updateDog.mutateAsync(toUpdateDogRequest(values));
        if (photo) await sendPhoto(photo);
        else router.back();
      }}
    />
  );
}
