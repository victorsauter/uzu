import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import type { DogMember } from '@/api/types';
import { testDog, testUser } from '@/test/fixtures';
import { renderWithTheme } from '@/test/render';
import { lightTheme } from '@/theme';

import { DogCard, DogTile } from '..';

const human = (id: string, displayName: string): DogMember => ({
  user: { id, displayName, photoUrl: null, photoThumbnailUrl: null, photoPlaceholder: null },
  role: 'Owner',
  isPrimary: false,
});
const me = human(testUser.id, testUser.displayName);
const camille = human('c', 'Camille');
const lea = human('l', 'Léa');
const marc = human('m', 'Marc');

const dogWith = (...members: DogMember[]) => ({ ...testDog, members });

describe('DogCard', () => {
  it('shows no « aussi avec » line when the profile’s human is the only one', async () => {
    await renderWithTheme(<DogCard dog={dogWith(me)} profileUserId={testUser.id} />);
    expect(screen.getByText('Biscotte')).toBeTruthy();
    expect(screen.queryByText(/aussi avec/)).toBeNull();
    expect(screen.queryByTestId('dog-also-with')).toBeNull();
  });

  it('shows no line without a profile’s human', async () => {
    await renderWithTheme(<DogCard dog={dogWith(me, camille)} />);
    expect(screen.queryByText(/aussi avec/)).toBeNull();
  });

  it('names the other human, with a small picture', async () => {
    await renderWithTheme(<DogCard dog={dogWith(me, camille)} profileUserId={testUser.id} />);
    expect(screen.getByText('aussi avec Camille')).toBeTruthy();
    expect(screen.getByLabelText('Photo de Camille')).toBeTruthy();
  });

  it('names two other humans', async () => {
    await renderWithTheme(<DogCard dog={dogWith(me, camille, lea)} profileUserId={testUser.id} />);
    expect(screen.getByText('aussi avec Camille et Léa')).toBeTruthy();
  });

  it('counts the rest past two', async () => {
    await renderWithTheme(
      <DogCard dog={dogWith(me, camille, lea, marc)} profileUserId={testUser.id} />,
    );
    expect(screen.getByText('aussi avec Camille et 2 autres')).toBeTruthy();
  });

  it('says it in the accessible label and stays pressable', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <DogCard dog={dogWith(me, camille)} profileUserId={testUser.id} onPress={onPress} />,
    );
    await fireEvent.press(screen.getByLabelText(/^Biscotte, .*, aussi avec Camille$/));
    expect(onPress).toHaveBeenCalled();
  });

  it('shows « Catégorie 1 · muselière » for a category 1 or 2 dog, nothing otherwise', async () => {
    await renderWithTheme(<DogCard dog={{ ...dogWith(me), legalCategory: 'Category1' }} />);
    expect(screen.getByText('Catégorie 1 · muselière')).toBeTruthy();
  });

  it('shows no category badge for a dog without a category', async () => {
    await renderWithTheme(<DogCard dog={dogWith(me)} />);
    expect(screen.queryByText(/muselière/)).toBeNull();
  });
});

describe('DogTile (mock-up M-Profil)', () => {
  it('centres the picture, the name in the display role and the breed and size on two lines', async () => {
    await renderWithTheme(<DogTile dog={testDog} />);
    expect(screen.getByText('Biscotte')).toBeTruthy();
    expect(screen.getByText('Border collie\nMoyen')).toBeTruthy();
    // Not the row's « Moyen · À l'aise » line.
    expect(screen.queryByText(/À l’aise/)).toBeNull();
  });

  it('is a surface tile of radius 12, padding 12 and 8, that fills its cell', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<DogTile dog={testDog} onPress={onPress} />);
    const tile = screen.getByRole('button', { name: 'Biscotte, Border collie, Moyen' });
    const style = StyleSheet.flatten(tile.props.style as never) as Record<string, unknown>;
    expect(style).toMatchObject({
      flex: 1,
      alignItems: 'center',
      borderRadius: lightTheme.radii.md,
      paddingVertical: 12,
      paddingHorizontal: 8,
      backgroundColor: lightTheme.colors.surface,
    });
    await fireEvent.press(tile);
    expect(onPress).toHaveBeenCalled();
  });

  it('shows only the size when the breed is unknown', async () => {
    await renderWithTheme(<DogTile dog={{ ...testDog, breed: null }} />);
    expect(screen.getByText('Moyen')).toBeTruthy();
  });

  it('keeps « aussi avec … » and « Gardien régulier » under the size when they apply', async () => {
    await renderWithTheme(
      <DogTile
        dog={{ ...dogWith(me, camille), myRole: 'Carer' }}
        profileUserId={testUser.id}
        showMyRole
      />,
    );
    expect(screen.getByText('aussi avec Camille')).toBeTruthy();
    expect(screen.getByText('Gardien régulier')).toBeTruthy();
  });
});
