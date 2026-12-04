import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import type { UserSummary } from '@/api/types';
import { renderWithTheme } from '@/test/render';
import {
  avatarInitials,
  avatarSizes,
  avatarStack,
  darkColors,
  lightColors,
  touchTarget,
  type AvatarSize,
} from '@/theme/tokens';

import { AvatarStack } from '../AvatarStack';

const names = ['Anna Roth', 'Ben Keller', 'Cleo Meier', 'Dora Frei', 'Emil Vogt'];
const users: UserSummary[] = names.map((displayName, index) => ({
  id: `u${index}`,
  displayName,
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
}));
const LABEL = 'Anna, Ben et 3 autres';

describe('AvatarStack', () => {
  it('shows three pictures and a « +N » bubble for the rest', async () => {
    await renderWithTheme(<AvatarStack users={users} accessibilityLabel={LABEL} />);
    // Hidden from the screen reader, the pictures are still drawn.
    for (const initials of ['AR', 'BK', 'CM']) {
      expect(screen.getByText(initials, { includeHiddenElements: true })).toBeTruthy();
    }
    expect(screen.queryByText('DF', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText('+2', { includeHiddenElements: true })).toBeTruthy();
  });

  it('shows no bubble when everybody fits, and honours `max`', async () => {
    await renderWithTheme(<AvatarStack users={users.slice(0, 3)} accessibilityLabel={LABEL} />);
    expect(screen.queryByTestId('avatar-stack-more')).toBeNull();
    await renderWithTheme(<AvatarStack users={users} max={1} accessibilityLabel="Un" />);
    expect(screen.getByText('+4', { includeHiddenElements: true })).toBeTruthy();
  });

  it('is 24 (xs) by default and takes a name of the avatar scale', async () => {
    await renderWithTheme(<AvatarStack users={users} accessibilityLabel={LABEL} />);
    const photo = (name: string) =>
      StyleSheet.flatten(
        screen.getByText(name, { includeHiddenElements: true }).parent!.props.style,
      );
    expect(photo('AR')).toMatchObject({ width: avatarSizes.xs, height: avatarSizes.xs });
    await renderWithTheme(<AvatarStack users={users} size="sm" accessibilityLabel={LABEL} />);
    expect(
      StyleSheet.flatten(
        screen.getAllByTestId('avatar-stack-more', { includeHiddenElements: true })[0]!.props.style,
      ),
    ).toMatchObject({ width: avatarSizes.sm, height: avatarSizes.sm });
  });

  it.each(Object.keys(avatarSizes) as AvatarSize[])(
    'overlaps each picture by the token share and rings it, at size %s',
    async (size) => {
      await renderWithTheme(<AvatarStack users={users} size={size} accessibilityLabel={LABEL} />);
      const second = screen.getByText('BK', { includeHiddenElements: true }).parent!.parent!;
      const ring = StyleSheet.flatten(second.props.style);
      expect(ring.marginLeft).toBe(-Math.round(avatarSizes[size] * avatarStack.overlap));
      expect(ring.padding).toBe(avatarStack.ring);
      const bubble = StyleSheet.flatten(
        screen.getByText('+2', { includeHiddenElements: true }).props.style,
      );
      expect(bubble).toMatchObject({ fontSize: avatarInitials[size].fontSize });
    },
  );

  it.each([
    ['light', lightColors],
    ['dark', darkColors],
  ] as const)('rings in the surface colour behind it by default (%s)', async (scheme, colors) => {
    await renderWithTheme(<AvatarStack users={users} accessibilityLabel={LABEL} />, scheme);
    const first = screen.getByText('AR', { includeHiddenElements: true }).parent!.parent!;
    expect(StyleSheet.flatten(first.props.style).backgroundColor).toBe(colors.surface);
  });

  it('rings in the screen background when it sits on the screen', async () => {
    await renderWithTheme(
      <AvatarStack users={users} ringColor="background" accessibilityLabel={LABEL} />,
    );
    const first = screen.getByText('AR', { includeHiddenElements: true }).parent!.parent!;
    expect(StyleSheet.flatten(first.props.style).backgroundColor).toBe(lightColors.background);
  });

  it('reads as one element with the label given', async () => {
    await renderWithTheme(<AvatarStack users={users} accessibilityLabel={LABEL} />);
    expect(screen.getByRole('image', { name: LABEL })).toBeTruthy();
    // The pictures inside are not read one by one.
    expect(screen.queryByLabelText('Photo de Anna Roth')).toBeNull();
  });

  it('becomes a button with at least the touch target when it opens something', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <AvatarStack
        users={users}
        accessibilityLabel={LABEL}
        accessibilityHint="Ouvre la liste"
        onPress={onPress}
      />,
    );
    const button = screen.getByRole('button', { name: LABEL });
    expect(button.props.accessibilityHint).toBe('Ouvre la liste');
    expect(StyleSheet.flatten(button.props.style).minHeight).toBeGreaterThanOrEqual(touchTarget);
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
