/**
 * Design tokens. Identity « Uzu »: the coat of a Jack Russell. Warm off-white
 * background, fawn as primary (actions, active filters, pins, links), warm
 * black for text and strong elements (professional walks), sand for the soft
 * tints (information, selection, edges). The dark theme is its own palette: a
 * warm black background, a lighter fawn, off-white text (professional walks in
 * off-white). Text/background pairs meet WCAG AA, large text and meaningful
 * icons 3:1 (checked in `__tests__/theme.test.ts`). See ADR 0030.
 */

import { Platform, StyleSheet } from 'react-native';

export interface ColorTokens {
  /** Screen background. */
  background: string;
  /** Cards, inputs, sheets. */
  surface: string;
  /** Subtle filled areas (chips, pressed rows). */
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  /** Text and icons drawn on `primary`. */
  onPrimary: string;
  /** Low-emphasis primary tint (selected chip, tonal button). */
  primarySoft: string;
  /** Professional walks (« Pro » badge, edge of their card, their pin): the strong colour of the coat. */
  pro: string;
  /** Text and icons drawn on `pro`. */
  onPro: string;
  danger: string;
  onDanger: string;
  dangerSoft: string;
  success: string;
  /** Background of success badges (« Inscrit » capsule); `success` is drawn on it. */
  successSoft: string;
  warning: string;
  /** Background of warning badges and banners (« Bientôt complet »); `warning` is drawn on it. */
  warningSoft: string;
  info: string;
  /** Background of information badges and banners (sand). */
  infoSoft: string;
  /**
   * Fill of the button drawn inside a warm-black coat block (charter 4.7): in light the darker
   * warm brown of the tonal button on `pro`, in dark the `primarySoft` fill of the quiet block.
   */
  coatButton: string;
  /** Label and icon of the button inside a warm-black coat block; `coatButton` is behind it. */
  onCoatButton: string;
  /**
   * Translucent layer of a floating material (header over the map, menu): laid
   * over the system blur on iOS, alone (nearly opaque) where blur is not available.
   */
  materialTint: string;
  materialFallback: string;
  /**
   * Light tint of the system's Liquid Glass (untinted surfaces), so that it
   * leans towards the warm background rather than the green of the map.
   */
  glassTint: string;
  /** Light edge of a floating material drawn with the blur (iOS before Liquid Glass). */
  glassEdge: string;
  /**
   * Fill of the near-solid cream material of the tab bar capsule and the docked action bar on iOS
   * (mock-up: `rgba(251,246,236,0.72)` light, `rgba(42,36,32,0.66)` dark), laid over the system blur.
   */
  capsuleFill: string;
  /** 1 px edge of that material (mock-up: `rgba(255,255,255,0.7)` light, `0.14` dark). */
  capsuleEdge: string;
  /** 1 px edge of the round create button on iOS (mock-up: white at 35 % in light, 14 % in dark). */
  createEdge: string;
  /** Icon and label of an inactive tab (mock-up: warm black in light, `textMuted` in dark). */
  tabInactive: string;
  /** Active tab pill on iOS (mock-up: `rgba(156,86,38,0.14)` in light, `#453222` in dark). */
  tabPillIos: string;
  /** Active tab pill on Android (mock-up: sand `#E9C9A0` in light, `#453222` in dark). */
  tabPillAndroid: string;
  /** Icon and label of the active tab on Android (warm black in light, `#E0A06C` in dark). */
  tabActiveAndroid: string;
  /** Hairline between rows of a material (menu items, under a floating header). */
  separator: string;
  /**
   * Hairline between the conversation rows of the Discussions tab, lighter than `border` (mock-up:
   * `#EFE4D4` in light, `rgba(246,238,226,0.14)` in dark).
   */
  rowHairline: string;
  /**
   * Fill of the map's results panel (mock-up « Carte »: `#FBF6EC` in light, the `surface` `#2A2420`
   * in dark, where the screen background would be too dark under the cards).
   */
  panel: string;
  /** Fill of a result card on that panel (mock-up: `#FFFDF9` in light, `#362F29` in dark). */
  panelCard: string;
  /**
   * The glyph of the carer mark on its soft disc and in its chip (mock-up « Carte »: `#3B6B34` in
   * light, `#B5CC8A` in dark; the disc is `successSoft`).
   */
  carerMark: string;
  /**
   * The round buttons floating over the hero map of a detail screen on iOS (`IconButton`
   * `overMedia`, mock-ups « Balade »): the dark glass fill laid over the blur (`rgba(20,16,13,0.32)`
   * light, `rgba(42,36,32,0.66)` dark), its 1 px edge and the glyph (white, `text` in dark).
   */
  overMediaFill: string;
  overMediaEdge: string;
  onOverMedia: string;
  /** Bottom edge of the compact title bar of a scrolled detail screen on iOS (`rgba(31,26,23,0.08)` light). */
  compactBarEdge: string;
  /** Empty slot of the slots summary: its dashed ring and its outline paw (`rgba(31,26,23,0.35)` light). */
  slotEmpty: string;
  slotEmptyGlyph: string;
  /**
   * The sand participants block of a walk with dogs in (mock-ups « Balade, inscrit »): its fill
   * (`#E9C9A0` light, `#362F29` dark), the count « 3 / 8 » (`#5C3A1C`, `#E0A06C` dark) and the line
   * « 5 places restantes » (`#5C3A1C`, `#BFAE9A` dark).
   */
  participantsFill: string;
  participantsCount: string;
  participantsCaption: string;
  /** Empty slot on that block: dashed ring and outline paw (`rgba(31,26,23,0.45)` light; `#6B5D50` and `#BFAE9A` dark). */
  slotEmptyOnSand: string;
  slotEmptyGlyphOnSand: string;
  /** Between the member's own dog and its fawn ring in the slots (`#FBF6EC` light, the block's `#362F29` dark). */
  slotMineGap: string;
  /** Hairline between the member rows of a walk (`rgba(31,26,23,0.08)` light, `rgba(246,238,226,0.14)` dark). */
  memberRowHairline: string;
  /**
   * Map markers other than walks (walks keep `primary`, or `pro` for professional ones), ADR 0054.
   * Each kind also has its own glyph: the colour is never the only cue. `pinX` is the mark
   * (and the dashed ring of an approximate marker), `onPinX` the glyph drawn on it.
   */
  /** Member available to look after dogs (house). */
  pinCarer: string;
  onPinCarer: string;
  /** Kennel and other professional (building): one family, one chip. */
  pinBusiness: string;
  onPinBusiness: string;
  /** Club and educator (school). */
  pinClub: string;
  onPinClub: string;
  /** Published care request (raised hand). */
  pinRequest: string;
  onPinRequest: string;
}

export const lightColors: ColorTokens = {
  background: '#FBF6EC',
  surface: '#FFFDF9',
  surfaceMuted: '#F3EADC',
  border: '#E3D3BC',
  text: '#1F1A17',
  textMuted: '#62564A',
  primary: '#9C5626',
  onPrimary: '#FFFFFF',
  primarySoft: '#F5E8D7',
  pro: '#1F1A17',
  onPro: '#FBF6EC',
  danger: '#A8322A',
  onDanger: '#FFFFFF',
  dangerSoft: '#F8E0D9',
  success: '#4A6326',
  successSoft: '#E4ECD3',
  warning: '#7A4F00',
  warningSoft: '#F6E3B8',
  info: '#5C3A1C',
  infoSoft: '#E9C9A0',
  coatButton: '#3A291B',
  onCoatButton: '#E9C9A0',
  materialTint: '#FBF6EC99',
  materialFallback: '#FBF6ECF2',
  glassTint: '#FBF6EC99',
  glassEdge: '#FFFFFFB3',
  capsuleFill: '#FBF6ECB8',
  capsuleEdge: '#FFFFFFB3',
  createEdge: '#FFFFFF59',
  tabInactive: '#1F1A17',
  tabPillIos: '#9C562624',
  tabPillAndroid: '#E9C9A0',
  tabActiveAndroid: '#1F1A17',
  separator: '#1F1A1726',
  rowHairline: '#EFE4D4',
  panel: '#FBF6EC',
  panelCard: '#FFFDF9',
  carerMark: '#3B6B34',
  overMediaFill: '#14100D52',
  overMediaEdge: '#FFFFFF47',
  onOverMedia: '#FFFFFF',
  compactBarEdge: '#1F1A1714',
  slotEmpty: '#1F1A1759',
  slotEmptyGlyph: '#1F1A1759',
  participantsFill: '#E9C9A0',
  participantsCount: '#5C3A1C',
  participantsCaption: '#5C3A1C',
  slotEmptyOnSand: '#1F1A1773',
  slotEmptyGlyphOnSand: '#1F1A1773',
  slotMineGap: '#FBF6EC',
  memberRowHairline: '#1F1A1714',
  pinCarer: '#3B6B34',
  onPinCarer: '#FFFFFF',
  pinBusiness: '#2B5A8A',
  onPinBusiness: '#FFFFFF',
  pinClub: '#76418C',
  onPinClub: '#FFFFFF',
  pinRequest: '#A3365F',
  onPinRequest: '#FFFFFF',
};

export const darkColors: ColorTokens = {
  background: '#1E1A17',
  surface: '#2A2420',
  surfaceMuted: '#362F29',
  border: '#4D4239',
  text: '#F6EEE2',
  textMuted: '#BFAE9A',
  primary: '#E0A06C',
  onPrimary: '#24140A',
  primarySoft: '#453222',
  pro: '#F3EADB',
  onPro: '#1F1A17',
  danger: '#F2B3A8',
  onDanger: '#5A1610',
  dangerSoft: '#542922',
  success: '#B5CC8A',
  successSoft: '#333D25',
  warning: '#EEC36E',
  warningSoft: '#493A1E',
  info: '#E9C9A0',
  infoSoft: '#46382B',
  coatButton: '#453222',
  onCoatButton: '#E0A06C',
  materialTint: '#2A2420A6',
  materialFallback: '#2A2420F2',
  glassTint: '#1E1A1740',
  glassEdge: '#FFFFFF2E',
  capsuleFill: '#2A2420A8',
  capsuleEdge: '#FFFFFF24',
  createEdge: '#FFFFFF24',
  tabInactive: '#BFAE9A',
  tabPillIos: '#453222',
  tabPillAndroid: '#453222',
  tabActiveAndroid: '#E0A06C',
  separator: '#F6EEE226',
  rowHairline: '#F6EEE224',
  panel: '#2A2420',
  panelCard: '#362F29',
  carerMark: '#B5CC8A',
  overMediaFill: '#2A2420A8',
  overMediaEdge: '#FFFFFF24',
  onOverMedia: '#F6EEE2',
  compactBarEdge: '#FFFFFF24',
  slotEmpty: '#4D4239',
  slotEmptyGlyph: '#BFAE9A',
  participantsFill: '#362F29',
  participantsCount: '#E0A06C',
  participantsCaption: '#BFAE9A',
  slotEmptyOnSand: '#6B5D50',
  slotEmptyGlyphOnSand: '#BFAE9A',
  slotMineGap: '#362F29',
  memberRowHairline: '#F6EEE224',
  pinCarer: '#9DCB8D',
  onPinCarer: '#10240C',
  pinBusiness: '#93BBE8',
  onPinBusiness: '#0E1F33',
  pinClub: '#D2A8E3',
  onPinClub: '#2A1236',
  pinRequest: '#F2A6C5',
  onPinRequest: '#3A0F22',
};

/** Spacing scale, in points. Use these instead of raw numbers. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radii = {
  /** Thumbnails, inner elements. */
  sm: 8,
  /** Fields, photos and map strips inside a card or a block. */
  md: 12,
  /** Cards, grouped list cards. */
  lg: 20,
  /** Coat blocks, sheets, the sheet rising over a map (charter 3.4). */
  xl: 28,
  /** Every button, chip, badge, segmented control, tab bar capsule. */
  pill: 999,
} as const;

/** Minimum touch target by platform: Apple HIG 44 pt on iOS, Material 48 dp on Android (charter 3.5). */
export const touchTargets = { ios: 44, android: 48 } as const;

/** Touch target of the running platform: 44 on iOS, 48 on anything else. */
export const touchTarget: number = Platform.OS === 'ios' ? touchTargets.ios : touchTargets.android;

/**
 * Visible height of a control, three only (charter 3.5). A control drawn at
 * `sm` keeps a touch target of `touchTarget` through `hitSlop` or padding.
 * Floating controls on their material (filter pill, « Créer », « Ma position »)
 * use `md`, centred in a touch area of `touchTarget`; they are capsules: their
 * corner radius is half of it.
 */
export const controlHeights = {
  /** Filter chips, actions inside a row or a card, segments of a segmented control. */
  sm: 36,
  /** Secondary buttons, icon buttons, floating controls, form choice chips, segmented track. */
  md: 44,
  /** The primary action, fields. */
  lg: 52,
} as const;

/** Row heights (charter 3.5). */
export const rowHeights = {
  /** One line of text (settings row, switch row). */
  md: 56,
  /** Avatar 44 and two lines (person, dog, conversation). */
  lg: 68,
} as const;

/**
 * The widest a running text is read at, in points (about 70 characters of `body`): a legal text on a
 * wide screen (tablet, large Android) keeps this column, centred. Not a charter number: the charter
 * says nothing of a reading width.
 */
export const readingWidth = 640;

/** Diameter of the round create button of the tab bar (charter 4.18). */
export const createButtonSize = 56;

/**
 * The floating tab bar (charter 4.18, ADR 0068): a capsule of `height` with an inner `padding`,
 * `spacing.lg` from the screen sides, the round create button (`createButtonSize`) `createGap` to
 * its right. Android keeps it `bottomGap` above the gesture or button navigation; iOS sets it on
 * the home indicator's inset, or `bottomGap` above the edge where there is none.
 */
export const tabBar = {
  /** Height of the capsule; its radius is half of it (a capsule, `radii.pill`). */
  height: 64,
  /** Between the capsule's edge and the active tab's pill (concentric radii: 32 − 4 = 28). */
  padding: 4,
  /** Between the capsule and the create button. */
  createGap: 10,
  /** Between the bar and the system navigation below it. */
  bottomGap: 12,
  /**
   * The width the four labels need side by side, at the normal text size: below it (a narrow
   * screen, or larger text), the tabs show their icons only, their names stay for screen readers.
   */
  labelsMinWidth: 216,
  /** Smallest a label may shrink to fit its tab before it would be cut. */
  labelMinScale: 0.85,
  /** Between a tab's icon and its label. */
  iconGap: 2,
  /** Stroke of the tab icons, drawn in a 24 box (`iconStroke`). */
  iconStroke: 1.8,
  /** Where the unread badge sits on the icon: from the top of the tab, and from the icon's centre. */
  badgeTop: 4,
  badgeOffsetX: 6,
} as const;

/** Top corner radius of the docked action bar on iOS (mock-up: 24); on Android the bar is square. */
export const dockRadius = 24;

/**
 * Labels of the tabs, from the mock-ups (not text roles: `Text` does not take them): iOS 10/12/600
 * for every tab, Android 11/14 with 500 inactive and 700 active.
 */
export const tabLabels = {
  ios: { fontSize: 10, lineHeight: 12, fontWeight: '600' },
  android: { fontSize: 11, lineHeight: 14, fontWeight: '500' },
  androidActive: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
} as const;

/**
 * The unread badge of a tab (mock-up): 18 at least, radius 9, a 2 px ring in the colour of the bar
 * under it, 11/14/700. The ring is inside the 18: the red disc is 14.
 */
export const tabBadge = {
  size: 18,
  ring: 2,
  paddingHorizontal: 5,
  label: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
} as const;

/** One shape of a drawn glyph: a path, or a rounded rectangle. */
export type GlyphShape = (
  | { path: string }
  | { rect: { x: number; y: number; width: number; height: number; rx: number } }
  | { ellipse: { cx: number; cy: number; rx: number; ry: number } }
  | { circle: { cx: number; cy: number; r: number } }
) & {
  /** Stroke of this shape when it is not `tabBar.iconStroke` (the paw of a row is 1.6, a check 2). */
  strokeWidth?: number;
  /** Drawn filled with the icon colour and no stroke (the paw); outline otherwise. */
  filled?: boolean;
};

/**
 * Icons drawn from the SVG paths of the mock-ups (24 box, outline, `tabBar.iconStroke`, round caps
 * and joins), the same on iOS and Android: the four tabs. The symbols above stay for everything else.
 */
export const iconGlyphs = {
  tabMap: [
    { path: 'M9 4.5 3.5 6.5v13l5.5-2 6 2 5.5-2v-13l-5.5 2-6-2z' },
    { path: 'M9 4.5v13M15 6.5v13' },
  ],
  tabFeed: [
    { rect: { x: 4, y: 3.5, width: 16, height: 17, rx: 3.5 } },
    { path: 'M8 8.5h8M8 12.5h8M8 16.5h5' },
  ],
  tabInbox: [{ path: 'M20 11.5a8 8 0 0 1-11.7 7.1L4 19.8l1.2-4A8 8 0 1 1 20 11.5z' }],
  tabProfile: [
    { path: 'M12 4.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8z' },
    { path: 'M4.5 20a7.5 7.5 0 0 1 15 0' },
  ],
  // The profile (mock-up M-Profil): leading icons of the activity rows, the header and the links.
  /** « Balades faites »: a route between two points. */
  rowRoute: [
    { circle: { cx: 6, cy: 18, r: 2.2 } },
    { circle: { cx: 18, cy: 6, r: 2.2 } },
    { path: 'M8.2 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.8' },
  ],
  /** « Compagnons de balade »: the paw, outlined thinner (1.6) than the other icons. */
  rowPaw: [
    { ellipse: { cx: 6, cy: 10, rx: 2, ry: 2.6 }, strokeWidth: 1.6 },
    { ellipse: { cx: 10, cy: 6, rx: 2, ry: 2.7 }, strokeWidth: 1.6 },
    { ellipse: { cx: 14, cy: 6, rx: 2, ry: 2.7 }, strokeWidth: 1.6 },
    { ellipse: { cx: 18, cy: 10, rx: 2, ry: 2.6 }, strokeWidth: 1.6 },
    {
      path: 'M12 11c-3 0-5.5 3-5.5 5.6 0 1.6 1.2 2.4 2.6 2.4 1.1 0 1.9-.5 2.9-.5s1.8.5 2.9.5c1.4 0 2.6-.8 2.6-2.4C17.5 14 15 11 12 11z',
      strokeWidth: 1.6,
    },
  ],
  /** « Mes amis ». */
  rowFriends: [
    { circle: { cx: 9, cy: 8.5, r: 3.5 } },
    { path: 'M2.5 20a6.5 6.5 0 0 1 13 0' },
    { path: 'M15.5 5.2a3.5 3.5 0 0 1 0 6.6M17.5 14.2a6.5 6.5 0 0 1 4 5.8' },
  ],
  /** « Photos ». */
  rowPhotos: [
    { rect: { x: 3.5, y: 4.5, width: 17, height: 15, rx: 3 } },
    { circle: { cx: 9, cy: 10, r: 1.8 } },
    { path: 'M20.5 16l-5-5-8.5 8.5' },
  ],
  /** « Souvenirs »: a heart. */
  rowSouvenirs: [
    {
      path: 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z',
    },
  ],
  /** « Je peux garder des chiens »: a house. */
  rowCarer: [{ path: 'M4 11l8-6.5 8 6.5V20H4z' }, { path: 'M9.5 20v-5h5v5' }],
  /** « Avis reçus » (not in the mock-up: a star in the same hand). */
  rowReviews: [
    { path: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z' },
  ],
  /** « Trouver une organisation ». */
  rowSearch: [{ circle: { cx: 11, cy: 11, r: 6.5 } }, { path: 'M16 16l4.5 4.5' }],
  /** « Créer une organisation ». */
  rowPlus: [{ path: 'M12 5v14M5 12h14' }],
  /** « + Ajouter un chien »: a plus drawn at 2. */
  plusStrong: [{ path: 'M12 5v14M5 12h14', strokeWidth: 2 }],
  /** The calendar of the date field of the walk form (mock-ups « Formulaire »), drawn at 1.8. */
  calendarField: [
    { rect: { x: 3.5, y: 5, width: 17, height: 15.5, rx: 2.5 } },
    { path: 'M3.5 10h17M8 3v4M16 3v4' },
  ],
  /** The chevron of the time and duration fields of the walk form, drawn at 2. */
  chevronField: [{ path: 'M6 9l6 6 6-6', strokeWidth: 2 }],
  /** The check of a selected form choice chip (mock-ups « Formulaire »): 2.4. */
  checkChip: [{ path: 'M5 12.5 10 17.5 19 7', strokeWidth: 2.4 }],
  /** The minus and the plus of the stepper's discs (mock-ups « Formulaire »): 12 long, drawn at 2. */
  minusField: [{ path: 'M6 12h12', strokeWidth: 2 }],
  plusField: [{ path: 'M6 12h12M12 6v12', strokeWidth: 2 }],
  /** « Actif récemment »: a check drawn at 2. */
  checkStrong: [{ path: 'M5 12.5l4.5 4.5L19 7.5', strokeWidth: 2 }],
  /** The commune line of a profile. */
  mapPin: [
    { path: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z' },
    { circle: { cx: 12, cy: 10, r: 2.3 } },
  ],
  /** « Modifier mon profil ». */
  editPencil: [{ path: 'M4 20h4L19 9l-4-4L4 16v4z' }, { path: 'M13.5 6.5l4 4' }],
  /** The filled paw of the mock-ups: walk avatar, « Balades » chip, kicker of a walk, next-walk kicker. */
  pawMark: [
    { ellipse: { cx: 6, cy: 10, rx: 2, ry: 2.6 }, filled: true },
    { ellipse: { cx: 10, cy: 6, rx: 2, ry: 2.7 }, filled: true },
    { ellipse: { cx: 14, cy: 6, rx: 2, ry: 2.7 }, filled: true },
    { ellipse: { cx: 18, cy: 10, rx: 2, ry: 2.6 }, filled: true },
    {
      path: 'M12 11c-3 0-5.5 3-5.5 5.6 0 1.6 1.2 2.4 2.6 2.4 1.1 0 1.9-.5 2.9-.5s1.8.5 2.9.5c1.4 0 2.6-.8 2.6-2.4C17.5 14 15 11 12 11z',
      filled: true,
    },
  ],
  /** The outline person of the « Privées » chip. */
  personMark: [
    { path: 'M12 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z' },
    { path: 'M5.5 19.5a6.5 6.5 0 0 1 13 0' },
  ],
  /** The outline house of a carer (care conversation avatar, « Gardiens » chip, carer row). */
  houseMark: [
    { path: 'M4 11.5 12 5l8 6.5' },
    { path: 'M6 10v9.5h12V10' },
    { path: 'M10 19.5v-5h4v5' },
  ],
  /** The « Agenda » button over a map. */
  calendarMark: [
    { rect: { x: 4, y: 5.5, width: 16, height: 14.5, rx: 3 } },
    { path: 'M4 10h16M8.5 3.5v4M15.5 3.5v4' },
  ],
  /** The « Ma position » button over a map: the arrow of a position. */
  locateMark: [{ path: 'M20 4 4 10.5l7 2.5 2.5 7z' }],
  /** The « … » of a post header: three filled dots. */
  moreMark: [
    { circle: { cx: 5.5, cy: 12, r: 1.7 }, filled: true },
    { circle: { cx: 12, cy: 12, r: 1.7 }, filled: true },
    { circle: { cx: 18.5, cy: 12, r: 1.7 }, filled: true },
  ],
  /** The « Filtres » chip: two sliders. */
  slidersMark: [
    { path: 'M4 7h9M17 7h3M4 17h3M11 17h9' },
    { circle: { cx: 15, cy: 7, r: 2 } },
    { circle: { cx: 9, cy: 17, r: 2 } },
  ],
  /** The magnifier of the map's search field. */
  searchMark: [{ circle: { cx: 11, cy: 11, r: 6.5 } }, { path: 'M16 16l4 4' }],
  /** « Itinéraire » of the « Rendez-vous » block (mock-ups « Balade »): the navigation arrow. */
  navigate: [{ path: 'M4 12 20 4l-8 16-2-6-6-2z' }],
} as const satisfies Record<string, readonly GlyphShape[]>;

/**
 * The conversation row of the Discussions tab (mock-up `M-Discussions`): the title and the time on
 * one baseline-aligned line, the preview and the unread count on the next. Not text roles: `Text`
 * does not take them.
 */
export const conversationRow = {
  /** Between the title line and the preview line. */
  lineGap: 2,
  /** Between the title and the time, between the preview and the unread count. */
  metaGap: 8,
  /** The glyph (paw, house) drawn in the 44 avatar circle of a walk or a care conversation. */
  glyph: 22,
  title: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  preview: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  previewUnread: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  /** The unread count: 20 high, padded 6, 12/700 (`badgeSizes.count` is its height). */
  badge: {
    paddingHorizontal: 6,
    label: { fontSize: 12, lineHeight: 20, fontWeight: '700' },
  },
} as const;

/**
 * The « Ta prochaine balade » block at the top of the Discussions tab (mock-up `M-Discussions`):
 * 96 high, radius `radii.xl`, a title in the display face, then the kicker and the date at the left
 * of a pill that opens the walk's discussion.
 */
export const nextWalkCard = {
  minHeight: 96,
  paddingTop: 14,
  paddingBottom: 10,
  /** Title in the display face (not the `heading` role: 20/24, letter spacing as everywhere). */
  title: { fontSize: 20, lineHeight: 24 },
  /** The line under the title: the kicker and date, and the pill. */
  bodyHeight: 44,
  /** Between the paw and « Ta prochaine balade ». */
  kickerGap: 6,
  /** The drawn pill (36 = `controlHeights.sm`), label 14/20/600. */
  pill: {
    paddingHorizontal: 14,
    label: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  },
} as const;

/** The line under a tab title (« Trois discussions à renifler. »), 15/20 regular. Not a text role. */
export const screenCaption = { fontSize: 15, lineHeight: 20, fontWeight: '400' } as const;

/** The fade at the end of the Discussions chip row: 48 wide, opaque from 85 % (mock-up). */
export const chipFade = { width: 48, solidStop: 0.85 } as const;

/** Avatar diameters (charter 3.5). */
export const avatarSizes = {
  /** Stack, label. */
  xs: 24,
  /** Message bubble, comment, participant slot. */
  sm: 32,
  /** List row, author of a souvenir, organiser, dog selector. */
  md: 44,
  /** Dog card. */
  lg: 64,
  /** Profile header. */
  xl: 96,
} as const;

/** Icon sizes, stroke icons on a 24 grid (charter 3.5). */
export const iconSizes = {
  /** In a caption or a badge. */
  sm: 16,
  /** In a button or a chip. */
  md: 20,
  /** Navigation, tabs, row icon. */
  lg: 24,
  /** Highlight. */
  xl: 32,
} as const;

export type AvatarSize = keyof typeof avatarSizes;
export type IconSize = keyof typeof iconSizes;
/**
 * `Avatar` also draws the 20 thumbnail inside a dog tag (`dogTag.thumbnail`), the author and dog tag
 * of a post card (`postCard`) and the 34 slot of the participants summary (`participantsBlock.slot`),
 * exceptions to the scale.
 */
export type AvatarFaceSize = AvatarSize | 'tag' | 'post' | 'postTag' | 'slot';

/**
 * Letters of an avatar without a photo, by avatar size (charter 4.11): about 40 % of the diameter,
 * bold. They sit in a fixed circle, so they do not follow the system text size.
 */
export const avatarInitials = {
  xs: { fontSize: 10, lineHeight: 13, fontWeight: '700' },
  sm: { fontSize: 13, lineHeight: 16, fontWeight: '700' },
  md: { fontSize: 18, lineHeight: 23, fontWeight: '700' },
  lg: { fontSize: 26, lineHeight: 33, fontWeight: '700' },
  xl: { fontSize: 38, lineHeight: 48, fontWeight: '700' },
  /** The thumbnail of a dog tag (`dogTag.thumbnail`). */
  tag: { fontSize: 8, lineHeight: 10, fontWeight: '700' },
  /** The author of a post (`postCard.avatar`, 40). */
  post: { fontSize: 16, lineHeight: 20, fontWeight: '700' },
  /** The thumbnail of the dog tag of a post (`postCard.tag.thumbnail`, 24). */
  postTag: { fontSize: 10, lineHeight: 13, fontWeight: '700' },
  /** A slot of the participants summary (`participantsBlock.slot`). */
  slot: { fontSize: 14, lineHeight: 18, fontWeight: '700' },
} as const satisfies Record<
  AvatarFaceSize,
  { fontSize: number; lineHeight: number; fontWeight: '700' }
>;

/** Icon drawn in the circle of an avatar without a photo or a name (the paw, a building), by avatar size. */
export const avatarGlyphs = {
  xs: 'sm',
  sm: 'sm',
  md: 'md',
  lg: 'xl',
  xl: 'xl',
  tag: 'sm',
  post: 'md',
  postTag: 'sm',
  slot: 'sm',
} as const satisfies Record<AvatarFaceSize, IconSize>;

/** `AvatarStack` (charter 4.11): the ring that cuts each picture from its neighbour, and the overlap. */
export const avatarStack = {
  /** Width of the ring, in the colour of what is behind the stack. */
  ring: 2,
  /** Share of a diameter covered by the next picture. */
  overlap: 0.3,
} as const;

/** Pulse of the skeleton blocks (opacity between 1 and `low`, one cycle of two `duration`). */
export const skeletonPulse = {
  low: 0.45,
  duration: 800,
} as const;

/** Heights of the badges (charter 4.5): minimums, they grow with the text. */
export const badgeSizes = {
  /** `Badge`: capsule with a `captionStrong` label. */
  badge: 24,
  /** `CountBadge`: a circle, grown into a capsule for two digits. */
  count: 20,
  /** `StickerBadge`. */
  sticker: 28,
} as const;

/**
 * The dog tag chip (charter 4.4): 28 high, not a button, with a round thumbnail of 20 inside (an
 * exception to `avatarSizes`).
 */
export const dogTag = {
  height: 28,
  thumbnail: 20,
} as const;

/** The sticker badge's own drawing (charter 4.5, ADR 0066 decisions 15 and 16). */
export const stickerBadge = {
  /** Slant, in the string form `transform` takes. */
  rotation: '-2deg',
  /** Offset of the hard shadow, both ways, no blur. */
  shadowOffset: 2,
  /** Opacity of the hard shadow in dark, where it is drawn in `info`; in light it is solid `text`. */
  darkShadowOpacity: 0.55,
} as const;

/**
 * Marks drawn on a round avatar (charter 4.12, 4.13): the fawn ring of a selected dog or of the
 * member's own dog, and the round check of a selected dog in the dog selector.
 */
export const avatarMarks = {
  /** Width of the ring around the avatar. */
  ring: 2,
  /** Diameter of the check disc at the bottom right of a selected avatar (mock-ups « Balade »: 18). */
  check: 18,
} as const;

/**
 * Sides of the mascot (charter 4.21): the drawing is square, whatever the expression. `sm` is the
 * small form of a section (charter 4.14), `md` the one next to a line of text (40 to 56), `lg` the
 * empty state.
 */
export const mascotSizes = {
  /**
   * The mascot at the top left of the profile (mock-up: the head drawn 32 by 33; the square holds
   * the drawing's margin, hence 35).
   */
  xs: 35,
  sm: 44,
  md: 56,
  lg: 96,
  /** The feed greeting (mock-up M-Fil: the head drawn 48 wide; the square holds the drawing's margin, hence 52). */
  greeting: 52,
} as const;

/**
 * Colours of the mascot's drawing (the SVG files of `assets/brand/`, charter 4.21). The mascot keeps
 * its own colours in dark: they are not theme roles. `fawn` and `brown` are the colours of `primary`
 * and `info` in light, `cream` that of `surface`, `black` that of `text`, written out so that a theme
 * change never moves the drawing.
 */
export const mascotColors = {
  /** Cheeks and ears. */
  fawn: '#9C5626',
  /** Inner side of the ears. */
  brown: '#5C3A1C',
  /** Head, blaze, muzzle and the light in the eyes. */
  cream: '#FFFDF9',
  /** Cap. */
  black: '#1F1A17',
  /** Eyes, nose and mouth. */
  ink: '#14100D',
  /** Tongue of the « happy » expression. */
  tongue: '#D9705F',
} as const;

/**
 * A photo is looked at on black, in both themes, as in the system's own viewers (`PhotoViewer`): the
 * viewer's own colours, not theme roles.
 */
export const viewerColors = {
  background: '#000000',
  foreground: '#FFFFFF',
  /** The close button's circle on the black: a white veil, so that the white cross reads in both themes. */
  control: 'rgba(255, 255, 255, 0.22)',
} as const;

/** The coat block's own measures (charter 4.7). */
export const coatBlock = {
  /** Height of the map strip slot (« about 96 »). */
  stripHeight: 96,
  /** Opacity of the `primary` outline of the button in the dark warm-black block (ADR 0066 decision 15). */
  darkButtonOutlineOpacity: 0.4,
  /**
   * The `split` layout (the « Rendez-vous » block, mock-ups « Balade »): the day and the time in the
   * display face, 26/30, and the 2 between the kicker and the day under it.
   */
  splitTitle: { fontSize: 26, lineHeight: 30, fontWeight: '800' },
  kickerGap: 2,
  /**
   * The roomier layout of the feed's new walk (`CoatBlock` `layout="feed"`, mock-up M-Fil): padding
   * 20, the title group, the map group and the button 14 apart.
   */
  feed: {
    padding: 20,
    groupGap: 14,
    /** Between the kicker, the title and the date line. */
    titleGap: 4,
    /** Between the paw and the kicker's words. */
    kickerGap: 6,
    /** Between the map strip and the place line. */
    mapGap: 8,
    /** Corner of the map strip. */
    stripRadius: 16,
    /** From the top and the right of the strip to the sticker badge's face. */
    stickerInset: 10,
    /** The label of the button across the block: 16 / 20 / 600. */
    buttonLabel: { fontSize: 16, lineHeight: 20, fontWeight: '600' },
  },
} as const;

/**
 * The post card of the feed (a souvenir, mock-up M-Fil): a 68 high header with a 40 avatar and a
 * bare « … » of 44, two photos 180 high 2 apart, and one row of reactions (paw, comments) with the
 * dog tag pushed to the right.
 */
export const postCard = {
  headerHeight: 68,
  /** Between the « … » button and the card's right edge. */
  headerPaddingRight: 8,
  /** The author's picture (`Avatar` size `post`). */
  avatar: 40,
  /** The glyphs of the card: the « … », the paw and the comment bubble. */
  glyph: 22,
  /** Height of the photos of a pair, and the gap between them. */
  photoHeight: 180,
  photoGap: 2,
  /** A reaction (paw, comments): 10 each side, 6 between its glyph and its count; 4 between reactions. */
  reactionPadding: 10,
  reactionGap: 6,
  reactionsGap: 4,
  /** The dog tag of the reaction row (`Chip` kind `dog`): 32 high, a thumbnail of 24 (`Avatar` size `postTag`). */
  tag: {
    height: 32,
    thumbnail: 24,
    paddingLeft: 4,
    paddingRight: 12,
    gap: 6,
  },
} as const;

/**
 * The `tile` facts of a walk (mock-ups « Balade »): cells of 52, radius 16, label 12/16, two columns
 * of 1.2 and 1 shares of the width.
 */
export const factTile = {
  height: 52,
  radius: 16,
  columns: [1.2, 1],
  label: { fontSize: 12, lineHeight: 16, fontWeight: '400' },
} as const;

/** Section titles of the walk page (Description, Règles, Participants, Discussion): 20/26/700. */
export const compactSectionTitle = { fontSize: 20, lineHeight: 26, fontWeight: '700' } as const;

/** Measures of the profile screens that no other scale holds (charter 6.4, mock-up M-Profil). */
export const profileLayout = {
  /** The row of the header: the avatar (96) and its column of text, 12 taller than the avatar. */
  headerRowHeight: 108,
  /** Horizontal padding of an interest tag (28 high, capsule). */
  interestTagPadding: 10,
  /** Columns of the dog tiles of « Mes chiens ». */
  dogColumns: 2,
} as const;

/** The box of every field (charter 4.10). */
export const fieldBox = {
  /** Space between a field's border and its text (mock-ups « Formulaire »: 14). */
  paddingHorizontal: 14,
} as const;

/**
 * The walk form's own measures (mock-ups « Formulaire »): what the scales of the charter do not
 * hold. The colours are roles of the theme.
 */
export const walkForm = {
  /** The preview block at the top: 88 high at least, padding 20, the lines 4 apart. */
  preview: {
    minHeight: 88,
    padding: 20,
    gap: 4,
    /** Title in the display face, 20/24 (not the `heading` 22/28). */
    title: { fontSize: 20, lineHeight: 24 },
    /** The date line: 14/20. */
    date: { fontSize: 14, lineHeight: 20 },
    /** The « Aperçu » sticker: 26 high, 12 each side, 16 from the right and 14 from the bottom. */
    sticker: { height: 26, paddingHorizontal: 12, right: 16, bottom: 14 },
  },
  /**
   * The date, time and duration row: the date takes what is left, the time 96 and the duration 84
   * (a duration with minutes, « 1 h 30 », widens its column to fit); 8 between the columns.
   */
  dateRow: { timeWidth: 96, durationWidth: 84, fieldPaddingHorizontal: 12, gap: 6 },
  /** The small map under the meeting point label: 92 high, radius 16. */
  mapPreview: { height: 92, radius: 16 },
  /** The disc of a stepper button, inside its 44 touch target. */
  stepperDisc: 36,
  /** The form choice chip (« Gabarits admis »): 36 high, 14 each side, label 14/600, check 16. */
  choiceChip: { paddingHorizontal: 14, gap: 6, label: { fontSize: 14, lineHeight: 20 } },
  /** The switch of a bordered switch row: 51 by 31, a 27 thumb 2 from the edge, its soft shadow. */
  switchTrack: {
    width: 51,
    height: 31,
    thumb: 27,
    inset: 2,
    shadow: '0 2px 4px rgba(31, 26, 23, 0.25)',
  },
} as const;

/** The map that places a point in a form (the meeting point of a walk, the area of a profile). */
export const mapPicker = {
  height: 240,
} as const;

/**
 * The map at the top of the walk page, under the status bar, edge to edge, and the sheet rising over
 * it (mock-ups « Balade »).
 */
export const detailMap = {
  /** Height of the map, status bar included: 244 on iOS, 208 on Android. */
  height: Platform.OS === 'ios' ? 244 : 208,
  /** How far the sheet rises over the bottom of the map: its top radius (`radii.xl`). */
  overlap: 28,
  /** Padding above the content of the sheet: 20 on iOS, 24 on Android (under the drag handle). */
  sheetPaddingTop: Platform.OS === 'ios' ? 20 : 24,
  /** The sticker badge astride the top edge of the sheet: 14 above it, 20 (iOS) or 16 (Android) from its left. */
  stickerTop: -14,
  stickerLeft: Platform.OS === 'ios' ? 20 : 16,
  /**
   * Android only: how far above the sheet the Google logo must sit to clear the sticker badge (its
   * 14 above the edge, its tilt, a small gap). The map is padded at the bottom by `overlap`, plus
   * this when the walk has the sticker, so the logo stays whole and visible (Google's terms).
   */
  stickerClearance: 20,
  /** The drag handle of the sheet on Android (`sheet` size): 12 from its top, `textMuted` at 40 %. */
  handleTop: 12,
  handleOpacity: 0.4,
  /** The title of the sheet: `title` on a line of 30 (mock-up 28/30). */
  titleLineHeight: 30,
  /** The name of the organiser row, 16/22/600. */
  organizerName: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  /** The mascot of the empty participants line, slanted. */
  mascotTilt: '-12deg',
} as const;

/**
 * The round buttons over the hero map on iOS (`IconButton` `overMedia`): the system blur under
 * `overMediaFill` (the mock-up's `blur(20px)`).
 */
export const overMediaBlur = { tint: 'default', intensity: 50 } as const;

/**
 * The compact title bar of a scrolled detail screen (charter 5.1, mock-ups « Balade, inscrit »):
 * under the status bar, 48 high on iOS (glass, centred title 16/22/600) and 64 on Android (opaque
 * small top app bar, title 20/28/500 at the left).
 */
export const detailTopBar = {
  height: Platform.OS === 'ios' ? 48 : 64,
  iosTitle: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  androidTitle: { fontSize: 20, lineHeight: 28, fontWeight: '500' },
} as const;

/**
 * The participants of a walk (mock-ups « Balade, inscrit »): the slots of 34 spread over the width
 * of the block, the member rows (the person first: name 16/22/600 over « avec Filou · Moyen »
 * 14/20), the line of the happy mascot under them (10 from the mascot), and the bubble drawn in the
 * 44 disc of the discussion card.
 */
export const participantsBlock = {
  slot: 34,
  rowTitle: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  rowSubtitle: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  lineGap: 10,
  threadGlyph: 22,
} as const;

/**
 * Colours of every map (charter 4.17, mock-ups « Carte »): the quiet warm ground drawn by the map
 * style of Android (`mapStyle.ts`), the edge of the app's pins and the « Ta position » dot. They
 * are not theme roles: the map has its own palette, light and dark.
 */
export interface MapColorTokens {
  /** Ground, built-up areas and the halo around labels. */
  land: string;
  /** Parks, woods and other green areas. */
  park: string;
  water: string;
  /** Main roads, and their casing (the line drawn under them, wider). */
  road: string;
  roadCasing: string;
  /** Small roads (the same as `road` in light). */
  roadMinor: string;
  /** Place and road names, small and muted. */
  label: string;
  /** Edge of a pin: white in light, the dark background in dark. */
  pinEdge: string;
  /** « Ta position »: the dot, its ring and the halo around it. */
  userDot: string;
  userDotRing: string;
  userDotHalo: string;
}

export const lightMapColors: MapColorTokens = {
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
};

/** The dark map of the mock-ups: green-grey ground, and a blue position dot ringed in the background. */
export const darkMapColors: MapColorTokens = {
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
};

/**
 * The app's pins on a map (mock-ups « Carte »): a disc with an edge and a glyph, larger when
 * selected, with a pointer tail under it then. `tail` is the side of the square turned 45° that
 * draws the tail; `tailTop` its top inside the selected pin's box (`selected` wide, `selectedBox`
 * high). `labelHalo` is the width of the halo drawn around map labels by the Android style.
 */
export const mapPins = {
  size: 36,
  selected: 44,
  selectedBox: 54,
  edge: 2,
  glyph: 18,
  selectedGlyph: 22,
  tail: 12,
  tailTop: 34,
  labelHalo: 3,
} as const;

/** « Ta position » (mock-ups « Carte »): an 18 dot with a 3 ring, in a 36 halo. */
export const userDot = {
  size: 18,
  ring: 3,
  halo: 36,
} as const;

/**
 * The small red dot that says something is waiting on a round button (the « Agenda » button: a
 * walk or a care within 24 hours). Drawn with a ring in the background colour (`borderWidths.control`).
 */
export const statusDot = {
  size: 10,
  /** From the top and right edges of the round button. */
  inset: 6,
} as const;

/** The grabber at the top of a bottom panel, as on iOS sheets (charter 5.5). */
export const grabber = {
  width: 36,
  height: 5,
  /** How far its touch area stretches sideways (above and below it would reach the search field). */
  sideSlop: 80,
  /** From the top edge of the panel, and to what comes under it (mock-up « Carte »: the field starts at 16). */
  top: 6,
  gap: 5,
  /** Opacity of the `textMuted` fill (the same in dark, on both platforms). */
  opacity: 0.3,
  darkOpacity: 0.4,
  /** Material's handle is 32 by 4, 12 from the top, 8 above the field (the field starts at 24). */
  android: { width: 32, height: 4, top: 12, gap: 8, opacity: 0.4 },
} as const;

/**
 * The results panel of the « Carte » tab (mock-up M-Carte, iOS and Android): its search field, its
 * chips' glyphs, the count line, the first result as a coat block and the compact rows. Sizes the
 * scales do not hold; the colours are roles of the theme (`panel`, `panelCard`).
 */
export const mapPanel = {
  /** The search field: `controlHeights.lg` high, a capsule, the glyph and the input 10 apart. */
  field: {
    paddingHorizontal: 18,
    gap: 10,
    /** Input text: 17 regular (not the 17 semi-bold of `subheading`). */
    input: { fontSize: 17, lineHeight: 22, fontWeight: '400' },
  },
  /** A chip with a glyph: 14 each side and 6 between (the glyph is 20, `iconSizes.md`). */
  chip: { paddingHorizontal: 14, gap: 6 },
  /** The fade at the end of the chips' row: 64 wide, from clear to the panel's colour. */
  chipFade: 64,
  /** The count line: 28 high, the number and the words 6 apart. */
  count: { height: 28, gap: 6 },
  /** The first result as a coat block. */
  hero: {
    gap: 4,
    /** The row of the kicker and the sticker. */
    kickerHeight: 28,
    kickerGap: 6,
    /** Title in the display face, 20/24 (not the `heading` 22/28). */
    title: { fontSize: 20, lineHeight: 24 },
    /** The place line: 13 medium. */
    placeWeight: '500',
  },
  /** A compact row: the disc and the text 12 apart, the two lines 2 apart. */
  row: { gap: 12, lineGap: 2 },
  /** The small sticker of the hero (mock-up: 26 high, 10 each side). */
  sticker: { height: 26, paddingHorizontal: 10 },
  /**
   * The middle position of the panel on iOS, as a share of the screen: the mock-up « Carte » (iOS)
   * draws the panel 408 high on its 844 screen (its top at 436, 51.7 % down). Android's mock-up
   * follows « half the visible map » instead, which the shared rule gives.
   */
  middleIos: { panel: 408, screen: 844 },
} as const;

/** The drag handle of a sheet (charter 3.7 and 4.20): 32 × 4, `border` coloured, `sheet.handlePadding` above and below. */
export const sheet = {
  handleWidth: 32,
  handleHeight: 4,
  handlePadding: 10,
  /** The dimmed backdrop of a sheet drawn in a `Modal` (`@gorhom/bottom-sheet` dims at the same 50 %). */
  scrim: 'rgba(0, 0, 0, 0.5)',
} as const;

/**
 * Native header metrics (charter 5.2). `sideReserve`: the width kept free at each side of the
 * centred title of an iOS form header, the size of the « Annuler » capsule plus its margin, so the
 * title stays centred instead of being pushed aside. A title that does not fit between the two
 * shrinks down to `titleMinimumScale`, and is cut with an ellipsis beyond that.
 */
export const headerMetrics = {
  sideReserve: 112,
  /** The smallest scale of a form title that does not fit, before it is cut: 85 % of its size. */
  titleMinimumScale: 0.85,
} as const;

/** Border widths (charter 3.5). */
export const borderWidths = {
  /** Hairline between rows and under a bar: one physical pixel. */
  hairline: StyleSheet.hairlineWidth,
  /** Border of a card, a chip or an opaque Android capsule. */
  thin: 1,
  /** Border of a field or a control that needs to read as a control. */
  control: 1.5,
} as const;

/**
 * Opacities (charter 3.5). The values are the ones most used by the app before
 * the tokens existed, so that adopting them changes nothing.
 */
export const opacity = {
  /** A disabled control that keeps its look (Button, Chip). */
  disabled: 0.5,
  /** A pressed row, card or image (Button, ParticipantsCard). */
  pressed: 0.85,
  /** The card of a cancelled walk in a list: set back, still readable (WalkCard). */
  cancelled: 0.75,
  /** My message while it is being sent (PendingBubble). */
  sending: 0.6,
  /** The tint of an Android ripple, laid over the control in its own foreground colour (Material: 12 %). */
  ripple: 0.12,
} as const;

export const typography = {
  /** Title of a tab screen (« Discussions »), big numbers. */
  display: { fontSize: 34, lineHeight: 40, fontWeight: '800' },
  /** The feed greeting, one step under `display` (mock-up: 30/34). */
  displayCompact: { fontSize: 30, lineHeight: 34, fontWeight: '800' },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  heading: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  /** The title of the feed's new-walk block, one step above `heading` (mock-up M-Fil: 24/28/800, display face). */
  blockTitle: { fontSize: 24, lineHeight: 28, fontWeight: '800' },
  subheading: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' },
  /** The name of the author of a post (mock-up M-Fil: 16/22 semibold). */
  bodyStrong: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  /** A quiet detail at the size of `label` but regular: the value of a settings row (« Altkirch »), the commune of a profile. */
  detail: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  /** The place line of the feed's new-walk block (mock-up M-Fil: 13/18 medium). */
  captionMedium: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  /** Badge, overline (kicker), « Facultatif ». */
  captionStrong: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  /** Name on a tile (a dog of « Mes chiens »): the display face, 18/22/800 (`Text` chooses the face). */
  tileTitle: { fontSize: 18, lineHeight: 22, fontWeight: '800' },
} as const;

export type TypographyVariant = keyof typeof typography;

/**
 * Families of the display typeface, Bricolage Grotesque (charter 3.2, ADR 0067). Each file is
 * registered under its own family name (the name of the export of `@expo-google-fonts`), so that a
 * weight is chosen by the family and never by `fontWeight`: no synthetic bold on either platform.
 * Only `Text` reads them, and only once `useDisplayFontState()` says `ready`.
 */
export const fonts = {
  /** Weight 700: loaded with the 800 as the charter decided; no text role uses it yet. */
  displayBold: 'BricolageGrotesque_700Bold',
  /** Weight 800: `display`, `title`, `face="display"`. */
  display: 'BricolageGrotesque_800ExtraBold',
} as const;

/** Letter spacing of the display face, in em (charter 3.2): `Text` multiplies it by the font size. */
export const displayLetterSpacing = -0.02;

/**
 * Label sizes of the three button sizes (charter 4.1), matching
 * `controlHeights`. They are not text roles: `Text` does not take them.
 */
export const buttonLabels = {
  sm: { fontSize: 14, lineHeight: 18, fontWeight: '600' },
  md: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  lg: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
} as const;

/** Horizontal padding of the three button sizes (charter 4.1), matching `controlHeights`. */
export const buttonPaddings = {
  sm: 14,
  md: 18,
  lg: 24,
} as const;

/** A Reanimated spring (`withSpring`): critically damped or close, short. */
export interface SpringConfig {
  damping: number;
  stiffness: number;
  mass: number;
}

/**
 * Motion, iOS-like: short springs, no bounce that draws the eye. Every
 * animation also honours the system « Réduire les animations » setting.
 */
export const motion = {
  /** Scale of a pressed control (pill, button, card). */
  pressedScale: 0.96,
  /** A larger surface (a card) moves less. */
  pressedScaleLarge: 0.98,
  /**
   * The shake of a field in error (charter 7, « light shake »): `distance` points each side, over
   * `duration` ms in four moves (left, right, back halfway, at rest). Not an animation of a
   * spring: a short, even swing.
   */
  shake: { distance: 6, duration: 240 },
  /**
   * The paw stamped on a photo by a double tap (charter 4.22, 7): tilted by `tilt`, it lands from
   * `startScale` of its resting size with the `pop` spring, stays `hold` ms, then fades out. It is
   * an icon of the `xl` size drawn `restScale` times larger.
   */
  pawStamp: { tilt: '-12deg', startScale: 0.3, restScale: 3, hold: 500 },
  /** Two taps on a photo count as a double tap when the second comes within this many ms. */
  doubleTapWindow: 250,
  springs: {
    /** Press in and out. */
    press: { damping: 20, stiffness: 420, mass: 0.6 },
    /** A menu growing from its pill (~200 ms). */
    menu: { damping: 24, stiffness: 380, mass: 0.7 },
    /** The paw reaction: a visible bounce, settling in about 400 ms. */
    pop: { damping: 14, stiffness: 300, mass: 0.7 },
    /** A sheet rising or going away: critically damped, no bounce, about 220 ms. */
    sheet: { damping: 37, stiffness: 480, mass: 0.7 },
  } satisfies Record<string, SpringConfig>,
  durations: {
    /** State change of a selection (chip, tab, segment). */
    fast: 140,
    /** Menu or sheet. */
    base: 220,
    /** Animated confirmation (success). */
    slow: 320,
    /** A menu fading away. */
    menuOut: 140,
    /** Plain fade (reduced motion, appearing controls). */
    fade: 180,
    /** How long a toast stays before it leaves by itself (charter 4.16). */
    toast: 4000,
    /** A toast that holds an action (« Annuler »): longer, so that there is time to reach it. */
    toastWithAction: 7000,
  },
} as const;

/** Zoom of the photo viewer (charter 4.22): the most a pinch reaches, and the level of a double tap. */
export const photoZoom = { max: 4, doubleTap: 2.5 } as const;

/** Soft shadows of floating elements (iOS shadow props, Android elevation). */
export const shadows = {
  /** Floating control drawn without Liquid Glass (which casts its own shadow). */
  floating: {
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  /** Menu open under its pill. */
  menu: {
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  /**
   * Content card: very soft, one React Native shadow approximating the two
   * layers of charter 3.6 (`0 1px 2px` at 6 % and `0 6px 16px` at 5 %, warm
   * black `#1F1A17`). Not used by a component yet.
   */
  card: {
    shadowColor: '#1F1A17',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  /** A pin on the map (`0 2px 6px` at 25 % warm black). */
  pin: {
    shadowColor: '#1F1A17',
    shadowOpacity: 0.25,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  /** The selected pin, lifted (`0 4px 12px` at 32 %). */
  pinSelected: {
    shadowColor: '#1F1A17',
    shadowOpacity: 0.32,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  /** The « Ta position » dot (`0 1px 3px` at 30 %). */
  userDot: {
    shadowColor: '#1F1A17',
    shadowOpacity: 0.3,
    shadowRadius: 1.5,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
} as const;

/**
 * Shadows of the chrome drawn from the mock-ups, as CSS `box-shadow` strings (React Native's
 * `boxShadow`, on both platforms; an Android elevation cannot cast upwards). `*Opaque` is the
 * variant of the opaque material (Android, « Réduire la transparence »).
 */
export interface BoxShadowTokens {
  /** Tab bar capsule. */
  capsule: string;
  capsuleOpaque: string;
  /** The round create button of the tab bar. */
  create: string;
  createOpaque: string;
  /** The docked action bar, casting upwards. */
  dock: string;
  dockOpaque: string;
  /** The results panel of the map, casting upwards. */
  panel: string;
  /** A round button over a map on Android (an opaque circle), lighter than the tab bar's. */
  mapButtonOpaque: string;
  /** The round buttons over the hero map (`IconButton` `overMedia`): glass on iOS, opaque on Android. */
  overMedia: string;
  overMediaOpaque: string;
  /** The compact title bar of a scrolled detail screen on iOS. */
  compactBar: string;
}

export const boxShadows: BoxShadowTokens = {
  capsule: '0 8px 24px rgba(31,26,23,0.14)',
  capsuleOpaque: '0 6px 18px rgba(31,26,23,0.16)',
  create: '0 8px 24px rgba(156,86,38,0.32)',
  createOpaque: '0 6px 18px rgba(156,86,38,0.32)',
  dock: '0 -8px 24px rgba(31,26,23,0.10)',
  dockOpaque: '0 -2px 12px rgba(31,26,23,0.08)',
  panel: '0 -6px 24px rgba(31,26,23,0.10)',
  mapButtonOpaque: '0 2px 8px rgba(31,26,23,0.16)',
  overMedia: '0 8px 24px rgba(31,26,23,0.14)',
  overMediaOpaque: '0 2px 6px rgba(31,26,23,0.2)',
  compactBar: '0 8px 24px rgba(31,26,23,0.08)',
};

export const darkBoxShadows: BoxShadowTokens = {
  capsule: '0 8px 24px rgba(0,0,0,0.45)',
  capsuleOpaque: '0 6px 18px rgba(0,0,0,0.5)',
  create: '0 8px 24px rgba(0,0,0,0.45)',
  createOpaque: '0 6px 18px rgba(0,0,0,0.5)',
  dock: '0 -8px 24px rgba(0,0,0,0.45)',
  dockOpaque: '0 -6px 18px rgba(0,0,0,0.5)',
  panel: '0 -6px 24px rgba(0,0,0,0.4)',
  mapButtonOpaque: '0 6px 18px rgba(0,0,0,0.5)',
  overMedia: '0 8px 24px rgba(0,0,0,0.45)',
  overMediaOpaque: '0 6px 18px rgba(0,0,0,0.5)',
  compactBar: '0 8px 24px rgba(0,0,0,0.45)',
};

/** One shadow of `shadows`, widened so that a theme can swap values. */
export interface ShadowStyle {
  shadowColor: string;
  shadowOpacity: number;
  shadowRadius: number;
  shadowOffset: { width: number; height: number };
  elevation: number;
}

export type ShadowTokens = Record<keyof typeof shadows, ShadowStyle>;

/**
 * Shadows of the dark theme. Charter 3.6: the soft card shadow is a light-theme
 * rule only; in dark a card has no shadow and no border, it is read by its
 * lighter `surface`. Not used by a component yet.
 */
export const darkShadows: ShadowTokens = {
  ...shadows,
  card: {
    shadowColor: '#000',
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
  },
  // On the dark map the pins and the dot cast a black shadow, stronger (mock-ups « Carte »).
  pin: { ...shadows.pin, shadowColor: '#000', shadowOpacity: 0.45 },
  pinSelected: { ...shadows.pinSelected, shadowColor: '#000', shadowOpacity: 0.5 },
  userDot: { ...shadows.userDot, shadowColor: '#000', shadowOpacity: 0.5 },
};

/** Blur of the floating materials on iOS (expo-blur), by colour scheme. */
export const materials = {
  light: { tint: 'systemChromeMaterialLight', intensity: 80 },
  dark: { tint: 'systemChromeMaterialDark', intensity: 80 },
} as const;

export interface Theme {
  dark: boolean;
  colors: ColorTokens;
  spacing: typeof spacing;
  radii: typeof radii;
  typography: typeof typography;
  fonts: typeof fonts;
  touchTarget: number;
  controlHeights: typeof controlHeights;
  rowHeights: typeof rowHeights;
  readingWidth: number;
  createButtonSize: number;
  tabBar: typeof tabBar;
  tabLabels: typeof tabLabels;
  tabBadge: typeof tabBadge;
  avatarSizes: typeof avatarSizes;
  iconSizes: typeof iconSizes;
  badgeSizes: typeof badgeSizes;
  stickerBadge: typeof stickerBadge;
  mascotSizes: typeof mascotSizes;
  mascotColors: typeof mascotColors;
  coatBlock: typeof coatBlock;
  factTile: typeof factTile;
  compactSectionTitle: typeof compactSectionTitle;
  mapPicker: typeof mapPicker;
  fieldBox: typeof fieldBox;
  walkForm: typeof walkForm;
  detailMap: typeof detailMap;
  overMediaBlur: typeof overMediaBlur;
  detailTopBar: typeof detailTopBar;
  participantsBlock: typeof participantsBlock;
  mapColors: MapColorTokens;
  mapPins: typeof mapPins;
  userDot: typeof userDot;
  statusDot: typeof statusDot;
  profileLayout: typeof profileLayout;
  grabber: typeof grabber;
  mapPanel: typeof mapPanel;
  sheet: typeof sheet;
  dogTag: typeof dogTag;
  postCard: typeof postCard;
  avatarMarks: typeof avatarMarks;
  conversationRow: typeof conversationRow;
  nextWalkCard: typeof nextWalkCard;
  screenCaption: typeof screenCaption;
  chipFade: typeof chipFade;
  borderWidths: typeof borderWidths;
  opacity: typeof opacity;
  buttonLabels: typeof buttonLabels;
  buttonPaddings: typeof buttonPaddings;
  motion: typeof motion;
  shadows: ShadowTokens;
  boxShadows: BoxShadowTokens;
  material: (typeof materials)['light' | 'dark'];
}

export const lightTheme: Theme = {
  dark: false,
  colors: lightColors,
  spacing,
  radii,
  typography,
  fonts,
  touchTarget,
  controlHeights,
  rowHeights,
  readingWidth,
  createButtonSize,
  tabBar,
  tabLabels,
  tabBadge,
  avatarSizes,
  iconSizes,
  badgeSizes,
  stickerBadge,
  mascotSizes,
  mascotColors,
  coatBlock,
  factTile,
  compactSectionTitle,
  mapPicker,
  fieldBox,
  walkForm,
  detailMap,
  overMediaBlur,
  detailTopBar,
  participantsBlock,
  mapColors: lightMapColors,
  mapPins,
  userDot,
  statusDot,
  profileLayout,
  grabber,
  mapPanel,
  sheet,
  dogTag,
  postCard,
  avatarMarks,
  conversationRow,
  nextWalkCard,
  screenCaption,
  chipFade,
  borderWidths,
  opacity,
  buttonLabels,
  buttonPaddings,
  motion,
  shadows,
  boxShadows,
  material: materials.light,
};

export const darkTheme: Theme = {
  ...lightTheme,
  dark: true,
  colors: darkColors,
  mapColors: darkMapColors,
  shadows: darkShadows,
  boxShadows: darkBoxShadows,
  material: materials.dark,
};
