import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type RefAttributes,
  type RefObject,
} from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  SectionList,
  StyleSheet,
  TextInput,
  View,
  type KeyboardEvent,
  type SectionListData,
  type SectionListProps,
  type TextInputInstance,
  type TextInputProps,
  type ViewInstance,
} from 'react-native';
import Animated, { SlideInDown, SlideOutDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SEARCH_MAX_LENGTH } from '@/api/search';
import type { GeoPoint } from '@/api/types';
import {
  Avatar,
  EmptyState,
  ErrorState,
  Icon,
  KindMark,
  ListGroup,
  ListRow,
  Text,
  useTabBarInset,
} from '@/components';
import { FAMILY_CHIPS, type MapFamily } from '@/lib/mapKinds';
import { memberLine, organizationLine } from '@/lib/searchRows';
import { currentTouchTarget } from '@/lib/touchTarget';
import { format, t } from '@/strings';
import { scaledSize, useFontScale, useTheme } from '@/theme';

import { useDiscoverNavigation } from './shared';
import {
  useMapSearch,
  type MapSearchState,
  type SearchRow,
  type SearchSection,
} from './useMapSearch';

/**
 * The pieces of the map search, searched in place (ADR 0054, « Apple Maps »
 * style): no screen of its own, no navigation. The panel puts them in its
 * bottom sheet (with gorhom's input and list, so the sheet knows about the
 * keyboard and its scrolling); the « Liste » view and its full-screen map put
 * them in a `SearchSurface` over themselves, with React Native's own.
 */

/** A text input component: React Native's, or the bottom sheet's (`BottomSheetTextInput`). */
export type SearchInputComponent = ComponentType<TextInputProps & RefAttributes<TextInputInstance>>;
/**
 * A section as the list draws it: its rows are one item, a grouped card (charter 4.8). The sections
 * are short (`GET /search` caps them), so nothing is lost by not virtualising their rows.
 */
type SearchGroup = Omit<SearchSection, 'data'> & { data: SearchRow[][] };

/** A section list component: React Native's, or the bottom sheet's (`BottomSheetSectionList`). */
export type SearchListComponent = ComponentType<SectionListProps<SearchRow[], SearchGroup>>;

export interface MapSearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  /** The search is open: « Annuler » shows at the right of the field. */
  open: boolean;
  /** The field took the focus (a tap): the layout opens the search, or raises it again. */
  onFocus: () => void;
  /** « Annuler »: the layout clears the text, lowers the keyboard and closes the search. */
  onCancel: () => void;
  autoFocus?: boolean;
  /** Reference to the text input, for a layout that gives it the focus itself. */
  inputRef?: RefObject<TextInputInstance | null>;
  /** The text input to use (React Native's by default). */
  Input?: SearchInputComponent;
  /** Test ID of the field's capsule (the input itself is always `search-input`). */
  testID?: string;
}

/**
 * The search field of the « Carte » tab: always a real text input (magnifying
 * glass, placeholder « Rechercher sur Uzu »), so one tap gives it the focus
 * and brings up the keyboard; for screen readers a search field with its
 * label and a hint. At least 44 pt tall, taller with large text. With text, a
 * cross clears it; while the search is open, « Annuler » sits at its right.
 */
export function MapSearchBar({
  value,
  onChangeText,
  open,
  onFocus,
  onCancel,
  autoFocus,
  inputRef,
  Input = TextInput,
  testID = 'search-field',
}: MapSearchBarProps) {
  const { colors, radii, spacing, controlHeights, borderWidths, mapPanel, dark } = useTheme();
  const fontScale = useFontScale();
  const fieldHeight = scaledSize(controlHeights.lg, fontScale);
  // The input and the clear button fill the field inside its edge (52 − 2 × 1 is not 44: the mock-up centres a 44).
  const innerHeight = scaledSize(controlHeights.md, fontScale);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <View
        testID={testID}
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: fieldHeight,
          paddingLeft: mapPanel.field.paddingHorizontal,
          paddingRight: value.length > 0 ? 0 : mapPanel.field.paddingHorizontal,
          gap: mapPanel.field.gap,
          borderRadius: radii.pill,
          // A raised field with its own edge (mock-up « Carte »): 1 px in light, 1.5 px in dark.
          backgroundColor: colors.surface,
          borderWidth: dark ? borderWidths.control : borderWidths.thin,
          borderColor: colors.border,
        }}
      >
        <Icon name="searchMark" size="md" color="textMuted" />
        <Input
          ref={inputRef}
          testID="search-input"
          autoFocus={autoFocus}
          value={value}
          onChangeText={onChangeText}
          onFocus={onFocus}
          placeholder={t.search.placeholder}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={t.search.inputLabel}
          accessibilityHint={t.search.fieldHint}
          accessibilityRole="search"
          returnKeyType="search"
          maxLength={SEARCH_MAX_LENGTH}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="never"
          onSubmitEditing={() => Keyboard.dismiss()}
          style={[
            mapPanel.field.input,
            {
              flex: 1,
              minHeight: innerHeight,
              paddingVertical: spacing.xs,
              color: colors.text,
            },
          ]}
        />
        {value.length > 0 ? (
          <Pressable
            testID="search-clear"
            accessibilityRole="button"
            accessibilityLabel={t.search.clear}
            onPress={() => onChangeText('')}
            style={{
              width: currentTouchTarget(),
              height: innerHeight,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="close" size="sm" color="textMuted" />
          </Pressable>
        ) : null}
      </View>
      {open ? (
        <Pressable
          testID="search-cancel"
          accessibilityRole="button"
          accessibilityLabel={t.search.cancel}
          accessibilityHint={t.search.cancelHint}
          onPress={onCancel}
          style={{ minHeight: currentTouchTarget(), justifyContent: 'center' }}
        >
          <Text color="primary">{t.search.cancel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export interface MapSearchResultsProps {
  search: MapSearchState;
  onChoose: (row: SearchRow) => void;
  /** The section list to use (React Native's by default). */
  List?: SearchListComponent;
  /** Height of the list hidden by the keyboard: the last rows stay reachable above it. */
  keyboardInset?: number;
  /**
   * The rows are out of view and out of reach of screen readers (the panel at its low
   * position, where only the field shows above the tab bar).
   */
  hidden?: boolean;
  /** On the map's panel, which is `surface` in dark: the cards take the fill that reads on it. */
  onPanel?: boolean;
}

/**
 * What answers the text: a status line of fixed height while a search is
 * active (the spinner comes and goes in it, so the list never jumps), then the
 * sections (« Catégories », « Professionnels », « Personnes », « Lieux »), each
 * one grouped card of `ListRow`s, and under them a failure with « Réessayer », or « Aucun résultat » (never while
 * rows already answer). Scrolling lowers the keyboard; a tap on a row works
 * with the keyboard up.
 */
export function MapSearchResults({
  search,
  onChoose,
  List = SectionList,
  keyboardInset = 0,
  hidden = false,
  onPanel = false,
}: MapSearchResultsProps) {
  const { colors, spacing } = useTheme();
  const tabBarInset = useTabBarInset();
  // The keyboard, or the floating tab bar once the keyboard is down, covers the end of the list.
  const bottomInset = Math.max(keyboardInset, tabBarInset);
  const { active, refreshing, stale, data, hasResults, typed, query } = search;

  const groups = useMemo<SearchGroup[]>(
    () => search.sections.map((section) => ({ ...section, data: [section.data] })),
    [search.sections],
  );

  // What sits under the rows: a failure, or nothing found. Never while rows already answer.
  const footer = (() => {
    if (!active) return null;
    if (query.isError && !data) {
      return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
    }
    if (data && !stale && !refreshing && !hasResults) {
      return (
        <EmptyState
          title={format(t.search.noResultsTitle, { query: typed })}
          message={t.search.noResultsMessage}
        />
      );
    }
    return null;
  })();

  return (
    <View
      testID="search-content"
      pointerEvents={hidden ? 'none' : 'auto'}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      style={{ flex: 1, opacity: hidden ? 0 : 1 }}
    >
      {active ? (
        <View
          testID="search-status"
          accessibilityLiveRegion="polite"
          accessibilityLabel={refreshing ? t.search.loading : undefined}
          style={{
            height: spacing.lg + spacing.xs,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {refreshing ? <ActivityIndicator size="small" color={colors.primary} /> : null}
        </View>
      ) : null}
      <List
        testID="search-results"
        sections={groups}
        // One item per section: its key must not follow the first result, which changes as one types.
        keyExtractor={() => 'rows'}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: spacing.xl + bottomInset }}
        scrollIndicatorInsets={{ bottom: bottomInset }}
        renderSectionHeader={({
          section,
        }: {
          section: SectionListData<SearchRow[], SearchGroup>;
        }) => (
          <Text
            variant="label"
            color="textMuted"
            accessibilityRole="header"
            style={{
              paddingHorizontal: spacing.lg,
              paddingTop: spacing.md,
              paddingBottom: spacing.xs,
            }}
          >
            {section.title}
          </Text>
        )}
        renderItem={({ item: rows }) => (
          <ListGroup onSheet={onPanel} style={{ marginHorizontal: spacing.lg }}>
            {rows.map((row) => (
              <SearchResultRow key={row.key} row={row} onPress={() => onChoose(row)} />
            ))}
          </ListGroup>
        )}
        ListFooterComponent={footer ? <View style={{ flex: 1 }}>{footer}</View> : undefined}
      />
    </View>
  );
}

/** Round mark of a locality row (a map pin on the soft primary colour). */
function PlaceMark() {
  const { colors, radii, avatarSizes } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: avatarSizes.md,
        height: avatarSizes.md,
        borderRadius: radii.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.primarySoft,
      }}
    >
      <Icon name="pin" size="md" color="primary" />
    </View>
  );
}

/**
 * One row of the search. A member never shows a distance or a place, only what
 * links them to me and their dogs (privacy: the API gives them no position).
 */
function SearchResultRow({ row, onPress }: { row: SearchRow; onPress: () => void }) {
  const { avatarSizes } = useTheme();
  switch (row.kind) {
    case 'category': {
      const { category } = row;
      return (
        <ListRow
          title={category.label}
          accessibilityLabel={`${category.label}. ${t.search.categoryHint}`}
          avatar={<KindMark kind={FAMILY_CHIPS[category.family].style} size={avatarSizes.md} />}
          onPress={onPress}
        />
      );
    }
    case 'organization': {
      const { organization } = row;
      return (
        <ListRow
          title={organization.name}
          subtitle={organizationLine(organization)}
          avatar={
            <Avatar
              name={organization.name}
              photo={organization}
              placeholderIcon="building"
              decorative
            />
          }
          onPress={onPress}
        />
      );
    }
    case 'member': {
      const { member } = row;
      return (
        <ListRow
          title={member.displayName}
          subtitle={memberLine(member) || undefined}
          avatar={<Avatar name={member.displayName} photo={member} decorative />}
          onPress={onPress}
        />
      );
    }
    case 'locality': {
      const { locality } = row;
      return (
        <ListRow
          title={locality.label}
          accessibilityLabel={`${locality.label}. ${t.search.placeHint}`}
          avatar={<PlaceMark />}
          onPress={onPress}
        />
      );
    }
  }
}

/**
 * How much of a view the keyboard hides: from the keyboard's top edge down to
 * the view's bottom edge (both in window coordinates), never negative. Under a
 * tab bar, the part of the keyboard over the bar hides nothing of the view.
 */
export function keyboardCover({
  viewBottom,
  keyboardTop,
}: {
  viewBottom: number;
  keyboardTop: number;
}): number {
  return Math.max(0, Math.round(viewBottom - keyboardTop));
}

/**
 * The height of `view` the keyboard hides while it is up (0 when it is down),
 * so a list can pad its end by as much and keep its last rows reachable. Read
 * when the keyboard is about to show on iOS, once it has shown on Android
 * (where the window may have been resized for it, and then hides nothing).
 */
export function useKeyboardInset(view: RefObject<ViewInstance | null>): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const onShow = (event: KeyboardEvent) => {
      const keyboardTop = event.endCoordinates.screenY;
      view.current?.measureInWindow((_x, y, _width, height) => {
        setInset(keyboardCover({ viewBottom: y + height, keyboardTop }));
      });
    };
    const subscriptions = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', onShow),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setInset(0)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [view]);
  return inset;
}

/** While `enabled`, Android's back button runs `onBack` (closes the search) instead of leaving. */
export function useBackToClose(enabled: boolean, onBack: () => void) {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });
  useEffect(() => {
    if (!enabled) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      latest.current();
      return true;
    });
    return () => subscription.remove();
  }, [enabled]);
}

export interface SearchSurfaceProps {
  /** « Annuler » (or Android's back button): the search closes, with nothing chosen. */
  onClose: () => void;
  /** A category: the layout lights that chip and closes the search. */
  onChooseCategory: (family: MapFamily) => void;
  /** A locality: the layout closes the search and shows the map there. */
  onChooseLocality: (point: GeoPoint) => void;
  /** Slides up from the bottom (the full-screen map, where the field sits at the bottom). */
  slide?: boolean;
}

/**
 * The search of the « Liste » view and of its full-screen map, in place over
 * them: an opaque surface with the field at its top (under the status bar),
 * focused, with « Annuler », and the search under it. Over the list it simply
 * replaces it (the list stays mounted under it, so its scroll position
 * survives); over the full-screen map it slides up from the bottom, where the
 * field was (never a fade; with « Réduire les animations » it just appears).
 * A professional or a person opens their page over the tab: the surface stays
 * as it was, text and results, for the way back.
 */
export function SearchSurface({
  onClose,
  onChooseCategory,
  onChooseLocality,
  slide = false,
}: SearchSurfaceProps) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { openOrganization, openMember } = useDiscoverNavigation();
  const search = useMapSearch();
  const surface = useRef<ViewInstance>(null);
  const input = useRef<TextInputInstance>(null);
  const keyboardInset = useKeyboardInset(surface);
  const animate = slide && !reducedMotion;

  // `autoFocus` is not enough while the surface slides in: its input is not on screen yet when
  // it mounts, and the focus would stay on the field under the surface (seen on iOS: the text
  // typed went nowhere). The focus is given again once the slide is over.
  useEffect(() => {
    if (!animate) return;
    const timer = setTimeout(() => input.current?.focus(), SURFACE_SLIDE_MS);
    return () => clearTimeout(timer);
  }, [animate]);

  function close() {
    Keyboard.dismiss();
    search.clear();
    onClose();
  }
  useBackToClose(true, close);

  function choose(row: SearchRow) {
    Keyboard.dismiss();
    switch (row.kind) {
      case 'category':
        search.clear();
        onChooseCategory(row.category.family);
        break;
      case 'locality':
        search.clear();
        onChooseLocality(row.locality.point);
        break;
      case 'organization':
        openOrganization(row.organization.id);
        break;
      case 'member':
        openMember(row.member.id);
        break;
    }
  }

  return (
    <Animated.View
      ref={surface}
      testID="search-surface"
      // Screen readers stay in the search while it covers the list or the map.
      accessibilityViewIsModal
      entering={animate ? SlideInDown.duration(SURFACE_SLIDE_MS) : undefined}
      exiting={animate ? SlideOutDown.duration(SURFACE_SLIDE_MS) : undefined}
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: colors.background, paddingTop: insets.top + spacing.sm },
      ]}
    >
      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
        <MapSearchBar
          value={search.text}
          onChangeText={search.setText}
          open
          autoFocus
          inputRef={input}
          onFocus={() => undefined}
          onCancel={close}
          testID="search-surface-field"
        />
      </View>
      <MapSearchResults search={search} onChoose={choose} keyboardInset={keyboardInset} />
    </Animated.View>
  );
}

/** Duration of the search surface's slide over the full-screen map. */
export const SURFACE_SLIDE_MS = 250;
