import {
  avatarSource,
  cardPhotoSource,
  coverSource,
  fullPhotoSource,
  gridPhotoSource,
  photoUri,
  type CoverPhotoFields,
} from '../photo';

const abs = (path: string) => photoUri(path);

describe('avatarSource', () => {
  it('takes the 256 px variant and its ThumbHash', () => {
    expect(
      avatarSource({
        photoUrl: '/photos/a.jpg',
        photoThumbnailUrl: '/photos/a-256.webp',
        photoPlaceholder: 'hash',
      }),
    ).toEqual({ uri: abs('/photos/a-256.webp'), placeholder: { thumbhash: 'hash' } });
  });

  it('falls back to the original when the variant is null, missing or empty', () => {
    const original = { uri: abs('/photos/a.jpg'), placeholder: undefined };
    expect(
      avatarSource({ photoUrl: '/photos/a.jpg', photoThumbnailUrl: null, photoPlaceholder: null }),
    ).toEqual(original);
    // An API that is not updated does not send the fields at all.
    expect(avatarSource({ photoUrl: '/photos/a.jpg' })).toEqual(original);
    expect(avatarSource({ photoUrl: '/photos/a.jpg', photoThumbnailUrl: '' })).toEqual(original);
  });

  it('keeps a preview even when only the variant is missing', () => {
    expect(avatarSource({ photoUrl: '/photos/a.jpg', photoPlaceholder: 'hash' })).toEqual({
      uri: abs('/photos/a.jpg'),
      placeholder: { thumbhash: 'hash' },
    });
  });

  it('has nothing to draw without a photo', () => {
    const none = { uri: undefined, placeholder: undefined };
    expect(avatarSource(null)).toEqual(none);
    expect(avatarSource(undefined)).toEqual(none);
    expect(avatarSource({ photoUrl: null })).toEqual(none);
    expect(avatarSource({})).toEqual(none);
  });

  it('leaves a photo picked on the device as it is', () => {
    expect(avatarSource({ photoUrl: 'file:///var/mobile/picked.jpg' }).uri).toBe(
      'file:///var/mobile/picked.jpg',
    );
  });
});

describe('coverSource', () => {
  it('takes the 828 px variant, else the original', () => {
    expect(
      coverSource({
        coverUrl: '/photos/c.jpg',
        coverThumbnailUrl: '/photos/c-828.webp',
        coverPlaceholder: 'hash',
      }),
    ).toEqual({ uri: abs('/photos/c-828.webp'), placeholder: { thumbhash: 'hash' } });
    expect(coverSource({ coverUrl: '/photos/c.jpg', coverThumbnailUrl: null })).toEqual({
      uri: abs('/photos/c.jpg'),
      placeholder: undefined,
    });
    expect(coverSource({ coverUrl: '/photos/c.jpg' }).uri).toBe(abs('/photos/c.jpg'));
    expect(coverSource({ coverUrl: null })).toEqual({ uri: undefined, placeholder: undefined });
    expect(coverSource(undefined).uri).toBeUndefined();
  });

  it('does not take the avatar of the same member for the cover', () => {
    const member = { photoUrl: '/photos/a.jpg', photoThumbnailUrl: '/photos/a-256.webp' };
    expect(coverSource(member as CoverPhotoFields)).toEqual({
      uri: undefined,
      placeholder: undefined,
    });
  });
});

const photo = {
  url: '/photos/o.jpg',
  thumbnailUrl: '/photos/t-640.webp',
  smallThumbnailUrl: '/photos/t-384.webp',
  placeholder: 'hash',
};

describe('gridPhotoSource', () => {
  it('takes the 384 px variant, else the 640 px thumbnail', () => {
    expect(gridPhotoSource(photo)).toEqual({
      uri: abs('/photos/t-384.webp'),
      placeholder: { thumbhash: 'hash' },
    });
    expect(gridPhotoSource({ ...photo, smallThumbnailUrl: null, placeholder: null })).toEqual({
      uri: abs('/photos/t-640.webp'),
      placeholder: undefined,
    });
    const { smallThumbnailUrl: _small, placeholder: _hash, ...old } = photo;
    expect(gridPhotoSource(old)).toEqual({
      uri: abs('/photos/t-640.webp'),
      placeholder: undefined,
    });
  });

  it('never falls back to the original', () => {
    expect(gridPhotoSource({ url: '/photos/o.jpg' }).uri).toBeUndefined();
    expect(gridPhotoSource(null).uri).toBeUndefined();
  });
});

describe('cardPhotoSource and fullPhotoSource', () => {
  it('keep the 640 px thumbnail for cards and the original for the viewer', () => {
    expect(cardPhotoSource(photo)).toEqual({
      uri: abs('/photos/t-640.webp'),
      placeholder: { thumbhash: 'hash' },
    });
    expect(fullPhotoSource(photo)).toEqual({
      uri: abs('/photos/o.jpg'),
      placeholder: { thumbhash: 'hash' },
    });
  });

  it('draw no preview when there is no hash', () => {
    expect(cardPhotoSource({ ...photo, placeholder: null }).placeholder).toBeUndefined();
    expect(fullPhotoSource({ url: '/photos/o.jpg' }).placeholder).toBeUndefined();
  });
});
