import { fireEvent, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { Photo } from '@/api/types';
import { config } from '@/lib/config';
import { format, t } from '@/strings';
import { renderWithTheme } from '@/test/render';

import { PhotoGrid } from '..';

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
const photos = [photo(1), photo(2), photo(3), photo(4)];

const opened = (index: number) => format(t.photo.openPhoto, { index, total: photos.length });
const sources = (testID: string) =>
  screen.getAllByTestId(testID).map((image) => image.props.source.uri as string);
const uris = () => sources('photo-thumbnail');

describe('PhotoGrid', () => {
  it('shows the thumbnails, not the originals', async () => {
    await renderInSafeArea(<PhotoGrid photos={photos} />);

    expect(uris()).toEqual(photos.map((p) => `${config.apiUrl}${p.thumbnailUrl}`));
    expect(screen.getAllByRole('button')).toHaveLength(photos.length);
    expect(screen.queryByLabelText(t.photo.viewerLabel)).toBeNull();
  });

  it('draws square corners and a hairline between the photos when flush (edge to edge)', async () => {
    await renderInSafeArea(<PhotoGrid photos={photos.slice(0, 2)} columns={2} flush />);

    const tile = StyleSheet.flatten(
      screen.getAllByRole('button')[0]!.props.style as never,
    ) as Record<string, unknown>;
    expect(tile.borderRadius).toBe(0);
    const cell = StyleSheet.flatten(
      screen.getAllByRole('button')[0]!.parent!.props.style as never,
    ) as Record<string, unknown>;
    expect(cell.padding).toBe(1 / 2);
  });

  it('opens the original of the photo touched, in the viewer', async () => {
    await renderInSafeArea(<PhotoGrid photos={photos} />);

    await fireEvent.press(screen.getByRole('button', { name: opened(2) }));

    expect(await screen.findByLabelText(t.photo.viewerLabel)).toBeTruthy();
    expect(
      screen.getByLabelText(format(t.photo.viewerCounter, { index: 2, total: 4 })),
    ).toBeTruthy();
    // The viewer shows originals; the grid keeps its thumbnails.
    expect(sources('photo-original')).toContain(`${config.apiUrl}${photos[1]!.url}`);
    expect(uris()).toEqual(photos.map((p) => `${config.apiUrl}${p.thumbnailUrl}`));
  });

  it('closes the viewer and goes back to the grid', async () => {
    await renderInSafeArea(<PhotoGrid photos={photos} />);
    await fireEvent.press(screen.getByRole('button', { name: opened(1) }));
    await fireEvent.press(await screen.findByRole('button', { name: t.photo.viewerClose }));

    expect(screen.queryByLabelText(t.photo.viewerLabel)).toBeNull();
    expect(uris()).toEqual(photos.map((p) => `${config.apiUrl}${p.thumbnailUrl}`));
  });

  it('passes the actions of the caller to the viewer', async () => {
    const onDelete = jest.fn();
    await renderInSafeArea(<PhotoGrid photos={photos} onDelete={onDelete} />);

    expect(screen.queryByRole('button', { name: t.photo.viewerDelete })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: opened(3) }));
    expect(await screen.findByRole('button', { name: t.photo.viewerDelete })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.photo.viewerReport })).toBeNull();
  });

  it('shows nothing for an empty set', async () => {
    await renderInSafeArea(<PhotoGrid photos={[]} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});
