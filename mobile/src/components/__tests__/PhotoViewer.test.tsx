import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert, Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { ReactElement } from 'react';
import { useState } from 'react';

import { ApiError } from '@/api/errors';
import type { Photo } from '@/api/types';
import { format, t } from '@/strings';
import { renderWithTheme } from '@/test/render';

import { PhotoViewer, type PhotoViewerProps } from '..';

const metrics = {
  frame: { x: 0, y: 0, width: 400, height: 800 },
  insets: { top: 50, left: 0, right: 0, bottom: 30 },
};
const renderInSafeArea = (ui: ReactElement) =>
  renderWithTheme(<SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>);

const photo = (n: number): Photo => ({
  id: `photo-${n}`,
  url: `/photos/original-${n}.jpg`,
  thumbnailUrl: `/photos/thumb-${n}.jpg`,
  smallThumbnailUrl: null,
  placeholder: null,
  width: 2048,
  height: 1536,
});
const photos = [photo(1), photo(2), photo(3)];

const counter = (index: number, total = photos.length) =>
  format(t.photo.viewerCounter, { index, total });

/** The width of one page of the viewer: the window's, as the test runtime reports it. */
const pageWidth = () => Dimensions.get('window').width;

function renderViewer(props: Partial<PhotoViewerProps> = {}): Promise<unknown> {
  const ui: ReactElement = (
    <>
      <PhotoViewer photos={photos} visible onClose={jest.fn()} {...props} />
    </>
  );
  return renderInSafeArea(ui) as unknown as Promise<unknown>;
}

/** Swipes to the page `index` (0-based): the paging list reports where it came to rest. */
async function swipeTo(index: number) {
  await fireEvent(screen.getByTestId('photo-pager'), 'momentumScrollEnd', {
    nativeEvent: { contentOffset: { x: pageWidth() * index, y: 0 } },
  });
}

/** Presses the button of the last `Alert.alert` that has the given style. */
async function pressAlertButton(alert: jest.SpyInstance, style: 'destructive' | 'cancel') {
  await waitFor(() => expect(alert).toHaveBeenCalled());
  const buttons = alert.mock.calls.at(-1)![2] as { style?: string; onPress?: () => void }[];
  await act(async () => buttons.find((b) => b.style === style)!.onPress?.());
}

describe('PhotoViewer', () => {
  let alert: jest.SpyInstance;
  beforeEach(() => {
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => alert.mockRestore());

  it('shows nothing while closed', async () => {
    await renderViewer({ visible: false });
    expect(screen.queryByLabelText(t.photo.viewerLabel)).toBeNull();
  });

  it('opens on the photo asked for, with its counter', async () => {
    await renderViewer({ initialIndex: 1 });
    expect(screen.getByLabelText(counter(2))).toBeTruthy();
    expect(screen.getByText('2 / 3')).toBeTruthy();
  });

  it('swipes from one photo to the next', async () => {
    await renderViewer();
    expect(screen.getByLabelText(counter(1))).toBeTruthy();

    await swipeTo(1);
    expect(screen.getByLabelText(counter(2))).toBeTruthy();
    await swipeTo(2);
    expect(screen.getByLabelText(counter(3))).toBeTruthy();
    await swipeTo(0);
    expect(screen.getByLabelText(counter(1))).toBeTruthy();
  });

  it('closes with « Fermer »', async () => {
    const onClose = jest.fn();
    await renderViewer({ onClose });
    await fireEvent.press(screen.getByRole('button', { name: t.photo.viewerClose }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe('rights', () => {
    it('offers neither action without the caller’s handlers', async () => {
      await renderViewer();
      expect(screen.queryByRole('button', { name: t.photo.viewerDelete })).toBeNull();
      expect(screen.queryByRole('button', { name: t.photo.viewerReport })).toBeNull();
    });

    it('offers only what the caller allows', async () => {
      await renderViewer({ onDelete: jest.fn() });
      expect(screen.getByRole('button', { name: t.photo.viewerDelete })).toBeTruthy();
      expect(screen.queryByRole('button', { name: t.photo.viewerReport })).toBeNull();
    });

    it('decides per photo: mine can be deleted, those of others reported', async () => {
      const mine = new Set(['photo-1']);
      await renderViewer({
        onDelete: jest.fn(),
        onReport: jest.fn(),
        canDelete: (p) => mine.has(p.id),
        canReport: (p) => !mine.has(p.id),
      });
      expect(screen.getByRole('button', { name: t.photo.viewerDelete })).toBeTruthy();
      expect(screen.queryByRole('button', { name: t.photo.viewerReport })).toBeNull();

      await swipeTo(1);
      expect(screen.queryByRole('button', { name: t.photo.viewerDelete })).toBeNull();
      expect(screen.getByRole('button', { name: t.photo.viewerReport })).toBeTruthy();
    });

    it('reports the photo on screen', async () => {
      const onReport = jest.fn();
      await renderViewer({ onReport });
      await swipeTo(2);
      await fireEvent.press(screen.getByRole('button', { name: t.photo.viewerReport }));
      expect(onReport).toHaveBeenCalledWith(photos[2]);
    });
  });

  describe('deleting', () => {
    it('asks for a confirmation and deletes nothing before it', async () => {
      const onDelete = jest.fn();
      await renderViewer({ onDelete });

      await fireEvent.press(screen.getByRole('button', { name: t.photo.viewerDelete }));

      expect(alert).toHaveBeenCalledTimes(1);
      expect(alert.mock.calls[0]![0]).toBe(t.photo.removeConfirmTitle);
      expect(alert.mock.calls[0]![1]).toBe(t.photo.removeConfirmMessage);
      const buttons = alert.mock.calls[0]![2] as { text: string; style?: string }[];
      expect(buttons.map((b) => [b.text, b.style])).toEqual([
        [t.common.cancel, 'cancel'],
        [t.photo.removeConfirm, 'destructive'],
      ]);
      expect(onDelete).not.toHaveBeenCalled();
    });

    it('keeps the photo when the confirmation is cancelled', async () => {
      const onDelete = jest.fn();
      await renderViewer({ onDelete });
      await fireEvent.press(screen.getByRole('button', { name: t.photo.viewerDelete }));
      await pressAlertButton(alert, 'cancel');
      expect(onDelete).not.toHaveBeenCalled();
    });

    it('deletes the photo on screen once confirmed', async () => {
      const onDelete = jest.fn();
      await renderViewer({ onDelete });
      await swipeTo(1);

      await fireEvent.press(screen.getByRole('button', { name: t.photo.viewerDelete }));
      await pressAlertButton(alert, 'destructive');

      expect(onDelete).toHaveBeenCalledTimes(1);
      expect(onDelete).toHaveBeenCalledWith(photos[1]);
    });

    it('shows the French error of a failed deletion and stays open', async () => {
      const onDelete = jest.fn().mockRejectedValue(
        new ApiError({
          kind: 'http',
          status: 404,
          problem: { code: 'photo.not_found', status: 404 },
        }),
      );
      await renderViewer({ onDelete });

      await fireEvent.press(screen.getByRole('button', { name: t.photo.viewerDelete }));
      await pressAlertButton(alert, 'destructive');

      expect(await screen.findByText(t.errors['photo.not_found'])).toBeTruthy();
      expect(screen.getByLabelText(t.photo.viewerLabel)).toBeTruthy();
    });

    it('stays on the same place, then on the last photo, as the set shrinks', async () => {
      function Harness() {
        const [left, setLeft] = useState(photos);
        return (
          <PhotoViewer
            photos={left}
            visible
            initialIndex={1}
            onClose={jest.fn()}
            onDelete={(deleted) => setLeft((current) => current.filter((p) => p.id !== deleted.id))}
          />
        );
      }
      await renderInSafeArea(<Harness />);
      expect(screen.getByLabelText(counter(2, 3))).toBeTruthy();

      await fireEvent.press(screen.getByRole('button', { name: t.photo.viewerDelete }));
      await pressAlertButton(alert, 'destructive');
      // Photo 2 is gone: photo 3 takes its place.
      expect(await screen.findByLabelText(counter(2, 2))).toBeTruthy();

      await fireEvent.press(screen.getByRole('button', { name: t.photo.viewerDelete }));
      await pressAlertButton(alert, 'destructive');
      // The last one went: the viewer goes back to the previous one.
      expect(await screen.findByLabelText(counter(1, 1))).toBeTruthy();
    });
  });
});
