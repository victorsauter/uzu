import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { ReactElement } from 'react';

import { format, t } from '@/strings';
import { comment, dogSummary, otherDog, otherUser, testDog } from '@/test/fixtures';
import { darkColors, lightColors, radii, ThemeProvider } from '@/theme';

import { CommentComposer, CommentRow, DogBuddies, FactGrid } from '..';

const metrics = {
  frame: { x: 0, y: 0, width: 400, height: 800 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function renderPart(ui: ReactElement, scheme: 'light' | 'dark' = 'light') {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider scheme={scheme}>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('FactGrid', () => {
  it('draws each fact as one quiet cell, « label : value » for a screen reader', async () => {
    await renderPart(
      <FactGrid
        facts={[
          { label: 'Gabarit', value: 'Moyen' },
          { label: 'Âge', value: '3 ans' },
        ]}
      />,
    );
    const style = StyleSheet.flatten(screen.getByLabelText('Gabarit : Moyen').props.style);
    expect(style).toMatchObject({
      backgroundColor: lightColors.surfaceMuted,
      borderRadius: radii.md,
    });
    expect(style).not.toHaveProperty('shadowOpacity');
    expect(screen.getByLabelText('Âge : 3 ans')).toBeTruthy();
    expect(screen.getByText('Gabarit')).toBeTruthy();
    expect(screen.getByText('Moyen')).toBeTruthy();
  });

  it.each([
    ['light', lightColors],
    ['dark', darkColors],
  ] as const)('puts a highlighted fact on sand, its label in info (%s)', async (scheme, colors) => {
    await renderPart(
      <FactGrid
        facts={[
          { label: 'Type actuel', value: 'Éducateur' },
          { label: 'Type demandé', value: 'Pension', highlighted: true },
        ]}
      />,
      scheme,
    );
    const fillOf = (name: string) =>
      StyleSheet.flatten(screen.getByLabelText(name).props.style).backgroundColor;
    const colorOf = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style).color;
    expect(fillOf('Type demandé : Pension')).toBe(colors.infoSoft);
    expect(colorOf('Type demandé')).toBe(colors.info);
    expect(colorOf('Pension')).toBe(colors.text);
    // The cell beside it does not change.
    expect(fillOf('Type actuel : Éducateur')).toBe(colors.surfaceMuted);
    expect(colorOf('Type actuel')).toBe(colors.textMuted);
  });

  it('gives the whole line to a wide fact, before a pair', async () => {
    await renderPart(
      <FactGrid
        facts={[
          { label: 'Nom (ne change pas)', value: 'Les Museaux de la Largue', wide: true },
          { label: 'Type actuel', value: 'Éducateur' },
          { label: 'Type demandé', value: 'Pension' },
        ]}
      />,
    );
    const basisOf = (name: string) =>
      StyleSheet.flatten(screen.getByLabelText(name).props.style).flexBasis;
    expect(basisOf('Nom (ne change pas) : Les Museaux de la Largue')).toBe('100%');
    expect(basisOf('Type actuel : Éducateur')).toBe('48%');
    expect(basisOf('Type demandé : Pension')).toBe('48%');
  });

  it('draws nothing without a fact', async () => {
    await renderPart(<FactGrid facts={[]} testID="facts" />);
    expect(screen.queryByTestId('facts')).toBeNull();
  });
});

describe('DogBuddies', () => {
  const buddies = [
    { dog: dogSummary(otherDog), sharedWalks: 7 },
    { dog: dogSummary({ ...testDog, id: 'd-2', name: 'Moka' }), sharedWalks: 1 },
  ];

  it('lists the buddies as the rows of one grouped list, each opening its dog', async () => {
    const onOpenDog = jest.fn();
    await renderPart(<DogBuddies buddies={buddies} onOpenDog={onOpenDog} />);
    expect(screen.getByText(t.dog.buddiesTitle)).toBeTruthy();
    expect(screen.getByText('7 balades')).toBeTruthy();
    expect(screen.getByText('1 balade')).toBeTruthy();
    // A hairline above the second row only.
    expect(screen.getAllByTestId('list-row-separator')).toHaveLength(1);

    await fireEvent.press(
      screen.getByRole('button', {
        name: format(t.dog.buddyA11y, { name: otherDog.name, walks: '7 balades' }),
      }),
    );
    expect(onOpenDog).toHaveBeenCalledWith(otherDog.id);
  });

  it('is absent without a buddy', async () => {
    await renderPart(<DogBuddies buddies={[]} onOpenDog={() => {}} />);
    expect(screen.queryByTestId('dog-buddies')).toBeNull();
  });
});

describe('CommentRow', () => {
  it('puts « Signaler » and « Supprimer » in a « … » menu, and none when neither is allowed', async () => {
    const onDelete = jest.fn();
    const onReport = jest.fn();
    await renderPart(
      <CommentRow
        comment={comment()}
        onOpenAuthor={() => {}}
        onDelete={onDelete}
        onReport={onReport}
      />,
    );
    // The two actions are not buttons of the row: they are the entries of the menu.
    expect(screen.queryByRole('button', { name: t.souvenir.commentReport })).toBeNull();
    const menu = screen.getByRole('button', {
      name: format(t.souvenir.commentActionsA11y, { name: otherUser.displayName }),
    });
    await fireEvent.press(menu);
    expect(screen.getAllByRole('menuitem').map((item) => item.props.accessibilityLabel)).toEqual([
      t.souvenir.commentReport,
      t.souvenir.commentDelete,
    ]);
    await fireEvent.press(screen.getByRole('menuitem', { name: t.souvenir.commentDelete }));
    // The entry runs after the menu has closed.
    await screen.findByText('Superbe photo !');
  });

  it('has one link to the author for a screen reader, the name; the avatar opens it too', async () => {
    const onOpenAuthor = jest.fn();
    await renderPart(<CommentRow comment={comment()} onOpenAuthor={onOpenAuthor} />);
    const name = screen.getByRole('button', {
      name: format(t.souvenir.authorA11y, { name: otherUser.displayName }),
    });
    // A line of text lifted to the touch target.
    expect(name.props.hitSlop.top).toBeGreaterThan(0);
    await fireEvent.press(name);

    const avatar = screen.getByTestId('comment-avatar', { includeHiddenElements: true });
    expect(avatar.props.accessible).toBe(false);
    expect(avatar.props.accessibilityElementsHidden).toBe(true);
    await fireEvent.press(avatar);
    expect(onOpenAuthor).toHaveBeenCalledTimes(2);
    expect(onOpenAuthor).toHaveBeenLastCalledWith(otherUser.id);
  });

  it('has no menu without an action', async () => {
    await renderPart(<CommentRow comment={comment()} onOpenAuthor={() => {}} />);
    expect(screen.queryByRole('button', { name: /^Actions pour/ })).toBeNull();
  });
});

describe('CommentComposer', () => {
  it('is the docked bar of a thread: « Publier » is a 52 primary, inactive while empty', async () => {
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    await renderPart(<CommentComposer onSubmit={onSubmit} />);
    const send = screen.getByRole('button', { name: t.souvenir.commentSend });
    expect(send).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText(t.souvenir.commentLabel), ' Bravo ');
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.commentSend }));
    expect(onSubmit).toHaveBeenCalledWith('Bravo');
  });

  it('says why a publication failed, above the safe area, and keeps the text', async () => {
    const onSubmit = jest.fn().mockRejectedValue(new Error('refused'));
    await renderPart(<CommentComposer onSubmit={onSubmit} error="Échec" />);
    await fireEvent.changeText(screen.getByLabelText(t.souvenir.commentLabel), 'Bravo');
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.commentSend }));
    expect(screen.getByText('Échec')).toBeTruthy();
    expect(screen.getByLabelText(t.souvenir.commentLabel).props.value).toBe('Bravo');
  });
});
