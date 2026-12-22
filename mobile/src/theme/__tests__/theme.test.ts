import { StyleSheet } from 'react-native';

import {
  avatarMarks,
  avatarGlyphs,
  avatarInitials,
  avatarSizes,
  avatarStack,
  badgeSizes,
  boxShadows,
  darkBoxShadows,
  borderWidths,
  buttonLabels,
  buttonPaddings,
  chipFade,
  coatBlock,
  conversationRow,
  nextWalkCard,
  screenCaption,
  compactSectionTitle,
  factTile,
  mapPicker,
  detailMap,
  detailTopBar,
  overMediaBlur,
  controlHeights,
  createButtonSize,
  darkColors,
  darkShadows,
  darkTheme,
  dogTag,
  participantsBlock,
  postCard,
  fieldBox,
  walkForm,
  grabber,
  mapPanel,
  sheet,
  iconSizes,
  lightColors,
  lightTheme,
  mascotColors,
  mascotSizes,
  minTouchSize,
  motion,
  opacity,
  photoZoom,
  radii,
  readingWidth,
  rowHeights,
  shadows,
  statusDot,
  profileLayout,
  iconGlyphs,
  type GlyphShape,
  skeletonPulse,
  stickerBadge,
  tabBadge,
  tabBar,
  tabLabels,
  touchTarget,
  touchTargets,
  typography,
  type ColorTokens,
} from '../tokens';

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

/** Foreground/background pairs actually used for text, with WCAG AA thresholds. */
const pairs: [keyof ColorTokens, keyof ColorTokens, number][] = [
  ['text', 'background', 4.5],
  ['text', 'surface', 4.5],
  ['text', 'surfaceMuted', 4.5],
  ['text', 'primarySoft', 4.5], // title of a selected card
  ['textMuted', 'background', 4.5],
  ['textMuted', 'surface', 4.5],
  ['textMuted', 'surfaceMuted', 4.5], // neutral badges
  ['textMuted', 'primarySoft', 4.5], // description of a selected card
  ['primary', 'surface', 4.5], // links
  ['primary', 'background', 4.5],
  ['primary', 'surfaceMuted', 4.5], // accents on a warm-black or sand coat block
  ['primary', 'primarySoft', 4.5], // selected chip, « 3/4 chiens »
  ['onPrimary', 'primary', 4.5], // main buttons, active filter, « + »
  ['onPro', 'pro', 4.5], // « Pro » badge
  ['pro', 'surface', 3], // edge of a professional walk's card, its pin
  ['pro', 'background', 3],
  ['onDanger', 'danger', 4.5],
  ['danger', 'surface', 4.5],
  ['danger', 'background', 4.5],
  ['danger', 'dangerSoft', 4.5],
  ['warning', 'surfaceMuted', 4.5],
  ['warning', 'surface', 4.5],
  ['info', 'infoSoft', 4.5],
  ['text', 'infoSoft', 4.5], // sand banner and coat block
  ['onCoatButton', 'coatButton', 4.5], // button inside a warm-black coat block (charter 4.7)
  ['success', 'surface', 4.5],
  ['success', 'background', 4.5],
  ['success', 'successSoft', 4.5], // « Inscrit » capsule, success badge
  ['warning', 'warningSoft', 4.5], // « Bientôt complet » badge, warning banner
  // Map markers by kind (ADR 0054): the glyph on its mark, the mark on the light or dark ground.
  ['onPinCarer', 'pinCarer', 4.5],
  ['onPinBusiness', 'pinBusiness', 4.5],
  ['onPinClub', 'pinClub', 4.5],
  ['onPinRequest', 'pinRequest', 4.5],
  ['pinCarer', 'surface', 3],
  ['pinCarer', 'background', 3],
  ['pinBusiness', 'surface', 3],
  ['pinBusiness', 'background', 3],
  ['pinClub', 'surface', 3],
  ['pinClub', 'background', 3],
  ['pinRequest', 'surface', 3],
  ['pinRequest', 'background', 3],
  // The results panel of the map (mock-up « Carte »): text, count and cards on the panel.
  ['text', 'panel', 4.5],
  ['textMuted', 'panel', 4.5],
  ['text', 'panelCard', 4.5],
  ['textMuted', 'panelCard', 4.5],
  ['primary', 'panelCard', 4.5], // « 3 places » in a row
  ['carerMark', 'successSoft', 3], // the house on its disc
];

describe.each([
  ['light', lightColors],
  ['dark', darkColors],
])('%s colors', (_name, colors) => {
  it.each(pairs)('%s on %s reaches %p:1', (fg, bg, min) => {
    expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(min);
  });

  it('gives each kind of map marker its own colour, besides its own glyph (ADR 0054)', () => {
    const marks = [
      colors.primary,
      colors.pro,
      colors.pinCarer,
      colors.pinBusiness,
      colors.pinClub,
      colors.pinRequest,
    ];
    expect(new Set(marks).size).toBe(marks.length);
  });
});

describe('scales of the UI charter (sections 3 and 7)', () => {
  it('has the radii, with the 28 of coat blocks and sheets', () => {
    expect(radii).toEqual({ sm: 8, md: 12, lg: 20, xl: 28, pill: 999 });
  });

  it('has three control heights, two row heights and the create button', () => {
    expect(controlHeights).toEqual({ sm: 36, md: 44, lg: 52 });
    expect(rowHeights).toEqual({ md: 56, lg: 68 });
    expect(createButtonSize).toBe(56);
  });

  it('has a reading width for running text', () => {
    expect(readingWidth).toBe(640);
  });

  it('has the measures of the floating tab bar (charter 4.18)', () => {
    expect(tabBar.height).toBe(64);
    expect(tabBar.padding).toBe(4);
    expect(tabBar.createGap).toBe(10);
    expect(tabBar.bottomGap).toBe(12);
    // Concentric: the active pill's radius is the capsule's less the padding.
    expect(tabBar.height / 2 - tabBar.padding).toBe(radii.xl);
    // The create button fits in the capsule's height.
    expect(createButtonSize).toBeLessThanOrEqual(tabBar.height);
    expect(tabBar.labelMinScale).toBeGreaterThan(0);
    expect(tabBar.labelMinScale).toBeLessThan(1);
  });

  it('has the tab labels, badge and icon strokes of the mock-ups (issue 82)', () => {
    expect(tabLabels.ios).toEqual({ fontSize: 10, lineHeight: 12, fontWeight: '600' });
    expect(tabLabels.android.fontWeight).toBe('500');
    expect(tabLabels.androidActive).toEqual({ fontSize: 11, lineHeight: 14, fontWeight: '700' });
    expect(tabBadge).toMatchObject({ size: 18, ring: 2, paddingHorizontal: 5 });
    expect(tabBadge.label).toEqual({ fontSize: 11, lineHeight: 14, fontWeight: '700' });
    expect(tabBar.iconStroke).toBe(1.8);
    expect(tabBar.iconGap).toBe(2);
  });

  it('has the cream capsule colours and the shadows of the mock-ups', () => {
    expect(lightColors.capsuleFill).toBe('#FBF6ECB8');
    expect(lightColors.capsuleEdge).toBe('#FFFFFFB3');
    expect(darkColors.capsuleFill).toBe('#2A2420A8');
    expect(darkColors.capsuleEdge).toBe('#FFFFFF24');
    expect(boxShadows.capsule).toBe('0 8px 24px rgba(31,26,23,0.14)');
    expect(boxShadows.dock).toBe('0 -8px 24px rgba(31,26,23,0.10)');
    expect(boxShadows.dockOpaque).toBe('0 -2px 12px rgba(31,26,23,0.08)');
    expect(darkBoxShadows.capsule).toBe('0 8px 24px rgba(0,0,0,0.45)');
    expect(lightTheme.boxShadows).toBe(boxShadows);
    expect(darkTheme.boxShadows).toBe(darkBoxShadows);
  });

  it('has the conversation row, next-walk block and caption measures of the Discussions mock-up (issue 88)', () => {
    expect(conversationRow).toEqual({
      lineGap: 2,
      metaGap: 8,
      glyph: 22,
      title: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
      preview: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
      previewUnread: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
      badge: { paddingHorizontal: 6, label: { fontSize: 12, lineHeight: 20, fontWeight: '700' } },
    });
    expect(nextWalkCard).toEqual({
      minHeight: 96,
      paddingTop: 14,
      paddingBottom: 10,
      title: { fontSize: 20, lineHeight: 24 },
      bodyHeight: 44,
      kickerGap: 6,
      pill: {
        paddingHorizontal: 14,
        label: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
      },
    });
    // The block is made of 14 + title 24 + 4 + body 44 + 10.
    expect(
      nextWalkCard.paddingTop +
        nextWalkCard.title.lineHeight +
        lightTheme.spacing.xs +
        nextWalkCard.bodyHeight +
        nextWalkCard.paddingBottom,
    ).toBe(nextWalkCard.minHeight);
    expect(screenCaption).toEqual({ fontSize: 15, lineHeight: 20, fontWeight: '400' });
    expect(chipFade).toEqual({ width: 48, solidStop: 0.85 });
    expect(lightTheme.conversationRow).toBe(conversationRow);
    expect(darkTheme.nextWalkCard).toBe(nextWalkCard);
  });

  it('has the lighter hairline between conversation rows, light and dark', () => {
    expect(lightColors.rowHairline).toBe('#EFE4D4');
    // rgba(246,238,226,0.14): 0.14 of 255 is 36, `24` in hex.
    expect(darkColors.rowHairline).toBe('#F6EEE224');
  });

  it('draws the paw filled and the person and house as outlines', () => {
    expect(iconGlyphs.pawMark).toHaveLength(5);
    expect(iconGlyphs.pawMark.every((shape) => shape.filled === true)).toBe(true);
    for (const name of ['personMark', 'houseMark'] as const) {
      expect(iconGlyphs[name].some((shape) => 'filled' in shape)).toBe(false);
    }
  });

  it('has the avatar and icon sizes', () => {
    expect(avatarSizes).toEqual({ xs: 24, sm: 32, md: 44, lg: 64, xl: 96 });
    expect(iconSizes).toEqual({ sm: 16, md: 20, lg: 24, xl: 32 });
  });

  it('has a touch target per platform and keeps minTouchSize', () => {
    expect(touchTargets).toEqual({ ios: 44, android: 48 });
    expect([44, 48]).toContain(touchTarget);
    expect(minTouchSize).toBe(48);
  });

  it('has the badge heights and the sticker badge drawing', () => {
    expect(badgeSizes).toEqual({ badge: 24, count: 20, sticker: 28 });
    expect(stickerBadge).toEqual({ rotation: '-2deg', shadowOffset: 2, darkShadowOpacity: 0.55 });
  });

  it('has the mascot sizes, its own colours and the coat block measures', () => {
    expect(mascotSizes).toEqual({ xs: 35, sm: 44, md: 56, lg: 96, greeting: 52 });
    expect(mascotColors).toEqual({
      fawn: '#9C5626',
      brown: '#5C3A1C',
      cream: '#FFFDF9',
      black: '#1F1A17',
      ink: '#14100D',
      tongue: '#D9705F',
    });
    expect(coatBlock).toEqual({
      stripHeight: 96,
      darkButtonOutlineOpacity: 0.4,
      splitTitle: { fontSize: 26, lineHeight: 30, fontWeight: '800' },
      kickerGap: 2,
      feed: {
        padding: 20,
        groupGap: 14,
        titleGap: 4,
        kickerGap: 6,
        mapGap: 8,
        stripRadius: 16,
        stickerInset: 10,
        buttonLabel: { fontSize: 16, lineHeight: 20, fontWeight: '600' },
      },
    });
    expect(mapPicker).toEqual({ height: 240 });
    expect(statusDot).toEqual({ size: 10, inset: 6 });
    expect(grabber).toEqual({
      width: 36,
      height: 5,
      sideSlop: 80,
      top: 6,
      gap: 5,
      opacity: 0.3,
      darkOpacity: 0.4,
      android: { width: 32, height: 4, top: 12, gap: 8, opacity: 0.4 },
    });
    expect(sheet).toEqual({
      handleWidth: 32,
      handleHeight: 4,
      handlePadding: 10,
      scrim: 'rgba(0, 0, 0, 0.5)',
    });
  });

  it('has the profile measures and the roles added by the profile mock-up', () => {
    expect(profileLayout).toEqual({
      headerRowHeight: 108,
      interestTagPadding: 10,
      dogColumns: 2,
    });
    expect(typography.detail).toEqual({ fontSize: 15, lineHeight: 20, fontWeight: '400' });
    expect(typography.tileTitle).toEqual({ fontSize: 18, lineHeight: 22, fontWeight: '800' });
  });

  it('draws the profile icons from the mock-up paths, a few with their own stroke', () => {
    for (const name of [
      'rowRoute',
      'rowPaw',
      'rowFriends',
      'rowPhotos',
      'rowSouvenirs',
      'rowCarer',
      'rowSearch',
      'rowPlus',
      'plusStrong',
      'checkStrong',
      'mapPin',
      'editPencil',
    ] as const) {
      expect(iconGlyphs[name].length).toBeGreaterThan(0);
    }
    const strokes = (shapes: readonly GlyphShape[]) => shapes.map((shape) => shape.strokeWidth);
    expect(strokes(iconGlyphs.plusStrong)).toEqual([2]);
    expect(strokes(iconGlyphs.checkStrong)).toEqual([2]);
    expect(new Set(strokes(iconGlyphs.rowPaw))).toEqual(new Set([1.6]));
    expect(strokes(iconGlyphs.rowRoute).every((width) => width === undefined)).toBe(true);
  });

  it('draws the glyphs of the map panel from the mock-up paths: filled paw, outline house', () => {
    expect(iconGlyphs.pawMark.every((shape) => shape.filled === true)).toBe(true);
    expect((iconGlyphs.houseMark as readonly GlyphShape[]).some((shape) => shape.filled)).toBe(
      false,
    );
    for (const name of [
      'calendarMark',
      'locateMark',
      'slidersMark',
      'searchMark',
      'houseMark',
    ] as const) {
      expect(iconGlyphs[name].length).toBeGreaterThan(0);
    }
    expect(iconGlyphs.locateMark).toEqual([{ path: 'M20 4 4 10.5l7 2.5 2.5 7z' }]);
  });

  it('has the panel measures of the « Carte » mock-up and its colours, light and dark', () => {
    expect(mapPanel.field).toEqual({
      paddingHorizontal: 18,
      gap: 10,
      input: { fontSize: 17, lineHeight: 22, fontWeight: '400' },
    });
    expect(mapPanel.chip).toEqual({ paddingHorizontal: 14, gap: 6 });
    expect(mapPanel.chipFade).toBe(64);
    expect(mapPanel.count).toEqual({ height: 28, gap: 6 });
    expect(mapPanel.hero.title).toEqual({ fontSize: 20, lineHeight: 24 });
    expect(mapPanel.hero.placeWeight).toBe('500');
    expect(mapPanel.hero.kickerHeight).toBe(28);
    expect(mapPanel.sticker).toEqual({ height: 26, paddingHorizontal: 10 });
    expect(mapPanel.row).toEqual({ gap: 12, lineGap: 2 });
    expect(mapPanel.middleIos).toEqual({ panel: 408, screen: 844 });
    expect(controlHeights.lg).toBe(52);
    expect(lightColors.panel).toBe('#FBF6EC');
    expect(lightColors.panelCard).toBe('#FFFDF9');
    expect(lightColors.carerMark).toBe('#3B6B34');
    expect(darkColors.panel).toBe('#2A2420');
    expect(darkColors.panelCard).toBe('#362F29');
    expect(darkColors.carerMark).toBe('#B5CC8A');
    expect(boxShadows.panel).toBe('0 -6px 24px rgba(31,26,23,0.10)');
    expect(darkBoxShadows.panel).toBe('0 -6px 24px rgba(0,0,0,0.4)');
    expect(boxShadows.mapButtonOpaque).toBe('0 2px 8px rgba(31,26,23,0.16)');
    expect(darkBoxShadows.mapButtonOpaque).toBe('0 6px 18px rgba(0,0,0,0.5)');
  });

  it('has the coat block button colours of the charter, light and dark', () => {
    // Light: the tonal button of the warm-black block is #3A291B with a sand label (charter 4.7).
    expect(lightColors.coatButton).toBe('#3A291B');
    expect(lightColors.onCoatButton).toBe(lightColors.infoSoft);
    // Dark: the block is `surfaceMuted`, its button the tonal `primarySoft` with a `primary` label.
    expect(darkColors.coatButton).toBe(darkColors.primarySoft);
    expect(darkColors.onCoatButton).toBe(darkColors.primary);
  });

  it('reads the kicker of the light warm-black coat block, sand on warm black, at 4.5:1', () => {
    expect(contrast(lightColors.infoSoft, lightColors.pro)).toBeGreaterThanOrEqual(4.5);
  });

  it('has the dog tag chip sizes (28 high, thumbnail 20)', () => {
    expect(dogTag).toEqual({ height: 28, thumbnail: 20 });
    expect(lightTheme.dogTag).toBe(dogTag);
    expect(darkTheme.dogTag).toBe(dogTag);
  });

  it('has the marks of a selected or own avatar (ring 2, check 18 of the mock-ups)', () => {
    expect(avatarMarks).toEqual({ ring: 2, check: 18 });
    expect(lightTheme.avatarMarks).toBe(avatarMarks);
    expect(darkTheme.avatarMarks).toBe(avatarMarks);
  });

  it('has the border widths and the opacities', () => {
    expect(borderWidths).toEqual({ hairline: StyleSheet.hairlineWidth, thin: 1, control: 1.5 });
    expect(opacity).toEqual({ disabled: 0.5, pressed: 0.85, cancelled: 0.75, ripple: 0.12 });
  });

  it('has the display and captionStrong roles, and the button label sizes apart', () => {
    expect(typography.display).toEqual({ fontSize: 34, lineHeight: 40, fontWeight: '800' });
    expect(typography.captionStrong).toEqual({ fontSize: 13, lineHeight: 18, fontWeight: '600' });
    expect(buttonLabels).toEqual({
      sm: { fontSize: 14, lineHeight: 18, fontWeight: '600' },
      md: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
      lg: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
    });
    expect(buttonPaddings).toEqual({ sm: 14, md: 18, lg: 24 });
    expect(typography.displayCompact).toEqual({ fontSize: 30, lineHeight: 34, fontWeight: '800' });
    expect(Object.keys(typography)).toEqual([
      'display',
      'displayCompact',
      'title',
      'heading',
      'blockTitle',
      'subheading',
      'body',
      'bodyStrong',
      'label',
      'detail',
      'caption',
      'captionMedium',
      'captionStrong',
      'tileTitle',
    ]);
  });

  it('has the roles of the feed mock-up: the block title, the author name and the place line', () => {
    expect(typography.blockTitle).toEqual({ fontSize: 24, lineHeight: 28, fontWeight: '800' });
    expect(typography.bodyStrong).toEqual({ fontSize: 16, lineHeight: 22, fontWeight: '600' });
    expect(typography.captionMedium).toEqual({ fontSize: 13, lineHeight: 18, fontWeight: '500' });
  });

  it('has the light soft colours of the charter', () => {
    expect(lightColors.successSoft).toBe('#E4ECD3');
    expect(lightColors.warningSoft).toBe('#F6E3B8');
  });

  it('has the dark soft colours of the charter', () => {
    expect(darkColors.successSoft).toBe('#333D25');
    expect(darkColors.warningSoft).toBe('#493A1E');
  });

  it('has the lifted dark surfaces of the charter (decision 16 of ADR 0066)', () => {
    expect(darkColors.background).toBe('#1E1A17');
    expect(darkColors.surface).toBe('#2A2420');
    expect(darkColors.surfaceMuted).toBe('#362F29');
    expect(darkColors.border).toBe('#4D4239');
    expect(darkColors.materialTint).toBe('#2A2420A6');
    expect(darkColors.materialFallback).toBe('#2A2420F2');
    expect(darkColors.glassTint).toBe('#1E1A1740');
  });

  it('has no card shadow in dark, and the soft one in light (charter 3.6)', () => {
    expect(lightTheme.shadows.card).toBe(shadows.card);
    expect(darkTheme.shadows).toBe(darkShadows);
    expect(darkShadows.card.shadowOpacity).toBe(0);
    expect(darkShadows.card.elevation).toBe(0);
    expect(darkShadows.floating).toBe(shadows.floating);
    expect(darkShadows.menu).toBe(shadows.menu);
  });

  it('has the card shadow, with an Android elevation, in warm black', () => {
    expect(shadows.card.shadowColor).toBe('#1F1A17');
    expect(shadows.card.elevation).toBeGreaterThan(0);
    expect(shadows.card.shadowOpacity).toBeLessThan(shadows.floating.shadowOpacity);
  });

  it('has the shake of a field in error: a short even swing inside the success duration', () => {
    expect(motion.shake).toEqual({ distance: 6, duration: 240 });
    expect(motion.shake.duration).toBeLessThan(motion.durations.slow);
  });

  it('has the motion durations and the two new springs', () => {
    expect(motion.durations).toEqual({
      fast: 140,
      base: 220,
      slow: 320,
      menuOut: 140,
      fade: 180,
      toast: 4000,
      toastWithAction: 7000,
    });
    // A toast with an action stays longer than one without.
    expect(motion.durations.toastWithAction).toBeGreaterThan(motion.durations.toast);
    // The paw bounces (underdamped); a sheet does not (damping ratio of about 1: critically damped).
    const ratio = (s: { damping: number; stiffness: number; mass: number }) =>
      s.damping / (2 * Math.sqrt(s.stiffness * s.mass));
    expect(ratio(motion.springs.pop)).toBeLessThan(0.6);
    expect(ratio(motion.springs.sheet)).toBeGreaterThanOrEqual(0.99);
  });

  it('has the paw stamp, the double tap window and the photo zoom levels', () => {
    expect(motion.pawStamp.tilt).toBe('-12deg');
    expect(motion.pawStamp.startScale).toBeLessThan(1);
    expect(motion.pawStamp.restScale).toBeGreaterThan(1);
    expect(motion.pawStamp.hold).toBeGreaterThan(0);
    expect(motion.doubleTapWindow).toBeLessThan(motion.durations.slow);
    expect(photoZoom.max).toBeGreaterThan(photoZoom.doubleTap);
    expect(photoZoom.doubleTap).toBeGreaterThan(1);
  });

  it.each([
    ['light', lightTheme],
    ['dark', darkTheme],
  ])('exposes every scale through the %s theme', (_name, theme) => {
    expect(theme.controlHeights).toBe(controlHeights);
    expect(theme.rowHeights).toBe(rowHeights);
    expect(theme.readingWidth).toBe(readingWidth);
    expect(theme.createButtonSize).toBe(createButtonSize);
    expect(theme.tabBar).toBe(tabBar);
    expect(theme.avatarSizes).toBe(avatarSizes);
    expect(theme.iconSizes).toBe(iconSizes);
    expect(theme.badgeSizes).toBe(badgeSizes);
    expect(theme.stickerBadge).toBe(stickerBadge);
    expect(theme.mascotSizes).toBe(mascotSizes);
    expect(theme.mascotColors).toBe(mascotColors);
    expect(theme.coatBlock).toBe(coatBlock);
    expect(theme.mapPicker).toBe(mapPicker);
    expect(theme.detailMap).toBe(detailMap);
    expect(theme.statusDot).toBe(statusDot);
    expect(theme.profileLayout).toBe(profileLayout);
    expect(theme.grabber).toBe(grabber);
    expect(theme.sheet).toBe(sheet);
    expect(theme.borderWidths).toBe(borderWidths);
    expect(theme.opacity).toBe(opacity);
    expect(theme.buttonLabels).toBe(buttonLabels);
    expect(theme.buttonPaddings).toBe(buttonPaddings);
    expect(theme.touchTarget).toBe(touchTarget);
    expect(theme.minTouchSize).toBe(minTouchSize);
    expect(theme.radii.xl).toBe(28);
  });
});

describe('touchTarget', () => {
  it.each([
    ['ios', 44],
    ['android', 48],
    ['web', 48],
  ] as const)('on %s it is %p', (os, expected) => {
    jest.isolateModules(() => {
      const { Platform } = jest.requireActual<typeof import('react-native')>('react-native');
      jest.replaceProperty(Platform, 'OS', os);
      const tokens = jest.requireActual<typeof import('../tokens')>('../tokens');
      expect(tokens.touchTarget).toBe(expected);
    });
    jest.restoreAllMocks();
  });
});

describe('the post card tokens', () => {
  it('has the measures of the feed mock-up', () => {
    expect(postCard).toEqual({
      headerHeight: 68,
      headerPaddingRight: 8,
      avatar: 40,
      glyph: 22,
      photoHeight: 180,
      photoGap: 2,
      reactionPadding: 10,
      reactionGap: 6,
      reactionsGap: 4,
      tag: { height: 32, thumbnail: 24, paddingLeft: 4, paddingRight: 12, gap: 6 },
    });
    expect(lightTheme.postCard).toBe(postCard);
    expect(darkTheme.postCard).toBe(postCard);
  });

  it('draws the « … » of a post header as three filled dots', () => {
    expect(iconGlyphs.moreMark).toHaveLength(3);
    expect(iconGlyphs.moreMark.every((shape) => shape.filled === true)).toBe(true);
  });
});

describe('the avatar tokens', () => {
  it('has one initials style and one glyph size per avatar size', () => {
    // The five sizes of the scale, and the exceptions: `tag`, the thumbnail of a dog tag, and `post`
    // and `postTag`, the author and the dog tag of a post card, and `slot`, a slot of the participants.
    const faces = [...Object.keys(avatarSizes), 'tag', 'post', 'postTag', 'slot'];
    expect(Object.keys(avatarInitials)).toEqual(faces);
    expect(Object.keys(avatarGlyphs)).toEqual(faces);
    const diameters = {
      ...avatarSizes,
      tag: dogTag.thumbnail,
      post: postCard.avatar,
      postTag: postCard.tag.thumbnail,
      slot: participantsBlock.slot,
    };
    for (const size of Object.keys(diameters) as (keyof typeof diameters)[]) {
      // The letters stay inside the circle, the glyph is smaller than the circle.
      expect(avatarInitials[size].lineHeight).toBeLessThan(diameters[size]);
      expect(iconSizes[avatarGlyphs[size]]).toBeLessThan(diameters[size]);
    }
  });

  it('has the stack ring, its overlap and the skeleton pulse', () => {
    expect(avatarStack).toEqual({ ring: 2, overlap: 0.3 });
    expect(skeletonPulse).toEqual({ low: 0.45, duration: 800 });
  });
});

describe('the walk detail tokens (mock-ups « Balade »)', () => {
  it('has the hero map, the sheet over it and its text metrics (iOS values in tests)', () => {
    expect(detailMap).toEqual({
      height: 244,
      overlap: 28,
      sheetPaddingTop: 20,
      stickerTop: -14,
      stickerLeft: 20,
      stickerClearance: 20,
      handleTop: 12,
      handleOpacity: 0.4,
      titleLineHeight: 30,
      organizerName: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
      mascotTilt: '-12deg',
    });
    // The sheet rises over the map by its own radius.
    expect(detailMap.overlap).toBe(radii.xl);
    expect(detailTopBar).toEqual({
      height: 48,
      iosTitle: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
      androidTitle: { fontSize: 20, lineHeight: 28, fontWeight: '500' },
    });
    expect(factTile).toEqual({
      height: 52,
      radius: 16,
      columns: [1.2, 1],
      label: { fontSize: 12, lineHeight: 16, fontWeight: '400' },
    });
    expect(compactSectionTitle).toEqual({ fontSize: 20, lineHeight: 26, fontWeight: '700' });
    expect(overMediaBlur).toEqual({ tint: 'default', intensity: 50 });
    expect(lightTheme.detailMap).toBe(detailMap);
    expect(darkTheme.factTile).toBe(factTile);
  });

  it.each([
    ['ios', 244, 20, 20, 48],
    ['android', 208, 24, 16, 64],
  ] as const)(
    'on %s the map is %p high, the sheet pads %p, the sticker is %p from its left, the bar %p',
    (os, mapHeight, paddingTop, stickerLeft, barHeight) => {
      jest.isolateModules(() => {
        const { Platform } = jest.requireActual<typeof import('react-native')>('react-native');
        jest.replaceProperty(Platform, 'OS', os);
        const tokens = jest.requireActual<typeof import('../tokens')>('../tokens');
        expect(tokens.detailMap.height).toBe(mapHeight);
        expect(tokens.detailMap.height - tokens.detailMap.overlap).toBe(os === 'ios' ? 216 : 180);
        expect(tokens.detailMap.sheetPaddingTop).toBe(paddingTop);
        expect(tokens.detailMap.stickerLeft).toBe(stickerLeft);
        expect(tokens.detailTopBar.height).toBe(barHeight);
      });
      jest.restoreAllMocks();
    },
  );

  it('has the sand participants block, its slots and the member rows (mock-ups « Balade, inscrit »)', () => {
    expect(lightColors).toMatchObject({
      participantsFill: lightColors.infoSoft,
      participantsCount: lightColors.info,
      participantsCaption: lightColors.info,
      slotEmptyOnSand: '#1F1A1773',
      slotEmptyGlyphOnSand: '#1F1A1773',
      slotMineGap: lightColors.background,
      memberRowHairline: '#1F1A1714',
    });
    expect(darkColors).toMatchObject({
      participantsFill: darkColors.surfaceMuted,
      participantsCount: darkColors.primary,
      participantsCaption: darkColors.textMuted,
      slotEmptyOnSand: '#6B5D50',
      slotEmptyGlyphOnSand: darkColors.textMuted,
      slotMineGap: darkColors.surfaceMuted,
      memberRowHairline: '#F6EEE224',
    });
    expect(participantsBlock).toEqual({
      slot: 34,
      rowTitle: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
      rowSubtitle: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
      lineGap: 10,
      threadGlyph: 22,
    });
    expect(lightTheme.participantsBlock).toBe(participantsBlock);
    // The count and the caption read on the block, light and dark.
    for (const colors of [lightColors, darkColors]) {
      expect(contrast(colors.participantsCount, colors.participantsFill)).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrast(colors.participantsCaption, colors.participantsFill)).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrast(colors.text, colors.participantsFill)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('has the colours of the buttons over the map, the compact bar and the empty slots', () => {
    expect(lightColors).toMatchObject({
      overMediaFill: '#14100D52',
      overMediaEdge: '#FFFFFF47',
      onOverMedia: '#FFFFFF',
      compactBarEdge: '#1F1A1714',
      slotEmpty: '#1F1A1759',
      slotEmptyGlyph: '#1F1A1759',
    });
    expect(darkColors).toMatchObject({
      overMediaFill: '#2A2420A8',
      overMediaEdge: '#FFFFFF24',
      onOverMedia: darkColors.text,
      compactBarEdge: '#FFFFFF24',
      slotEmpty: darkColors.border,
      slotEmptyGlyph: darkColors.textMuted,
    });
    expect(boxShadows).toMatchObject({
      overMedia: '0 8px 24px rgba(31,26,23,0.14)',
      overMediaOpaque: '0 2px 6px rgba(31,26,23,0.2)',
      compactBar: '0 8px 24px rgba(31,26,23,0.08)',
    });
    expect(darkBoxShadows).toMatchObject({
      overMedia: '0 8px 24px rgba(0,0,0,0.45)',
      overMediaOpaque: '0 6px 18px rgba(0,0,0,0.5)',
      compactBar: '0 8px 24px rgba(0,0,0,0.45)',
    });
  });

  it('draws the navigation arrow of « Itinéraire » from the mock-up', () => {
    expect(iconGlyphs.navigate).toEqual([{ path: 'M4 12 20 4l-8 16-2-6-6-2z' }]);
  });
});

describe('the walk form tokens (mock-ups « Formulaire »)', () => {
  it('has the preview block, the date row, the small map and the 36 stepper discs', () => {
    expect(walkForm.preview).toMatchObject({
      minHeight: 88,
      padding: 20,
      gap: 4,
      title: { fontSize: 20, lineHeight: 24 },
      date: { fontSize: 14, lineHeight: 20 },
      sticker: { height: 26, paddingHorizontal: 12, right: 16, bottom: 14 },
    });
    expect(walkForm.dateRow).toEqual({
      timeWidth: 96,
      durationWidth: 84,
      fieldPaddingHorizontal: 12,
      gap: 6,
    });
    expect(walkForm.mapPreview).toEqual({ height: 92, radius: 16 });
    expect(walkForm.stepperDisc).toBe(36);
    expect(walkForm.choiceChip).toMatchObject({
      paddingHorizontal: 14,
      gap: 6,
      label: { fontSize: 14, lineHeight: 20 },
    });
  });

  it('draws the switch of the weekly repeat as the 51 by 31 iOS shape', () => {
    expect(walkForm.switchTrack).toMatchObject({ width: 51, height: 31, thumb: 27, inset: 2 });
    // The thumb sits inside the track, with its inset on both sides.
    expect(walkForm.switchTrack.thumb + 2 * walkForm.switchTrack.inset).toBe(
      walkForm.switchTrack.height,
    );
  });

  it('insets the text of every field by 14', () => {
    expect(fieldBox.paddingHorizontal).toBe(14);
    expect(lightTheme.fieldBox).toBe(fieldBox);
    expect(darkTheme.walkForm).toBe(walkForm);
  });

  it('has the glyphs of the fields and the chips', () => {
    expect(iconGlyphs.chevronField).toEqual([{ path: 'M6 9l6 6 6-6', strokeWidth: 2 }]);
    expect(iconGlyphs.checkChip).toEqual([{ path: 'M5 12.5 10 17.5 19 7', strokeWidth: 2.4 }]);
    expect(iconGlyphs.minusField).toEqual([{ path: 'M6 12h12', strokeWidth: 2 }]);
    expect(iconGlyphs.plusField).toEqual([{ path: 'M6 12h12M12 6v12', strokeWidth: 2 }]);
    expect(iconGlyphs.calendarField.length).toBeGreaterThan(0);
  });
});
