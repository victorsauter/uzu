import { fireEvent, screen } from '@testing-library/react-native';
import { Platform, processColor, StyleSheet } from 'react-native';

import { withAlpha } from '@/lib/color';
import { iconNodes as icons, spinnerNodes } from '@/test/nodes';
import { renderWithTheme } from '@/test/render';
import { darkTheme, lightTheme } from '@/theme';

import { Button, type ButtonSize, type ButtonVariant } from '..';

afterEach(() => {
  Platform.OS = 'ios';
});

const button = (name: string) => screen.getByRole('button', { name });
const styleOf = (name: string) => StyleSheet.flatten(button(name).props.style);
const labelStyle = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style);

describe('Button variants', () => {
  it.each([
    ['light', lightTheme],
    ['dark', darkTheme],
  ] as const)('draws its fill and its label from the %s theme', async (scheme, theme) => {
    const { colors } = theme;
    const expected: Record<ButtonVariant, [string | undefined, string]> = {
      primary: [colors.primary, colors.onPrimary],
      tonal: [colors.primarySoft, colors.primary],
      plain: [undefined, colors.primary],
      dangerSoft: [colors.dangerSoft, colors.danger],
      danger: [colors.danger, colors.onDanger],
      onBanner: [colors.surface, colors.primary],
    };
    const variants = Object.keys(expected) as ButtonVariant[];
    await renderWithTheme(
      <>
        {variants.map((variant) => (
          <Button key={variant} label={variant} variant={variant} onPress={() => {}} />
        ))}
      </>,
      scheme,
    );
    for (const variant of variants) {
      const [fill, label] = expected[variant];
      expect(styleOf(variant).backgroundColor).toBe(fill);
      expect(labelStyle(variant).color).toBe(label);
    }
  });

  it('is a primary button of the medium size by default', async () => {
    await renderWithTheme(<Button label="Valider" onPress={() => {}} />);
    expect(styleOf('Valider').backgroundColor).toBe(lightTheme.colors.primary);
    expect(styleOf('Valider').minHeight).toBe(lightTheme.controlHeights.md);
  });

  it('is a capsule, with no border and no transparency', async () => {
    await renderWithTheme(<Button label="Valider" onPress={() => {}} />);
    const style = styleOf('Valider');
    expect(style.borderRadius).toBe(lightTheme.radii.pill);
    expect(style.borderWidth).toBeUndefined();
    expect(style.opacity).toBeUndefined();
  });

  it('outlines only the button of a banner, in the colour given, and not while disabled', async () => {
    await renderWithTheme(
      <>
        <Button label="Bandeau" variant="onBanner" outline="danger" onPress={() => {}} />
        <Button label="Inactif" variant="onBanner" outline="danger" disabled onPress={() => {}} />
        <Button label="Tonal" variant="tonal" outline="danger" onPress={() => {}} />
      </>,
    );
    expect(styleOf('Bandeau')).toMatchObject({
      borderWidth: lightTheme.borderWidths.control,
      borderColor: lightTheme.colors.danger,
      minHeight: lightTheme.controlHeights.md,
    });
    expect(styleOf('Inactif').borderWidth).toBeUndefined();
    expect(styleOf('Tonal').borderWidth).toBeUndefined();
  });
});

describe('Button sizes', () => {
  it.each([
    ['sm', 36, 14, 14, 18],
    ['md', 44, 18, 15, 20],
    ['lg', 52, 24, 17, 22],
  ] as const)(
    'draws %s at %p high, with %p of padding and a %p / %p label',
    async (size: ButtonSize, height, padding, fontSize, lineHeight) => {
      await renderWithTheme(<Button label="Valider" size={size} onPress={() => {}} />);
      const style = styleOf('Valider');
      expect(style.minHeight).toBe(height);
      expect(style.paddingHorizontal).toBe(padding);
      expect(labelStyle('Valider')).toMatchObject({ fontSize, lineHeight, fontWeight: '600' });
    },
  );

  it('reads its metrics from the tokens', () => {
    expect(lightTheme.controlHeights).toEqual({ sm: 36, md: 44, lg: 52 });
    expect(lightTheme.buttonPaddings).toEqual({ sm: 14, md: 18, lg: 24 });
  });
});

describe('Button touch target', () => {
  it.each([
    ['ios', 'sm', { top: 4, bottom: 4 }],
    ['ios', 'md', undefined],
    ['ios', 'lg', undefined],
    ['android', 'sm', { top: 6, bottom: 6 }],
    ['android', 'md', { top: 2, bottom: 2 }],
    ['android', 'lg', undefined],
  ] as const)('on %s, size %s has a hit slop of %j', async (os, size, hitSlop) => {
    Platform.OS = os;
    await renderWithTheme(<Button label="Valider" size={size} onPress={() => {}} />);
    expect(button('Valider').props.hitSlop).toEqual(hitSlop);
  });

  it('is never narrower than the target, even for a plain button with a short label', async () => {
    await renderWithTheme(<Button label="Ok" variant="plain" size="sm" onPress={() => {}} />);
    expect(styleOf('Ok').minWidth).toBe(44);
    Platform.OS = 'android';
    await renderWithTheme(<Button label="Non" variant="plain" size="sm" onPress={() => {}} />);
    expect(styleOf('Non').minWidth).toBe(48);
  });
});

describe('Button states', () => {
  it('shows a disabled button as a muted fill and a muted label, with no transparency', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <Button label="Envoyer" variant="primary" disabled onPress={onPress} />,
      'dark',
    );
    const { colors } = darkTheme;
    expect(styleOf('Envoyer').backgroundColor).toBe(colors.surfaceMuted);
    expect(styleOf('Envoyer').opacity).toBeUndefined();
    expect(labelStyle('Envoyer').color).toBe(colors.textMuted);
    expect(button('Envoyer')).toBeDisabled();
    await fireEvent.press(button('Envoyer'));
    expect(onPress).not.toHaveBeenCalled();
  });

  it('mutes every variant the same way when disabled', async () => {
    const variants: ButtonVariant[] = ['tonal', 'plain', 'dangerSoft', 'danger'];
    await renderWithTheme(
      <>
        {variants.map((variant) => (
          <Button key={variant} label={variant} variant={variant} disabled onPress={() => {}} />
        ))}
      </>,
    );
    for (const variant of variants) {
      expect(styleOf(variant).backgroundColor).toBe(lightTheme.colors.surfaceMuted);
      expect(labelStyle(variant).color).toBe(lightTheme.colors.textMuted);
    }
  });

  it('puts a spinner in place of the label while loading, and ignores presses', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<Button label="Envoyer" loading onPress={onPress} />);
    expect(button('Envoyer')).toBeBusy();
    expect(button('Envoyer')).toBeDisabled();
    expect(spinnerNodes()).toHaveLength(1);
    expect(screen.queryByText('Envoyer')).toBeNull();
    await fireEvent.press(button('Envoyer'));
    expect(onPress).not.toHaveBeenCalled();
  });

  it('keeps the label in the layout while loading, so that the width does not change', async () => {
    await renderWithTheme(<Button label="Envoyer" loading onPress={() => {}} />);
    const label = screen.getByText('Envoyer', { includeHiddenElements: true });
    // The row that holds it is invisible, not removed.
    let row = label.parent;
    while (row && StyleSheet.flatten(row.props.style)?.opacity === undefined) row = row.parent;
    expect(StyleSheet.flatten(row?.props.style).opacity).toBe(0);
  });

  it('keeps its own fill while loading (it is not a disabled button)', async () => {
    await renderWithTheme(<Button label="Envoyer" loading onPress={() => {}} />);
    expect(styleOf('Envoyer').backgroundColor).toBe(lightTheme.colors.primary);
  });

  it('is not busy when it is idle', async () => {
    await renderWithTheme(<Button label="Envoyer" onPress={() => {}} />);
    expect(button('Envoyer')).not.toBeBusy();
    expect(button('Envoyer')).toBeEnabled();
  });

  it('calls onPress', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<Button label="Valider" onPress={onPress} />);
    await fireEvent.press(button('Valider'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('Button icon and accessibility', () => {
  it('draws an icon of 20 at the left of the label, 8 away', async () => {
    await renderWithTheme(<Button label="Ajouter" icon="plus" onPress={() => {}} />);
    expect(icons()).toHaveLength(1);
    expect(icons()[0]!.props).toMatchObject({
      name: 'plus',
      size: 20,
      tintColor: lightTheme.colors.onPrimary,
    });
    const row = screen.getByText('Ajouter').parent!;
    expect(StyleSheet.flatten(row.props.style)).toMatchObject({
      flexDirection: 'row',
      gap: lightTheme.spacing.sm,
    });
    // Before the label in reading order.
    expect(row.children[0]).not.toBe(screen.getByText('Ajouter'));
  });

  it('draws no icon unless asked', async () => {
    await renderWithTheme(<Button label="Ajouter" onPress={() => {}} />);
    expect(icons()).toHaveLength(0);
  });

  it('is a button named by its label, or by an explicit label', async () => {
    await renderWithTheme(
      <>
        <Button label="Valider" onPress={() => {}} />
        <Button label="OK" accessibilityLabel="Valider la demande" onPress={() => {}} />
      </>,
    );
    expect(button('Valider')).toBeTruthy();
    expect(button('Valider la demande')).toBeTruthy();
  });

  it('reports its disabled state to the screen reader', async () => {
    await renderWithTheme(<Button label="Valider" disabled onPress={() => {}} />);
    expect(button('Valider').props.accessibilityState).toMatchObject({
      disabled: true,
      busy: false,
    });
  });
});

describe('Button press feedback', () => {
  it('has no ripple on iOS', async () => {
    await renderWithTheme(<Button label="Valider" onPress={() => {}} />);
    expect(button('Valider').props.nativeForegroundAndroid).toBeUndefined();
  });

  it('has a ripple on Android, tinted with the label colour and clipped to the capsule', async () => {
    Platform.OS = 'android';
    await renderWithTheme(<Button label="Valider" variant="tonal" onPress={() => {}} />);
    const ripple = button('Valider').props.nativeForegroundAndroid;
    expect(ripple.borderless).toBe(false);
    expect(ripple.color).toBe(
      processColor(withAlpha(lightTheme.colors.primary, lightTheme.opacity.ripple)),
    );
    expect(styleOf('Valider')).toMatchObject({
      overflow: 'hidden',
      borderRadius: lightTheme.radii.pill,
    });
  });
});
