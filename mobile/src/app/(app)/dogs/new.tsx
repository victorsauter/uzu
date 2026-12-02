import { Stack, useLocalSearchParams } from 'expo-router';
import { Alert } from 'react-native';

import { useCompleteNewDog, useCreateDog, useMyDogs, useUploadDogPhoto } from '@/api/dogs';
import { errorMessage } from '@/api/errors';
import { Button, DogForm, EmptyState, Screen, Text } from '@/components';
import { ownedDogsCount } from '@/lib/dogMembers';
import { emptyDogForm, limits, toCreateDogRequest, toNewDogExtras } from '@/lib/forms';
import { useFocusedRouter } from '@/lib/hooks';
import { t } from '@/strings';

export default function NewDogScreen() {
  const router = useFocusedRouter();
  // `welcome=1`: « J'ai un chien » of the welcome; `welcome=both`: « Les deux », the carer profile follows.
  const { welcome } = useLocalSearchParams<{ welcome?: string }>();
  const alsoCarer = welcome === 'both';
  const createDog = useCreateDog();
  const completeDog = useCompleteNewDog();
  const uploadPhoto = useUploadDogPhoto();
  const myDogs = useMyDogs();

  // At the limit (reached through a link, or by another device): say why, no form to fill in vain.
  if (myDogs.data && ownedDogsCount(myDogs.data) >= limits.dogsMax && !createDog.isSuccess) {
    return (
      <Screen scroll={false}>
        <Stack.Screen options={{ title: t.dog.addTitle }} />
        <EmptyState
          title={t.dog.limitTitle}
          message={t.errors['dog.limit_reached']}
          action={{ label: t.common.back, onPress: () => router.back() }}
        />
      </Screen>
    );
  }

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: t.dog.addTitle }} />
      {welcome ? <Text color="textMuted">{t.dog.welcome}</Text> : null}
      <DogForm
        initial={emptyDogForm}
        submitLabel={t.dog.add}
        onSubmit={async (values, photo) => {
          const dog = await createDog.mutateAsync(toCreateDogRequest(values));
          // `POST /dogs` does not take « Il adore » nor the legal category: a second request.
          const extras = toNewDogExtras(values);
          if (extras) {
            try {
              await completeDog.mutateAsync({ id: dog.id, body: extras });
            } catch (error) {
              // The dog exists: do not block the person, tell them what is missing.
              Alert.alert(t.dog.createdDetailsFailed, errorMessage(error));
            }
          }
          if (photo) {
            try {
              await uploadPhoto.mutateAsync({ id: dog.id, photo });
            } catch (error) {
              // The dog exists: do not block the person, tell them what is missing.
              Alert.alert(t.dog.createdPhotoFailed, errorMessage(error));
            }
          }
          // « Les deux » of the welcome: the dog is added, the carer profile comes next.
          if (alsoCarer) router.replace({ pathname: '/carer-profile', params: { welcome: '1' } });
          else router.replace({ pathname: '/dogs/[id]', params: { id: dog.id } });
        }}
      />
      {welcome ? (
        <Button
          label={t.welcome.skip}
          variant="secondary"
          onPress={() => {
            if (alsoCarer) router.replace({ pathname: '/carer-profile', params: { welcome: '1' } });
            else router.back();
          }}
        />
      ) : null}
    </Screen>
  );
}
