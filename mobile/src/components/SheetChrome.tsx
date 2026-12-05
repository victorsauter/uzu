import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetBackgroundProps,
} from '@gorhom/bottom-sheet';
import { View } from 'react-native';

import { useTheme } from '@/theme';

/**
 * The shape of every sheet of the app (charter 3.7 and 4.20), shared so that a sheet cannot drift:
 * an opaque `surface` with a top radius of 28 (`radii.xl`), a 32 × 4 drag handle, and the dimmed
 * backdrop that closes it. The « Créer » sheet and the filters sheet pass these three to
 * `@gorhom/bottom-sheet`; the map panel keeps its own floating material (charter 5.5) but takes the
 * same radius.
 */
export function SheetBackground({ style }: BottomSheetBackgroundProps) {
  const { colors, radii } = useTheme();
  return (
    <View
      testID="sheet-background"
      style={[
        style,
        {
          backgroundColor: colors.surface,
          borderTopLeftRadius: radii.xl,
          borderTopRightRadius: radii.xl,
        },
      ]}
    />
  );
}

/** The drag handle: decorative (the backdrop, the swipe and the system back close the sheet). */
export function SheetHandle() {
  const { colors, sheet } = useTheme();
  return (
    <View
      testID="sheet-handle"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ alignItems: 'center', paddingVertical: sheet.handlePadding }}
    >
      <View
        style={{
          width: sheet.handleWidth,
          height: sheet.handleHeight,
          borderRadius: sheet.handleHeight / 2,
          backgroundColor: colors.border,
        }}
      />
    </View>
  );
}

/** The dimmed backdrop of a sheet: present while it is open, closes it when pressed. */
export function SheetBackdrop(props: BottomSheetBackdropProps) {
  return (
    <BottomSheetBackdrop
      {...props}
      appearsOnIndex={0}
      disappearsOnIndex={-1}
      pressBehavior="close"
      accessible={false}
    />
  );
}

/** The three props every sheet passes to `BottomSheet`. */
export const sheetChrome = {
  backgroundComponent: SheetBackground,
  handleComponent: SheetHandle,
  backdropComponent: SheetBackdrop,
} as const;
