import BottomSheet, {
  BottomSheetBackdrop,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { defaultWalkFilters } from '@/api/walks';
import { Button, ChoiceGroup, Text, useHideTabBar } from '@/components';
import { haptics } from '@/lib/haptics';
import type { MapSelection } from '@/lib/mapKinds';
import { plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { activeFilterCount, FILTER_SECTIONS, hiddenNoteFor } from './filterSections';
import type { DiscoverFilterState } from './shared';

export interface FiltersSheetProps {
  open: boolean;
  onClose: () => void;
  filters: DiscoverFilterState['filters'];
  onFiltersChange: DiscoverFilterState['setFilters'];
  selection: MapSelection;
  /** Results the screen shows right now; `null` while it is loading. */
  resultCount: number | null;
}

/**
 * The « Filtres » sheet, opened by the pill of the top row, in both views: a
 * title and « Réinitialiser », one section per kind that has filters
 * (`FILTER_SECTIONS`), a line saying a filter only concerns its own kind, and
 * a main button that closes the sheet and gives the number of results. The
 * sections come from data: a new one needs no change here.
 *
 * Choices apply at once (the screen behind searches again and the button's
 * count follows), so the sheet has nothing to confirm.
 */
export function FiltersSheet({
  open,
  onClose,
  filters,
  onFiltersChange,
  selection,
  resultCount,
}: FiltersSheetProps) {
  const { colors, radii, spacing, minTouchSize } = useTheme();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const sheet = useRef<BottomSheet>(null);
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  const active = activeFilterCount(filters);
  // The sheet covers the whole screen, the floating tab bar included.
  useHideTabBar(open);

  useEffect(() => {
    if (open) sheet.current?.snapToIndex(0);
    else sheet.current?.close();
  }, [open]);

  // Android's back button closes the sheet first.
  useEffect(() => {
    if (!open) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [open, onClose]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior="close"
        accessible={false}
      />
    ),
    [],
  );

  // Mounted the first time it opens, then kept: a `@gorhom/bottom-sheet` mounted closed does not
  // follow a later resize of its container on Android edge-to-edge, and peeked under the tab bar
  // (same pattern as `CreateMenu`).
  if (!mounted) return null;

  return (
    <BottomSheet
      ref={sheet}
      index={0}
      enableDynamicSizing
      maxDynamicContentSize={Math.round(window.height * 0.9)}
      enablePanDownToClose
      onClose={onClose}
      backdropComponent={renderBackdrop}
      backgroundStyle={{
        backgroundColor: colors.background,
        borderTopLeftRadius: radii.lg,
        borderTopRightRadius: radii.lg,
      }}
      handleIndicatorStyle={{ backgroundColor: colors.border }}
      accessible={false}
    >
      <BottomSheetScrollView
        testID="filters-sheet"
        accessibilityViewIsModal
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingBottom: insets.bottom + spacing.lg,
          gap: spacing.lg,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text variant="title" accessibilityRole="header" style={{ flex: 1 }}>
            {t.filters.title}
          </Text>
          <Pressable
            testID="filters-reset"
            accessibilityRole="button"
            accessibilityLabel={t.filters.reset}
            accessibilityState={{ disabled: active === 0 }}
            disabled={active === 0}
            onPress={() => {
              haptics.selection();
              onFiltersChange(() => defaultWalkFilters);
            }}
            hitSlop={8}
            style={{
              minHeight: minTouchSize,
              justifyContent: 'center',
              opacity: active === 0 ? 0.4 : 1,
            }}
          >
            <Text variant="label" color="primary">
              {t.filters.reset}
            </Text>
          </Pressable>
        </View>

        {FILTER_SECTIONS.map((section) => {
          const hidden = hiddenNoteFor(section, selection);
          return (
            <View
              key={section.id}
              testID={`filters-section-${section.id}`}
              style={{ gap: spacing.sm }}
            >
              <Text variant="heading" accessibilityRole="header">
                {section.title}
              </Text>
              {section.hint ? (
                <Text variant="caption" color="textMuted">
                  {section.hint}
                </Text>
              ) : null}
              {section.groups.map((group) => (
                <View key={group.id} style={{ gap: spacing.xs }}>
                  <Text variant="label" color="textMuted">
                    {group.label}
                  </Text>
                  {group.multiple ? (
                    <ChoiceGroup
                      multiple
                      accessibilityLabel={group.label}
                      options={group.options}
                      value={group.valueOf(filters)}
                      onChange={(values) => {
                        haptics.selection();
                        onFiltersChange((current) => group.apply(current, values));
                      }}
                    />
                  ) : (
                    <ChoiceGroup
                      accessibilityLabel={group.label}
                      options={group.options}
                      value={group.valueOf(filters)}
                      onChange={(value) => {
                        haptics.selection();
                        onFiltersChange((current) => group.apply(current, value));
                      }}
                    />
                  )}
                </View>
              ))}
              {hidden ? (
                <Text testID={`filters-note-${section.id}`} variant="caption" color="textMuted">
                  {hidden}
                </Text>
              ) : null}
            </View>
          );
        })}

        <Text variant="caption" color="textMuted">
          {t.filters.scopeHint}
        </Text>
        <Button
          testID="filters-done"
          label={
            resultCount === null
              ? t.filters.showResultsPending
              : plural(t.filters.showResults, resultCount)
          }
          onPress={onClose}
        />
      </BottomSheetScrollView>
    </BottomSheet>
  );
}
