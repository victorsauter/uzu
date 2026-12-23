import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { t } from '@/strings';
import { careFixture, careRequestFixture } from '@/test/fixtures';
import { renderWithTheme } from '@/test/render';
import { darkColors, lightColors, radii } from '@/theme';

import { AgendaEntryRow, CareDisclaimer } from '..';

const style = (el: { props: { style?: unknown } }) =>
  StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;

describe('CareDisclaimer', () => {
  it.each([
    ['light', lightColors],
    ['dark', darkColors],
  ] as const)('is a tinted card with its one button (%s)', async (scheme, colors) => {
    const onAccept = jest.fn();
    await renderWithTheme(<CareDisclaimer onAccept={onAccept} />, scheme);
    const card = screen.getByText(t.care.disclaimerTitle).parent as never;
    expect(style(card)).toMatchObject({ backgroundColor: colors.primarySoft });
    expect(style(card)).not.toHaveProperty('shadowOpacity');
    await fireEvent.press(screen.getByRole('button', { name: t.care.disclaimerAccept }));
    expect(onAccept).toHaveBeenCalledTimes(1);
  });
});

describe('AgendaEntryRow', () => {
  it('is one button for a care, named by its title, period, person and state', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<AgendaEntryRow care={careFixture()} role="Owner" onPress={onPress} />);
    const row = screen.getByRole('button', { name: /^Garde à la journée · Biscotte\..*À venir/ });
    await fireEvent.press(row);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('says where an open request stands, from the owner and from the carer', async () => {
    const request = careRequestFixture();
    await renderWithTheme(
      <>
        <AgendaEntryRow request={request} role="Owner" onPress={() => {}} />
        <AgendaEntryRow request={request} role="Carer" onPress={() => {}} />
      </>,
    );
    expect(screen.getByText(t.care.openRequest)).toBeTruthy();
    expect(screen.getByText(t.care.applicationSent)).toBeTruthy();
  });
});
