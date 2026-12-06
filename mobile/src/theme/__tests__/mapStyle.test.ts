import { googleMapStyle, mapStyles, type MapStyleRule } from '../mapStyle';
import {
  darkMapColors,
  darkShadows,
  darkTheme,
  lightMapColors,
  lightTheme,
  mapPins,
  shadows,
  userDot,
} from '../tokens';

/** The colour a style gives to a feature and element, as Google applies it (the last rule wins). */
function colourOf(style: MapStyleRule[], featureType: string | undefined, elementType: string) {
  let colour: string | undefined;
  for (const rule of style) {
    if (rule.featureType !== featureType || rule.elementType !== elementType) continue;
    for (const styler of rule.stylers) if (typeof styler.color === 'string') colour = styler.color;
  }
  return colour;
}

function hidden(style: MapStyleRule[], featureType: string | undefined, elementType?: string) {
  return style.some(
    (rule) =>
      rule.featureType === featureType &&
      rule.elementType === elementType &&
      rule.stylers.some((styler) => styler.visibility === 'off'),
  );
}

describe('the map colours of the mock-ups (« Carte »)', () => {
  it('has the quiet warm light map', () => {
    expect(lightMapColors).toEqual({
      land: '#F1EADB',
      park: '#DCE5C8',
      water: '#CFE0E6',
      road: '#FFFDF9',
      roadCasing: '#E3D3BC',
      roadMinor: '#FFFDF9',
      label: '#62564A',
      pinEdge: '#FFFFFF',
      userDot: '#FFFFFF',
      userDotRing: '#9C5626',
      userDotHalo: 'rgba(156, 86, 38, 0.16)',
    });
  });

  it('has the green-grey dark map, with the blue position dot ringed in the background', () => {
    expect(darkMapColors).toEqual({
      land: '#272B25',
      park: '#2B3828',
      water: '#202D39',
      road: '#525949',
      roadCasing: '#343930',
      roadMinor: '#40463A',
      label: '#8C8778',
      pinEdge: '#1E1A17',
      userDot: '#6AA7F0',
      userDotRing: '#1E1A17',
      userDotHalo: 'rgba(106, 167, 240, 0.22)',
    });
  });

  it('gives each theme its own map colours', () => {
    expect(lightTheme.mapColors).toBe(lightMapColors);
    expect(darkTheme.mapColors).toBe(darkMapColors);
  });

  it('has the pin and dot measures: 36 pins, 44 selected with a 12 tail, an 18 dot in a 36 halo', () => {
    expect(mapPins).toEqual({
      size: 36,
      selected: 44,
      selectedBox: 54,
      edge: 2,
      glyph: 18,
      selectedGlyph: 22,
      tail: 12,
      tailTop: 34,
      labelHalo: 3,
    });
    expect(userDot).toEqual({ size: 18, ring: 3, halo: 36 });
    expect(lightTheme.mapPins).toBe(mapPins);
    expect(lightTheme.userDot).toBe(userDot);
  });

  it('casts the pin shadows of the mock-ups, warm in light and black and stronger in dark', () => {
    expect(shadows.pin).toMatchObject({
      shadowColor: '#1F1A17',
      shadowOpacity: 0.25,
      shadowRadius: 3,
      shadowOffset: { width: 0, height: 2 },
    });
    expect(shadows.pinSelected).toMatchObject({ shadowOpacity: 0.32, shadowRadius: 6 });
    expect(darkShadows.pin).toMatchObject({ shadowColor: '#000', shadowOpacity: 0.45 });
    expect(darkShadows.pinSelected).toMatchObject({ shadowColor: '#000', shadowOpacity: 0.5 });
    expect(darkShadows.userDot).toMatchObject({ shadowColor: '#000', shadowOpacity: 0.5 });
  });
});

describe.each([
  ['light', mapStyles.light, lightMapColors],
  ['dark', mapStyles.dark, darkMapColors],
] as const)('the %s Google Maps style', (_, style, colors) => {
  it('is built from the map colours of its theme', () => {
    expect(style).toEqual(googleMapStyle(colors));
  });

  it('paints the ground (the countryside too), the parks and the water', () => {
    expect(colourOf(style, undefined, 'geometry')).toBe(colors.land);
    expect(colourOf(style, 'landscape', 'geometry')).toBe(colors.land);
    expect(colourOf(style, 'poi.park', 'geometry')).toBe(colors.park);
    expect(colourOf(style, 'landscape.natural.landcover', 'geometry')).toBe(colors.land);
    expect(colourOf(style, 'water', 'geometry')).toBe(colors.water);
  });

  it('draws the roads over their casing, main roads apart from small ones', () => {
    expect(colourOf(style, 'road', 'geometry.fill')).toBe(colors.roadMinor);
    expect(colourOf(style, 'road', 'geometry.stroke')).toBe(colors.roadCasing);
    expect(colourOf(style, 'road.highway', 'geometry.fill')).toBe(colors.road);
    expect(colourOf(style, 'road.arterial', 'geometry.fill')).toBe(colors.road);
  });

  it('writes the names small and muted, with a halo of the ground', () => {
    expect(colourOf(style, undefined, 'labels.text.fill')).toBe(colors.label);
    expect(colourOf(style, undefined, 'labels.text.stroke')).toBe(colors.land);
  });

  it('shows no point of interest, no road shield, no transit and no icon', () => {
    expect(hidden(style, 'poi')).toBe(true);
    expect(hidden(style, 'transit')).toBe(true);
    expect(hidden(style, undefined, 'labels.icon')).toBe(true);
    expect(hidden(style, 'road', 'labels.icon')).toBe(true);
  });
});
