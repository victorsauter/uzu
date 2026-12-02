import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { CameraPermissionError, MAX_PHOTO_SIDE, pickPhoto, pickPhotos } from '../photoPicker';

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
}));

const mockResize = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: jest.fn(() => ({
      resize: mockResize,
      renderAsync: async () => ({
        saveAsync: async () => ({ uri: 'file:///cache/out.jpg' }),
      }),
    })),
  },
}));

const asset = (n: number, width = 800, height = 600) => ({
  uri: `file:///library/${n}.heic`,
  width,
  height,
});

const library = jest.mocked(ImagePicker.launchImageLibraryAsync);

beforeEach(() => {
  jest.clearAllMocks();
});

describe('pickPhotos (bounded multiple selection)', () => {
  it('asks the system picker for at most the limit passed', async () => {
    library.mockResolvedValue({ canceled: false, assets: [asset(1)] } as never);
    await pickPhotos(4);

    expect(library).toHaveBeenCalledWith(
      expect.objectContaining({ allowsMultipleSelection: true, selectionLimit: 4 }),
    );
  });

  it('stops at the limit even when the picker returns more photos', async () => {
    library.mockResolvedValue({
      canceled: false,
      assets: [asset(1), asset(2), asset(3), asset(4), asset(5)],
    } as never);

    const photos = await pickPhotos(3);

    expect(photos).toHaveLength(3);
    // Each one is resized and re-encoded as JPEG, like a single photo.
    expect(photos[0]).toEqual({
      uri: 'file:///cache/out.jpg',
      name: 'photo.jpg',
      type: 'image/jpeg',
    });
    expect(ImageManipulator.ImageManipulator.manipulate).toHaveBeenCalledTimes(3);
    expect(ImageManipulator.ImageManipulator.manipulate).toHaveBeenLastCalledWith(
      'file:///library/3.heic',
    );
  });

  it('keeps every photo below the limit', async () => {
    library.mockResolvedValue({ canceled: false, assets: [asset(1), asset(2)] } as never);
    expect(await pickPhotos(20)).toHaveLength(2);
  });

  it('does not open the picker when nothing more may be added', async () => {
    expect(await pickPhotos(0)).toEqual([]);
    expect(await pickPhotos(-2)).toEqual([]);
    expect(await pickPhotos(Number.NaN)).toEqual([]);
    expect(library).not.toHaveBeenCalled();
  });

  it('returns nothing when the person cancels', async () => {
    library.mockResolvedValue({ canceled: true, assets: null } as never);
    expect(await pickPhotos(5)).toEqual([]);
  });

  it('does not crop: the photos keep their proportions', async () => {
    library.mockResolvedValue({ canceled: false, assets: [asset(1)] } as never);
    await pickPhotos(5);
    expect(library.mock.calls[0]![0]).not.toHaveProperty('allowsEditing', true);
  });
});

describe('pickPhoto', () => {
  it('crops to a square by default', async () => {
    library.mockResolvedValue({ canceled: false, assets: [asset(1)] } as never);
    await pickPhoto('library');
    expect(library).toHaveBeenCalledWith(
      expect.objectContaining({ allowsEditing: true, aspect: [1, 1] }),
    );
  });

  it('crops to the ratio asked for (a cover)', async () => {
    library.mockResolvedValue({ canceled: false, assets: [asset(1)] } as never);
    await pickPhoto('library', { aspect: [16, 9] });
    expect(library).toHaveBeenCalledWith(
      expect.objectContaining({ allowsEditing: true, aspect: [16, 9] }),
    );
  });

  it('skips the cropping step with a null ratio', async () => {
    library.mockResolvedValue({ canceled: false, assets: [asset(1)] } as never);
    await pickPhoto('library', { aspect: null });
    const options = library.mock.calls[0]![0]!;
    expect(options.allowsEditing).toBe(false);
    expect(options).not.toHaveProperty('aspect');
  });

  it('shrinks a large photo to the longest side allowed', async () => {
    library.mockResolvedValue({
      canceled: false,
      assets: [asset(1, 4000, 3000)],
    } as never);
    await pickPhoto('library');
    expect(mockResize).toHaveBeenCalledWith({ width: MAX_PHOTO_SIDE });
  });

  it('refuses the camera without permission', async () => {
    jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue({
      granted: false,
    } as never);
    await expect(pickPhoto('camera')).rejects.toBeInstanceOf(CameraPermissionError);
  });

  it('returns null when the person cancels', async () => {
    library.mockResolvedValue({ canceled: true, assets: null } as never);
    expect(await pickPhoto('library')).toBeNull();
  });
});
