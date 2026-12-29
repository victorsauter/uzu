import type { NativeStackNavigationOptions } from 'expo-router';
import { HeaderHeightContext } from 'expo-router/build/react-navigation/elements/index';
import { useContext } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';

import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { t } from '@/strings';
import { borderWidths, detailTopBar, headerMetrics, type Theme } from '@/theme';

/**
 * Centred title of an iOS form header: one line, kept clear of « Annuler » on both sides so the
 * system never shifts it off-centre (it moves a title that would touch the left item). A title
 * that does not fit shrinks down to 85 % (`headerMetrics.titleMinimumScale`), and is cut with an
 * ellipsis beyond that.
 */
export function FormHeaderTitle({ children }: { children: string }) {
  const { width } = useWindowDimensions();
  return (
    <Text
      variant="subheading"
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={headerMetrics.titleMinimumScale}
      style={[detailTopBar.iosTitle, { maxWidth: width - 2 * headerMetrics.sideReserve }]}
    >
      {children}
    </Text>
  );
}

/**
 * How the native header of a stack is drawn on a platform (charter 3.7 and 9).
 *
 * iOS: no background colour of our own. The system draws the header, which is Liquid Glass
 * (compact, after scroll) on iOS 26 and later and a blur before it; a colour here would make it an
 * opaque bar. Android: an opaque `surface` small top app bar with a hairline under it, never glass.
 */
export function stackScreenOptions(
  { colors, dark }: Pick<Theme, 'colors' | 'dark'>,
  os: typeof Platform.OS = Platform.OS,
): NativeStackNavigationOptions {
  const common: NativeStackNavigationOptions = {
    headerTintColor: colors.primary,
    headerTitleStyle: { color: colors.text },
    headerBackButtonDisplayMode: 'minimal',
    // The system draws the header (glass on iOS 26): it follows the app theme, not only the device's.
    headerUserInterfaceStyle: dark ? 'dark' : 'light',
    contentStyle: { backgroundColor: colors.background },
  };
  if (os === 'ios') return common;
  return {
    ...common,
    headerTitleAlign: 'left',
    headerShadowVisible: false,
    headerStyle: { backgroundColor: colors.surface },
    headerBackground: () => (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.surface,
          borderBottomWidth: borderWidths.hairline,
          borderBottomColor: colors.border,
        }}
      />
    ),
  };
}

/** How the form header is drawn on a platform (charter 5.2 and 9). */
export interface FormHeaderLayout {
  titleAlign: 'center' | 'left';
  /** « Annuler » as text (iOS) or a close icon (Android), at the left. */
  cancel: 'text' | 'icon';
}

/** iOS: « Annuler » at the left and a centred title. Android: a close icon and a left-aligned title. */
export function formHeaderLayout(os: typeof Platform.OS): FormHeaderLayout {
  return os === 'ios'
    ? { titleAlign: 'center', cancel: 'text' }
    : { titleAlign: 'left', cancel: 'icon' };
}

/**
 * The options of the native header of a form (charter 5.2): its title and, at the left in place of
 * the back button, « Annuler » or the close icon. Nothing at the right.
 *
 * On iOS « Annuler » is a native header item, not a custom view: iOS 26 wraps a custom `headerLeft`
 * in a glass capsule whose colour ignores the app's theme (fawn text on light grey in dark mode),
 * while a native item is drawn by the system. It is plain fawn text (`primary`, mock-ups
 * « Formulaire », decision of issue #81): `hidesSharedBackground` removes the glass pill the system
 * would draw around a bar item, and the label colour is set on the item. Android: a bare close
 * glyph, no disc, and a bar on the page colour with the title at 20 / 500, as the small top app bar
 * of the mock-up.
 */
export function formHeaderOptions({
  title,
  onCancel,
  theme,
  os = Platform.OS,
}: {
  title: string;
  onCancel?: () => void;
  theme: Pick<Theme, 'colors'>;
  os?: typeof Platform.OS;
}): NativeStackNavigationOptions {
  const { colors } = theme;
  const { titleAlign, cancel } = formHeaderLayout(os);
  const options: NativeStackNavigationOptions = { title, headerTitleAlign: titleAlign };
  if (os === 'android') {
    options.headerStyle = { backgroundColor: colors.background };
    options.headerBackground = () => (
      <View style={{ flex: 1, backgroundColor: colors.background }} />
    );
    options.headerTitleStyle = {
      color: colors.text,
      fontSize: detailTopBar.androidTitle.fontSize,
      fontWeight: detailTopBar.androidTitle.fontWeight,
    };
  }
  if (!onCancel) return options;
  if (cancel === 'text') {
    return {
      ...options,
      headerBackVisible: false,
      headerTitle: ({ children }) => <FormHeaderTitle>{children}</FormHeaderTitle>,
      unstable_headerLeftItems: () => [
        {
          type: 'button',
          label: t.common.cancel,
          onPress: onCancel,
          variant: 'plain',
          hidesSharedBackground: true,
          tintColor: colors.primary,
          labelStyle: { color: colors.primary },
        },
      ],
    };
  }
  return {
    ...options,
    headerBackVisible: false,
    headerLeft: () => (
      <IconButton
        icon="close"
        variant="bar"
        accessibilityLabel={t.common.close}
        onPress={onCancel}
      />
    ),
  };
}

/**
 * The ordinary header of a pushed screen (the back button and the title), for a screen that shows a
 * form and its saved state in turn. The options a screen sets stay until they are set again, so
 * every option of `formHeaderOptions` goes back to the stack's own value here.
 */
export function backHeaderOptions({
  title,
  theme,
  os = Platform.OS,
}: {
  title: string;
  theme: Pick<Theme, 'colors' | 'dark'>;
  os?: typeof Platform.OS;
}): NativeStackNavigationOptions {
  return {
    headerTitle: undefined,
    headerTitleAlign: undefined,
    headerBackVisible: undefined,
    headerLeft: undefined,
    unstable_headerLeftItems: undefined,
    ...stackScreenOptions(theme, os),
    title,
  };
}

/**
 * The first screen of a navigator has no back button of its own (the legal stack, reached from
 * outside the signed-in stack): the same back control as the others, on iOS a native item with a
 * chevron, on Android the back arrow.
 */
export function backItemOptions({
  onBack,
  os = Platform.OS,
}: {
  onBack: () => void;
  os?: typeof Platform.OS;
}): NativeStackNavigationOptions {
  if (os === 'ios') {
    return {
      unstable_headerLeftItems: () => [
        {
          type: 'button',
          label: t.common.back,
          icon: { type: 'sfSymbol', name: 'chevron.left' },
          onPress: onBack,
        },
      ],
    };
  }
  return {
    headerLeft: () => (
      <IconButton
        icon="back"
        variant="compact"
        accessibilityLabel={t.common.back}
        onPress={onBack}
      />
    ),
  };
}

/**
 * What a scroll container passes as `contentInsetAdjustmentBehavior`. Under the glass header of iOS 26
 * the screen extends beneath the header: the system then insets the content below it and lets it
 * scroll under the glass. Without a header (tabs, the walk detail, root screens) the content must
 * not be inset, or it would drop below the status bar. A header is there when the stack gives a
 * header height above zero.
 */
export function useHeaderInsetBehavior(
  os: typeof Platform.OS = Platform.OS,
): 'automatic' | 'never' {
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  return os === 'ios' && headerHeight > 0 ? 'automatic' : 'never';
}
