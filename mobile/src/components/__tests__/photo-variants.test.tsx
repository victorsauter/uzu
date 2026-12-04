import { screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { photoUri } from '@/api/photo';
import type { Photo } from '@/api/types';
import { renderWithTheme } from '@/test/render';

import { Avatar, PhotoGrid, PhotoPicker, PhotoViewer, ProfileHeader, RemoteImage } from '..';

const metrics = {
  frame: { x: 0, y: 0, width: 400, height: 800 },
  insets: { top: 50, left: 0, right: 0, bottom: 30 },
};
const renderInSafeArea = (ui: ReactElement) =>
  renderWithTheme(<SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>);

const sourceOf = (testIDOrLabel: string, byLabel = false) => {
  const image = byLabel ? screen.getByLabelText(testIDOrLabel) : screen.getByTestId(testIDOrLabel);
  return image.props.source as { uri: string } | null;
};

const member = {
  photoUrl: '/photos/a.jpg',
  photoThumbnailUrl: '/photos/a-256.webp',
  photoPlaceholder: 'AVATARHASH',
  coverUrl: '/photos/c.jpg',
  coverThumbnailUrl: '/photos/c-828.webp',
  coverPlaceholder: 'COVERHASH',
};
/** What an API that is not updated sends: the original URLs only. */
const oldMember = { photoUrl: '/photos/a.jpg', coverUrl: '/photos/c.jpg' };

describe('RemoteImage placeholder', () => {
  it('fills the box the way the photo does', async () => {
    await renderWithTheme(
      <RemoteImage
        uri="http://api.test/a.jpg"
        placeholder={{ thumbhash: 'HASH' }}
        fit="contain"
        testID="photo"
      />,
    );

    expect(screen.getByTestId('photo').props.placeholder).toEqual({ thumbhash: 'HASH' });
    expect(screen.getByTestId('photo').props.placeholderContentFit).toBe('contain');
  });

  it('covers by default, like the photo', async () => {
    await renderWithTheme(
      <RemoteImage
        uri="http://api.test/a.jpg"
        placeholder={{ thumbhash: 'HASH' }}
        testID="photo"
      />,
    );

    expect(screen.getByTestId('photo').props.placeholderContentFit).toBe('cover');
  });
});

describe('Avatar variants', () => {
  const label = 'Photo de Marie Schmitt';

  it('requests the 256 px variant and passes the ThumbHash', async () => {
    await renderWithTheme(<Avatar name="Marie Schmitt" photo={member} />);

    const image = screen.getByLabelText(label);
    expect(image.props.source.uri).toBe(photoUri('/photos/a-256.webp'));
    expect(image.props.placeholder).toEqual({ thumbhash: 'AVATARHASH' });
  });

  it('falls back to the original, without a preview, when the variants are null', async () => {
    await renderWithTheme(
      <Avatar
        name="Marie Schmitt"
        photo={{ ...member, photoThumbnailUrl: null, photoPlaceholder: null }}
      />,
    );

    const image = screen.getByLabelText(label);
    expect(image.props.source.uri).toBe(photoUri('/photos/a.jpg'));
    expect(image.props.placeholder).toBeUndefined();
  });

  it('behaves as before with an API that does not send the new fields', async () => {
    await renderWithTheme(<Avatar name="Marie Schmitt" photo={oldMember} />);

    const image = screen.getByLabelText(label);
    expect(image.props.source.uri).toBe(photoUri('/photos/a.jpg'));
    expect(image.props.placeholder).toBeUndefined();
  });

  it('shows the initials without a photo', async () => {
    await renderWithTheme(<Avatar name="Marie Schmitt" photo={{ photoUrl: null }} />);

    expect(screen.getByText('MS')).toBeTruthy();
  });
});

describe('ProfileHeader variants', () => {
  it('requests the cover and avatar variants with their previews', async () => {
    await renderWithTheme(<ProfileHeader name="Marie Schmitt" photo={member} cover={member} />);

    const cover = screen.getByLabelText('Photo de couverture de Marie Schmitt');
    expect(cover.props.source.uri).toBe(photoUri('/photos/c-828.webp'));
    expect(cover.props.placeholder).toEqual({ thumbhash: 'COVERHASH' });
    const avatar = screen.getByLabelText('Photo de Marie Schmitt');
    expect(avatar.props.source.uri).toBe(photoUri('/photos/a-256.webp'));
    expect(avatar.props.placeholder).toEqual({ thumbhash: 'AVATARHASH' });
  });

  it('keeps the originals with an API that does not send the new fields', async () => {
    await renderWithTheme(
      <ProfileHeader name="Marie Schmitt" photo={oldMember} cover={oldMember} />,
    );

    expect(screen.getByLabelText('Photo de couverture de Marie Schmitt').props.source.uri).toBe(
      photoUri('/photos/c.jpg'),
    );
    expect(screen.getByLabelText('Photo de Marie Schmitt').props.source.uri).toBe(
      photoUri('/photos/a.jpg'),
    );
  });
});

describe('PhotoPicker variants', () => {
  const none = { picked: null, onPick: jest.fn() };

  it('previews the avatar with its variant and the cover with its own', async () => {
    await renderWithTheme(<PhotoPicker name="Marie Schmitt" photo={member} {...none} />);
    expect(screen.getByLabelText('Photo de Marie Schmitt').props.source.uri).toBe(
      photoUri('/photos/a-256.webp'),
    );
    expect(screen.getByLabelText('Photo de Marie Schmitt').props.placeholder).toEqual({
      thumbhash: 'AVATARHASH',
    });

    await renderWithTheme(
      <PhotoPicker variant="cover" name="La couverture" photo={member} {...none} />,
    );
    const cover = screen.getByLabelText('La couverture');
    expect(cover.props.source.uri).toBe(photoUri('/photos/c-828.webp'));
    expect(cover.props.placeholder).toEqual({ thumbhash: 'COVERHASH' });
  });

  it('shows a photo just picked as it is, without a preview', async () => {
    const picked = { uri: 'file:///var/mobile/picked.jpg', name: 'p.jpg', type: 'image/jpeg' };
    await renderWithTheme(
      <PhotoPicker
        variant="cover"
        name="La couverture"
        photo={member}
        picked={picked}
        onPick={jest.fn()}
      />,
    );

    const cover = screen.getByLabelText('La couverture');
    expect(cover.props.source.uri).toBe('file:///var/mobile/picked.jpg');
    expect(cover.props.placeholder).toBeUndefined();
  });
});

const photo = (n: number, extra: Partial<Photo> = {}): Photo => ({
  id: `photo-${n}`,
  url: `/photos/original-${n}.jpg`,
  thumbnailUrl: `/photos/thumb-${n}.jpg`,
  smallThumbnailUrl: `/photos/small-${n}.webp`,
  placeholder: `HASH${n}`,
  width: 2048,
  height: 1536,
  ...extra,
});

describe('PhotoGrid and PhotoViewer variants', () => {
  it('draws the grid with the 384 px variant and the ThumbHash of each photo', async () => {
    await renderInSafeArea(<PhotoGrid photos={[photo(1), photo(2)]} />);

    const tiles = screen.getAllByTestId('photo-thumbnail');
    expect(tiles.map((tile) => tile.props.source.uri)).toEqual([
      photoUri('/photos/small-1.webp'),
      photoUri('/photos/small-2.webp'),
    ]);
    expect(tiles.map((tile) => tile.props.placeholder)).toEqual([
      { thumbhash: 'HASH1' },
      { thumbhash: 'HASH2' },
    ]);
  });

  it('falls back to the 640 px thumbnail, without a preview, for older photos and older APIs', async () => {
    const older = photo(1, { smallThumbnailUrl: null, placeholder: null });
    const { smallThumbnailUrl: _small, placeholder: _hash, ...absent } = photo(2);
    await renderInSafeArea(<PhotoGrid photos={[older, absent as Photo]} />);

    const tiles = screen.getAllByTestId('photo-thumbnail');
    expect(tiles.map((tile) => tile.props.source.uri)).toEqual([
      photoUri('/photos/thumb-1.jpg'),
      photoUri('/photos/thumb-2.jpg'),
    ]);
    expect(tiles.every((tile) => tile.props.placeholder === undefined)).toBe(true);
  });

  it('opens the original in the viewer, behind the ThumbHash of the photo', async () => {
    await renderInSafeArea(<PhotoViewer photos={[photo(1)]} visible onClose={jest.fn()} />);

    expect(sourceOf('photo-original')?.uri).toBe(photoUri('/photos/original-1.jpg'));
    expect(screen.getByTestId('photo-original').props.placeholder).toEqual({
      thumbhash: 'HASH1',
    });
  });
});
