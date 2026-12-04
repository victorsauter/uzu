import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { t } from '@/strings';
import { iconNodes } from '@/test/nodes';
import { renderWithTheme } from '@/test/render';
import {
  avatarGlyphs,
  avatarInitials,
  avatarSizes,
  darkColors,
  dogTag,
  iconSizes,
  lightColors,
  type AvatarSize,
} from '@/theme/tokens';

import { Avatar } from '../Avatar';

const label = 'Photo de Marie Schmitt';

describe('Avatar', () => {
  it('shows the picture, not the initials, while there is a photo', async () => {
    await renderWithTheme(<Avatar name="Marie Schmitt" photo={{ photoUrl: '/photos/a.png' }} />);

    expect(screen.getByLabelText(label)).toBeTruthy();
    expect(screen.queryByText('MS')).toBeNull();
  });

  it('falls back to the initials when the picture cannot be loaded', async () => {
    await renderWithTheme(
      <Avatar name="Marie Schmitt" photo={{ photoUrl: '/photos/missing.png' }} />,
    );

    await fireEvent(screen.getByLabelText(label), 'error');

    expect(screen.getByText('MS')).toBeTruthy();
  });

  it('tries a new picture after a failure', async () => {
    const view = await renderWithTheme(
      <Avatar name="Marie Schmitt" photo={{ photoUrl: '/photos/missing.png' }} />,
    );
    await fireEvent(screen.getByLabelText(label), 'error');
    expect(screen.getByText('MS')).toBeTruthy();

    await view.rerender(<Avatar name="Marie Schmitt" photo={{ photoUrl: '/photos/b.png' }} />);

    expect(screen.queryByText('MS')).toBeNull();
  });
});

const sizeNames = Object.keys(avatarSizes) as AvatarSize[];
const circle = (name = 'Photo de Marie Schmitt') =>
  StyleSheet.flatten(screen.getByLabelText(name).props.style);

describe('Avatar sizes', () => {
  it.each(sizeNames)('draws the size name %s as a circle of its diameter', async (name) => {
    await renderWithTheme(<Avatar name="Marie Schmitt" size={name} />);
    expect(circle()).toMatchObject({
      width: avatarSizes[name],
      height: avatarSizes[name],
      borderRadius: avatarSizes[name] / 2,
      flexShrink: 0,
    });
  });

  it('draws the 20 thumbnail of a dog tag as the size tag, with its letters and glyph', async () => {
    await renderWithTheme(<Avatar name="Marie Schmitt" size="tag" />);
    expect(circle()).toMatchObject({ width: dogTag.thumbnail, height: dogTag.thumbnail });
    expect(StyleSheet.flatten(screen.getByText('MS').props.style)).toMatchObject(
      avatarInitials.tag,
    );
    await renderWithTheme(<Avatar name="Rex" kind="dog" size="tag" />);
    expect(iconNodes()[0]!.props.size).toBe(iconSizes[avatarGlyphs.tag]);
  });

  it('is 44 (md) when no size is given', async () => {
    await renderWithTheme(<Avatar name="Marie Schmitt" />);
    expect(circle()).toMatchObject({ width: avatarSizes.md, height: avatarSizes.md });
  });

  it.each(sizeNames)('draws the picture at the size %s too', async (name) => {
    await renderWithTheme(
      <Avatar name="Marie Schmitt" size={name} photo={{ photoUrl: '/photos/a.png' }} />,
    );
    expect(circle()).toMatchObject({ width: avatarSizes[name], height: avatarSizes[name] });
  });

  it.each(sizeNames)('sets the initials of size %s from the token', async (name) => {
    await renderWithTheme(<Avatar name="Marie Schmitt" size={name} />);
    const style = StyleSheet.flatten(screen.getByText('MS').props.style);
    expect(style).toMatchObject(avatarInitials[name]);
    // The two letters stay inside the circle.
    expect(style.lineHeight).toBeLessThan(avatarSizes[name]);
  });
});

describe('Avatar fallbacks', () => {
  it('shows a person as initials in warm black on sand in light', async () => {
    await renderWithTheme(<Avatar name="Marie Schmitt" />);
    expect(circle().backgroundColor).toBe(lightColors.infoSoft);
    expect(StyleSheet.flatten(screen.getByText('MS').props.style).color).toBe(lightColors.text);
  });

  it('shows a person as initials in info on sand in dark', async () => {
    await renderWithTheme(<Avatar name="Marie Schmitt" />, 'dark');
    expect(circle().backgroundColor).toBe(darkColors.infoSoft);
    expect(StyleSheet.flatten(screen.getByText('MS').props.style).color).toBe(darkColors.info);
  });

  it.each([
    ['light', lightColors],
    ['dark', darkColors],
  ] as const)(
    'shows a dog as a paw in info on sand, even with a name (%s)',
    async (scheme, colors) => {
      await renderWithTheme(<Avatar name="Rex" kind="dog" size="lg" />, scheme);
      expect(screen.queryByText('R')).toBeNull();
      expect(circle('Photo de Rex').backgroundColor).toBe(colors.infoSoft);
      expect(iconNodes()[0]!.props).toMatchObject({
        name: 'pawprint',
        tintColor: colors.info,
        size: iconSizes[avatarGlyphs.lg],
      });
    },
  );

  it('shows the placeholder icon of a person without a name, on sand', async () => {
    await renderWithTheme(<Avatar name="  " placeholderIcon="building" />);
    expect(iconNodes()[0]!.props.name).toBe('building.2.fill');
    expect(circle(t.a11y.photo).backgroundColor).toBe(lightColors.infoSoft);
  });

  it.each(sizeNames)(
    'draws the glyph of size %s from the token, smaller than the circle',
    async (name) => {
      await renderWithTheme(<Avatar name="Rex" kind="dog" size={name} />);
      expect(iconNodes()[0]!.props.size).toBe(iconSizes[avatarGlyphs[name]]);
      expect(iconSizes[avatarGlyphs[name]]).toBeLessThan(avatarSizes[name]);
    },
  );

  it('can sit on a sand background with another fill', async () => {
    await renderWithTheme(<Avatar name="Marie Schmitt" background="surface" />);
    expect(circle().backgroundColor).toBe(lightColors.surface);
  });
});

describe('Avatar foreground', () => {
  it('draws the glyph in the given colour, on a fawn circle (a walk)', async () => {
    await renderWithTheme(
      <Avatar name="" placeholderIcon="paw" background="primary" foreground="onPrimary" />,
    );
    expect(circle(t.a11y.photo).backgroundColor).toBe(lightColors.primary);
    expect(iconNodes()[0]!.props.tintColor).toBe(lightColors.onPrimary);
  });

  it('draws initials in the given colour', async () => {
    await renderWithTheme(<Avatar name="Marie Schmitt" foreground="primary" />);
    expect(StyleSheet.flatten(screen.getByText('MS').props.style).color).toBe(lightColors.primary);
  });
});

describe('Avatar accessibility', () => {
  it('is an image with a French label', async () => {
    await renderWithTheme(<Avatar name="Marie Schmitt" />);
    expect(screen.getByRole('image', { name: 'Photo de Marie Schmitt' })).toBeTruthy();
  });

  it('is skipped by screen readers when decorative', async () => {
    await renderWithTheme(<Avatar name="Marie Schmitt" decorative />);
    expect(screen.queryByRole('image')).toBeNull();
    expect(screen.queryByLabelText('Photo de Marie Schmitt')).toBeNull();
  });
});
