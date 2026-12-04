import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import type { UserSummary } from '@/api/types';
import { format, t } from '@/strings';
import { renderWithTheme } from '@/test/render';
import { lightColors, readingWidth, rowHeights } from '@/theme';

import { Button, FriendButton, FriendRow, LegalDocument, ListGroup } from '..';

const style = (el: { props: { style?: unknown } }) =>
  StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;

const lea: UserSummary = {
  id: '6f1d3c1e-0000-4000-8000-000000000101',
  displayName: 'Léa Martin',
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};

/** The fill of the capsule of a button, by its accessible name. */
const fillOf = (name: string) => {
  const button = screen.getByRole('button', { name });
  const nodes = [button, ...(button.children as never[])];
  for (const node of nodes) {
    const found = (node as { props?: { style?: unknown } }).props?.style;
    const fill = found ? style({ props: { style: found } }).backgroundColor : undefined;
    if (fill) return fill;
  }
  return undefined;
};

const noop = () => {};
const handlers = {
  onSend: noop,
  onCancel: noop,
  onAccept: noop,
  onIgnore: noop,
  onRemove: noop,
};

describe('FriendRow', () => {
  it('is a row of 68 in a group, with its answer buttons under it', async () => {
    await renderWithTheme(
      <ListGroup>
        <FriendRow
          user={lea}
          message="Salut !"
          onPress={noop}
          onReport={noop}
          actions={
            <>
              <Button label="Accepter" variant="tonal" onPress={noop} />
              <Button label="Ignorer" variant="plain" onPress={noop} />
            </>
          }
        />
      </ListGroup>,
    );
    const row = screen.getByRole('button', { name: 'Léa Martin' });
    expect(style(row).minHeight).toBe(rowHeights.lg);
    expect(screen.getByText('Salut !')).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: format(t.friends.reportA11y, { name: 'Léa Martin' }),
      }),
    ).toBeTruthy();
    expect(fillOf('Accepter')).not.toBe(lightColors.primary);
  });

  it('reports through a text link, and opens the profile from the row', async () => {
    const onReport = jest.fn();
    const onPress = jest.fn();
    await renderWithTheme(
      <FriendRow user={lea} message="Salut !" onReport={onReport} onPress={onPress} />,
    );
    await fireEvent.press(
      screen.getByRole('button', { name: format(t.friends.reportA11y, { name: 'Léa Martin' }) }),
    );
    expect(onReport).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Léa Martin' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('FriendButton and the one primary button of a profile', () => {
  it('is the primary button by default', async () => {
    await renderWithTheme(<FriendButton state="None" name="Léa" {...handlers} />);
    expect(fillOf(format(t.friends.addA11y, { name: 'Léa' }))).toBe(lightColors.primary);
  });

  it('turns tonal when the screen says it already has its primary', async () => {
    await renderWithTheme(<FriendButton state="None" name="Léa" primary={false} {...handlers} />);
    expect(fillOf(format(t.friends.addA11y, { name: 'Léa' }))).toBe(lightColors.primarySoft);
  });

  it('keeps « Ignorer » quiet beside the primary « Accepter »', async () => {
    await renderWithTheme(<FriendButton state="RequestReceived" name="Léa" {...handlers} />);
    expect(fillOf(format(t.friends.acceptA11y, { name: 'Léa' }))).toBe(lightColors.primary);
    expect(fillOf(format(t.friends.ignoreA11y, { name: 'Léa' }))).toBeUndefined();
  });

  it('tells the screen when the message is being written, and when it is not any more', async () => {
    const onComposingChange = jest.fn();
    await renderWithTheme(
      <FriendButton state="None" name="Léa" onComposingChange={onComposingChange} {...handlers} />,
    );
    await fireEvent.press(
      screen.getByRole('button', { name: format(t.friends.addA11y, { name: 'Léa' }) }),
    );
    expect(onComposingChange).toHaveBeenLastCalledWith(true);
    await fireEvent.press(screen.getByRole('button', { name: t.friends.cancelEdit }));
    expect(onComposingChange).toHaveBeenLastCalledWith(false);
  });
});

describe('LegalDocument', () => {
  it('keeps a reading width, centred, and numbers its sections as headings', async () => {
    await renderWithTheme(
      <LegalDocument
        title="Conditions"
        intro="Introduction."
        sections={[{ title: 'Objet', paragraphs: ['Un paragraphe.'] }]}
      />,
    );
    expect(style(screen.getByTestId('legal-document'))).toMatchObject({
      maxWidth: readingWidth,
      alignSelf: 'center',
    });
    expect(screen.getByRole('header', { name: 'Conditions' })).toBeTruthy();
    expect(screen.getByRole('header', { name: '1. Objet' })).toBeTruthy();
    expect(screen.getByText('Un paragraphe.')).toBeTruthy();
  });
});
