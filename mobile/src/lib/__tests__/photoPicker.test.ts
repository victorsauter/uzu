import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import {
  CameraPermissionError,
  MAX_PHOTO_SIDE,
  centeredCrop,
  pickPhoto,
  pickPhotos,
} from '../photoPicker';

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
}));

const mockResize = jest.fn();
const mockCrop = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: jest.fn(() => ({
      resize: mockResize,
      crop: mockCrop,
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

  it('crops to the ratio asked for (a cover) with the system editor on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    library.mockResolvedValue({ canceled: false, assets: [asset(1)] } as never);
    await pickPhoto('library', { aspect: [16, 9] });
    expect(library).toHaveBeenCalledWith(
      expect.objectContaining({ allowsEditing: true, aspect: [16, 9] }),
    );
    expect(mockCrop).not.toHaveBeenCalled();
  });

  describe('a 16:9 cover on iOS, where the system crop frame is always square', () => {
    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', 'ios');
    });

    it('does not open the square editor, and crops a landscape photo to 16:9 around its centre', async () => {
      library.mockResolvedValue({
        canceled: false,
        assets: [asset(1, 1600, 1200)],
      } as never);
      const photo = await pickPhoto('library', { aspect: [16, 9] });

      const options = library.mock.calls[0]![0]!;
      expect(options.allowsEditing).toBe(false);
      expect(options).not.toHaveProperty('aspect');
      expect(mockCrop).toHaveBeenCalledWith({ originX: 0, originY: 150, width: 1600, height: 900 });
      expect(photo).toEqual({
        uri: 'file:///cache/out.jpg',
        name: 'photo.jpg',
        type: 'image/jpeg',
      });
    });

    it('does the same for a photo taken with the camera', async () => {
      jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue({
        granted: true,
      } as never);
      jest
        .mocked(ImagePicker.launchCameraAsync)
        .mockResolvedValue({ canceled: false, assets: [asset(1, 1200, 1600)] } as never);
      await pickPhoto('camera', { aspect: [16, 9] });

      expect(ImagePicker.launchCameraAsync).toHaveBeenCalledWith(
        expect.objectContaining({ allowsEditing: false }),
      );
      expect(mockCrop).toHaveBeenCalledWith({ originX: 0, originY: 462, width: 1200, height: 675 });
    });

    it('resizes after the crop, from the cropped size', async () => {
      library.mockResolvedValue({
        canceled: false,
        assets: [asset(1, 4000, 3000)],
      } as never);
      await pickPhoto('library', { aspect: [16, 9] });

      expect(mockCrop).toHaveBeenCalledWith({
        originX: 0,
        originY: 375,
        width: 4000,
        height: 2250,
      });
      expect(mockResize).toHaveBeenCalledWith({ width: MAX_PHOTO_SIDE });
      expect(mockCrop.mock.invocationCallOrder[0]).toBeLessThan(
        mockResize.mock.invocationCallOrder[0]!,
      );
    });

    it('still uses the system editor for a square photo, and none for a null ratio', async () => {
      library.mockResolvedValue({ canceled: false, assets: [asset(1)] } as never);
      await pickPhoto('library');
      expect(library).toHaveBeenLastCalledWith(
        expect.objectContaining({ allowsEditing: true, aspect: [1, 1] }),
      );
      await pickPhoto('library', { aspect: null });
      expect(library.mock.calls.at(-1)![0]!.allowsEditing).toBe(false);
      expect(mockCrop).not.toHaveBeenCalled();
    });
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

describe('centeredCrop (16:9)', () => {
  const ratio = 16 / 9;

  it('cuts the top and bottom of a 4:3 photo, and the sides of one wider than 16:9', () => {
    expect(centeredCrop(4000, 3000, ratio)).toEqual({
      originX: 0,
      originY: 375,
      width: 4000,
      height: 2250,
    });
    expect(centeredCrop(3000, 1000, ratio)).toEqual({
      originX: 611,
      originY: 0,
      width: 1778,
      height: 1000,
    });
  });

  it('keeps a band of the middle of a portrait photo', () => {
    expect(centeredCrop(3000, 4000, ratio)).toEqual({
      originX: 0,
      originY: 1156,
      width: 3000,
      height: 1688,
    });
  });

  it('keeps a photo that is already 16:9 whole', () => {
    expect(centeredCrop(1920, 1080, ratio)).toEqual({
      originX: 0,
      originY: 0,
      width: 1920,
      height: 1080,
    });
  });

  it('never goes outside the photo, whatever its size', () => {
    for (const [width, height] of [
      [1, 1],
      [17, 9],
      [1081, 1920],
      [5000, 5001],
    ] as const) {
      const rect = centeredCrop(width, height, ratio);
      expect(rect.originX).toBeGreaterThanOrEqual(0);
      expect(rect.originY).toBeGreaterThanOrEqual(0);
      expect(rect.originX + rect.width).toBeLessThanOrEqual(width);
      expect(rect.originY + rect.height).toBeLessThanOrEqual(height);
    }
  });
});
