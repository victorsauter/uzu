import { act, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';

import type { PlaceResponse } from '@/api/types';
import { PLACE_STYLES, PRO_WALK_STYLE, WALK_STYLE } from '@/lib/mapKinds';
import { renderWithTheme } from '@/test/render';
import { ThemeProvider } from '@/theme';
import { darkColors, darkMapColors, lightColors, lightMapColors, mapPins } from '@/theme/tokens';

import { ApproxMarker, MapPin, PinMarker } from '..';
import { MAP_LAYERS, MARKER_REDRAW_MS, pinPlacement } from '../MapPin';

const hidden = { includeHiddenElements: true };

function styleOf(testID: string) {
  return StyleSheet.flatten(screen.getByTestId(testID, hidden).props.style);
}

const carer = {
  id: 'carer-1',
  kind: 'Carer',
  title: 'Paul',
  latitude: 47.6,
  longitude: 7.2,
  approximate: true,
} as unknown as PlaceResponse;

describe('MapPin', () => {
  it('is a 36 disc with a 2 white edge in light, and an 18 glyph', async () => {
    await renderWithTheme(<MapPin kind={WALK_STYLE} testID="pin" />);
    expect(styleOf('pin')).toMatchObject({
      width: mapPins.size,
      height: mapPins.size,
      borderWidth: mapPins.edge,
      borderColor: lightMapColors.pinEdge,
      backgroundColor: lightColors.primary,
    });
    expect(screen.getByTestId('pin-glyph', hidden).props.width).toBe(mapPins.glyph);
    expect(screen.queryByTestId('pin-tail', hidden)).toBeNull();
  });

  it('takes the dark background as its edge in dark', async () => {
    await renderWithTheme(<MapPin kind={PLACE_STYLES.Carer} testID="pin" />, 'dark');
    expect(styleOf('pin')).toMatchObject({
      borderColor: darkMapColors.pinEdge,
      backgroundColor: darkColors.pinCarer,
    });
  });

  it('paints a professional walk in the strong colour of the coat', async () => {
    await renderWithTheme(<MapPin kind={PRO_WALK_STYLE} testID="pin" />);
    expect(styleOf('pin').backgroundColor).toBe(lightColors.pro);
    expect(PRO_WALK_STYLE.pinGlyph).toBe('briefcase');
    expect(WALK_STYLE.pinGlyph).toBe('paw');
    expect(PLACE_STYLES.Carer.pinGlyph).toBe('house');
  });

  it('grows to 44 when selected, with a 22 glyph and a pointer tail', async () => {
    await renderWithTheme(<MapPin kind={WALK_STYLE} selected testID="pin" />);
    expect(styleOf('pin')).toMatchObject({ width: mapPins.selected, height: mapPins.selected });
    expect(screen.getByTestId('pin-glyph', hidden).props.width).toBe(mapPins.selectedGlyph);
    expect(styleOf('pin-tail')).toMatchObject({
      width: mapPins.tail,
      backgroundColor: lightColors.primary,
      borderColor: lightMapColors.pinEdge,
    });
  });
});

describe('pinPlacement', () => {
  it('places a pin by the centre of its disc', () => {
    expect(pinPlacement(false, mapPins)).toEqual({
      anchor: { x: 0.5, y: 0.5 },
      centerOffset: { x: 0, y: 0 },
    });
  });

  it('places a selected pin by the tip of its tail, on both map engines', () => {
    const { anchor, centerOffset } = pinPlacement(true, mapPins);
    const tip = mapPins.tailTop + mapPins.tail / 2 + mapPins.tail * Math.SQRT1_2;
    expect(anchor!.y * mapPins.selectedBox).toBeCloseTo(tip);
    // Apple Maps centres the view on the place: moving it up by the distance to the tip.
    expect(centerOffset!.y).toBeCloseTo(mapPins.selectedBox / 2 - tip);
    expect(anchor!.y).toBeGreaterThan(0.8);
  });
});

describe('PinMarker after a theme switch (issue #83)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const marker = (scheme: 'light' | 'dark', selected = false): ReactElement => (
    <ThemeProvider scheme={scheme}>
      <PinMarker
        testID="marker"
        pinTestID="pin"
        kind={WALK_STYLE}
        selected={selected}
        coordinate={{ latitude: 47.6, longitude: 7.2 }}
      />
    </ThemeProvider>
  );

  it('follows its view while it is drawn, then stops', async () => {
    await renderWithTheme(marker('light'));
    expect(screen.getByTestId('marker').props.tracksViewChanges).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(MARKER_REDRAW_MS);
    });
    expect(screen.getByTestId('marker').props.tracksViewChanges).toBe(false);
  });

  it('draws the new colours and its glyph again when the theme changes', async () => {
    const view = await renderWithTheme(marker('light'));
    await act(async () => {
      jest.advanceTimersByTime(MARKER_REDRAW_MS);
    });

    await view.rerender(marker('dark'));

    expect(styleOf('pin')).toMatchObject({
      backgroundColor: darkColors.primary,
      borderColor: darkMapColors.pinEdge,
    });
    expect(screen.getByTestId('pin-glyph', hidden)).toBeTruthy();
    // The native marker takes a fresh picture of the new view.
    expect(screen.getByTestId('marker').props.tracksViewChanges).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(MARKER_REDRAW_MS);
    });
    expect(screen.getByTestId('marker').props.tracksViewChanges).toBe(false);
  });

  it('draws itself again when it is selected, placed by the tip of its tail', async () => {
    const view = await renderWithTheme(marker('light'));
    await act(async () => {
      jest.advanceTimersByTime(MARKER_REDRAW_MS);
    });

    await view.rerender(marker('light', true));

    const node = screen.getByTestId('marker');
    expect(node.props.tracksViewChanges).toBe(true);
    expect(node.props.anchor).toEqual(pinPlacement(true, mapPins).anchor);
  });

  it('sits over the « Ta position » dot, and over the other pins when selected', async () => {
    const view = await renderWithTheme(marker('light'));
    expect(screen.getByTestId('marker').props.zIndex).toBe(MAP_LAYERS.pin);
    expect(MAP_LAYERS.pin).toBeGreaterThan(MAP_LAYERS.userDot);

    await view.rerender(marker('light', true));
    expect(screen.getByTestId('marker').props.zIndex).toBe(MAP_LAYERS.selectedPin);
    expect(MAP_LAYERS.selectedPin).toBeGreaterThan(MAP_LAYERS.pin);
  });
});

describe('ApproxMarker', () => {
  it('draws a carer as a plain pin of its kind, with no dashed ring', async () => {
    await renderWithTheme(<ApproxMarker place={carer} onPress={() => {}} />);
    expect(screen.queryByTestId('zone-ring', hidden)).toBeNull();
    expect(styleOf('zone-glyph')).toMatchObject({
      width: mapPins.size,
      backgroundColor: lightColors.pinCarer,
      borderColor: lightMapColors.pinEdge,
    });
    expect(StyleSheet.flatten(styleOf('zone-glyph')).borderStyle).toBeUndefined();
  });
});
