import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { Participant } from '@/api/types';
import { t } from '@/strings';
import { otherDog, otherUser, participant, testDog, testUser } from '@/test/fixtures';
import { renderWithTheme } from '@/test/render';
import { lightColors } from '@/theme';

import { ParticipantsCard, type OwnRegistration, type ParticipantsCardProps } from '..';

const metrics = {
  frame: { x: 0, y: 0, width: 400, height: 800 },
  insets: { top: 60, left: 0, right: 0, bottom: 30 },
};

const pixel = participant(otherDog, 'reg-1');
const moka = participant({ ...otherDog, id: 'd3', name: 'Moka', size: 'Large' }, 'reg-2');
/** My own dog, accepted. */
const mine = participant(testDog, 'reg-me', {
  id: testUser.id,
  displayName: testUser.displayName,
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
});

function setup(overrides: Partial<ParticipantsCardProps> = {}) {
  const props = {
    walk: {
      acceptedDogsCount: 2,
      maxDogs: 6,
      participants: [pixel],
      pendingRegistrations: [],
    },
    currentUserId: testUser.id,
    organizer: false,
    open: true,
    onOpenDog: jest.fn(),
    onOpenUser: jest.fn(),
    onRemove: jest.fn(),
    onAccept: jest.fn(),
    onDecline: jest.fn(),
    ...overrides,
  } satisfies ParticipantsCardProps;
  const render = (ui: ReactElement) =>
    renderWithTheme(<SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>);
  return { props, render: () => render(<ParticipantsCard {...props} />) };
}

const walkWith = (walk: Partial<ParticipantsCardProps['walk']>) => ({
  acceptedDogsCount: 2,
  maxDogs: 6,
  participants: [pixel],
  pendingRegistrations: [] as Participant[],
  ...walk,
});

describe('participants section', () => {
  it('says how many dogs are in and the places, for everyone: the figure and the slots', async () => {
    const { render } = setup({ walk: walkWith({ acceptedDogsCount: 3 }) });
    await render();
    expect(screen.getByRole('header', { name: t.walk.participants })).toBeTruthy();
    expect(screen.getByText('3 / 6')).toBeTruthy();
    // One filled slot (Pixel) and five empty ones.
    expect(screen.getByLabelText('1 chien sur 6')).toBeTruthy();
    expect(screen.getAllByTestId('slot-filled')).toHaveLength(1);
    expect(screen.getAllByTestId('slot-empty')).toHaveLength(5);
  });

  it('draws them in the sand block with the places left (mock-ups « Balade, inscrit »)', async () => {
    const { render } = setup({ walk: walkWith({ acceptedDogsCount: 3, maxDogs: 8 }) });
    await render();
    const block = screen.getByTestId('participants-block');
    expect(StyleSheet.flatten(block.props.style)).toMatchObject({
      borderRadius: 28,
      padding: 16,
      backgroundColor: lightColors.participantsFill,
    });
    expect(within(block).getByText('3 / 8')).toHaveStyle({ color: lightColors.participantsCount });
    expect(within(block).getByText('5 places restantes')).toHaveStyle({
      color: lightColors.participantsCaption,
    });
  });

  it('says « Complet » once every place is taken', async () => {
    const { render } = setup({ walk: walkWith({ acceptedDogsCount: 6 }) });
    await render();
    expect(screen.getByTestId('participants-remaining')).toHaveTextContent(t.walk.full);
  });

  it('keeps the plain title and the mascot line without any dog', async () => {
    const { render } = setup({ walk: walkWith({ acceptedDogsCount: 0, participants: [] }) });
    await render();
    expect(screen.queryByTestId('participants-block')).toBeNull();
    expect(screen.getByText(t.walk.noParticipants)).toBeTruthy();
    expect(screen.getAllByTestId('slot-empty')).toHaveLength(6);
    expect(screen.queryByTestId('slot-filled')).toBeNull();
  });

  it('rings my own dog in the slots, and draws it first as in the mock-ups', async () => {
    const { render } = setup({ walk: walkWith({ participants: [pixel, mine] }) });
    await render();
    expect(screen.getAllByTestId('slot-mine')).toHaveLength(1);
    const [first, second] = screen.getAllByTestId('slot-filled');
    expect(within(first!).queryByTestId('slot-mine')).toBeTruthy();
    expect(within(second!).queryByTestId('slot-mine')).toBeNull();
  });

  it('lists the members as rows of one grouped card, me first, then the footer', async () => {
    const { render } = setup({
      walk: walkWith({ participants: [pixel, mine] }),
      footer: <Text testID="footer">footer</Text>,
    });
    await render();
    expect(screen.getAllByTestId('list-row-separator')).toHaveLength(1);
    const rows = within(screen.getByTestId('participant-rows'))
      .getAllByTestId(/^participant-reg-/)
      .map((row) => row.props.testID);
    expect(rows).toEqual(['participant-reg-me', 'participant-reg-1']);
    expect(screen.getByTestId('footer')).toBeTruthy();
  });
});

describe('a participant row', () => {
  const pixelRow = `${otherUser.displayName}, avec Pixel, petit`;

  it('shows the person first, « avec Pixel · Petit », the dog photo and a chevron; no size chip', async () => {
    const { render } = setup();
    await render();
    const row = within(screen.getByTestId('participant-reg-1'));
    expect(row.getByText(otherUser.displayName)).toBeTruthy();
    expect(row.getByText('avec Pixel · Petit')).toBeTruthy();
    expect(row.getByTestId('participant-dog-reg-1')).toBeTruthy();
    expect(screen.queryByTestId('participant-badges-reg-1')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Actions pour/ })).toBeNull();
  });

  it('says « Toi » on my own row', async () => {
    const { render } = setup({ walk: walkWith({ participants: [pixel, mine] }) });
    await render();
    expect(screen.getByText(t.walk.you)).toBeTruthy();
    expect(screen.queryByText(testUser.displayName)).toBeNull();
    expect(screen.getByText(`avec ${testDog.name} · Moyen`)).toBeTruthy();
  });

  it('opens a menu at the finger with the person and the dog, for any visitor', async () => {
    const { props, render } = setup();
    await render();
    await fireEvent.press(screen.getByRole('button', { name: pixelRow }), {
      nativeEvent: { pageX: 100, pageY: 300 },
    });
    expect(screen.queryByRole('menuitem', { name: t.walk.removeFromWalk })).toBeNull();
    await fireEvent.press(screen.getByRole('menuitem', { name: `Voir ${otherUser.displayName}` }));
    expect(props.onOpenUser).toHaveBeenCalledWith(otherUser.id);
    await waitFor(() => expect(screen.queryByRole('menuitem')).toBeNull());

    await fireEvent.press(screen.getByRole('button', { name: pixelRow }));
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Voir Pixel' }));
    expect(props.onOpenDog).toHaveBeenCalledWith(otherDog.id);
  });

  it('offers the same as screen reader actions', async () => {
    const { props, render } = setup();
    await render();
    const row = screen.getByRole('button', { name: pixelRow });
    expect(row).toHaveProp('accessibilityActions', [
      { name: 'owner', label: `Voir ${otherUser.displayName}` },
      { name: 'dog', label: 'Voir Pixel' },
    ]);
    await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'owner' } });
    expect(props.onOpenUser).toHaveBeenCalledWith(otherUser.id);
    await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'dog' } });
    expect(props.onOpenDog).toHaveBeenCalledWith(otherDog.id);
  });

  it('opens my dog at once from my row: there is nothing else to do with it', async () => {
    const { props, render } = setup({ walk: walkWith({ participants: [mine] }) });
    await render();
    await fireEvent.press(screen.getByRole('button', { name: `Toi, avec ${testDog.name}, moyen` }));
    expect(props.onOpenDog).toHaveBeenCalledWith(testDog.id);
    expect(props.onOpenUser).not.toHaveBeenCalled();
    expect(screen.queryByRole('menuitem')).toBeNull();
  });
});

describe('my registrations in the participants', () => {
  const own = (overrides: Partial<OwnRegistration> = {}): OwnRegistration => ({
    id: 'reg-me',
    status: 'Accepted',
    dog: testDog,
    human: { ...otherUser, id: testUser.id, displayName: testUser.displayName },
    cancellable: true,
    ...overrides,
  });

  it('cancels my accepted registration from my row’s menu', async () => {
    const onCancel = jest.fn();
    const { props, render } = setup({
      walk: walkWith({ participants: [pixel, mine] }),
      mine: [own()],
      onCancel,
    });
    await render();
    const row = screen.getByRole('button', { name: `Toi, avec ${testDog.name}, moyen` });
    await fireEvent.press(row);
    await fireEvent.press(screen.getByRole('menuitem', { name: t.walk.cancelRegistration }));
    expect(onCancel).toHaveBeenCalledWith('reg-me');
    await waitFor(() => expect(screen.queryByRole('menuitem')).toBeNull());
    await fireEvent.press(row);
    await fireEvent.press(screen.getByRole('menuitem', { name: `Voir ${testDog.name}` }));
    expect(props.onOpenDog).toHaveBeenCalledWith(testDog.id);
    expect(row).toHaveProp('accessibilityActions', [
      { name: 'dog', label: `Voir ${testDog.name}` },
      { name: 'cancel', label: t.walk.cancelRegistration },
    ]);
  });

  it('does not offer to cancel what I may not cancel', async () => {
    const { render } = setup({
      walk: walkWith({ participants: [mine] }),
      mine: [own({ cancellable: false })],
      onCancel: jest.fn(),
    });
    await render();
    const row = screen.getByRole('button', { name: `Toi, avec ${testDog.name}, moyen` });
    expect(row).toHaveProp('accessibilityActions', [
      { name: 'dog', label: `Voir ${testDog.name}` },
    ]);
  });

  it('adds my waiting request as a row with its status, and lets me cancel it', async () => {
    const onCancel = jest.fn();
    const { render } = setup({ mine: [own({ status: 'Pending' })], onCancel });
    await render();
    const row = screen.getByTestId('participant-reg-me');
    expect(within(row).getByText('En attente')).toBeTruthy();
    expect(row).toHaveProp('accessibilityLabel', `Toi, avec ${testDog.name}, moyen, En attente`);
    await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'cancel' } });
    expect(onCancel).toHaveBeenCalledWith('reg-me');
  });

  it('shows a refused registration with « Refusée », and no row for a cancelled one', async () => {
    const { render } = setup({
      mine: [
        own({ id: 'reg-a', status: 'Declined', cancellable: false }),
        own({ id: 'reg-b', status: 'Cancelled', cancellable: false }),
      ],
    });
    await render();
    expect(within(screen.getByTestId('participant-reg-a')).getByText('Refusée')).toBeTruthy();
    expect(screen.queryByTestId('participant-reg-b')).toBeNull();
  });

  it('names the other owner who registered my dog', async () => {
    const { render } = setup({
      mine: [own({ status: 'Pending', human: otherUser })],
      onCancel: jest.fn(),
    });
    await render();
    expect(within(screen.getByTestId('participant-reg-me')).getByText(otherUser.displayName));
  });

  it('shows a spinner on the row being cancelled', async () => {
    const { render } = setup({
      walk: walkWith({ participants: [mine] }),
      mine: [own()],
      onCancel: jest.fn(),
      cancellingId: 'reg-me',
    });
    await render();
    expect(screen.queryByRole('button', { name: `Toi, avec ${testDog.name}, moyen` })).toBeNull();
  });
});

describe('the organizer’s tools on a row', () => {
  const both = walkWith({ participants: [pixel, mine] });
  const pixelRow = `${otherUser.displayName}, avec Pixel, petit`;

  it('has no remove action for a visitor', async () => {
    await setup({ walk: both }).render();
    await fireEvent.press(screen.getByRole('button', { name: pixelRow }));
    expect(screen.queryByRole('menuitem', { name: t.walk.removeFromWalk })).toBeNull();
    expect(screen.queryByTestId('participant-swipe-reg-1')).toBeNull();
  });

  it('has none either once the walk is no longer open', async () => {
    await setup({ walk: both, organizer: true, open: false }).render();
    await fireEvent.press(screen.getByRole('button', { name: pixelRow }));
    expect(screen.queryByRole('menuitem', { name: t.walk.removeFromWalk })).toBeNull();
    expect(screen.queryByTestId('participant-swipe-reg-1')).toBeNull();
  });

  it('has it for the organizer on an open walk, but not on their own dog', async () => {
    await setup({ walk: both, organizer: true }).render();
    expect(screen.queryByTestId('participant-swipe-reg-me')).toBeNull();
    expect(screen.getByTestId('participant-swipe-reg-1')).toBeTruthy();
  });

  it('opens the owner, the dog, or removes, from the row’s menu', async () => {
    const { props, render } = setup({ organizer: true });
    await render();

    await fireEvent.press(screen.getByRole('button', { name: pixelRow }));
    expect(screen.getByRole('menuitem', { name: 'Voir Pixel' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('menuitem', { name: `Voir ${otherUser.displayName}` }));
    expect(props.onOpenUser).toHaveBeenCalledWith(otherUser.id);
    await waitFor(() => expect(screen.queryByRole('menuitem')).toBeNull());

    await fireEvent.press(screen.getByRole('button', { name: pixelRow }));
    await fireEvent.press(screen.getByRole('menuitem', { name: t.walk.removeFromWalk }));
    expect(props.onRemove).toHaveBeenCalledWith(pixel);
  });

  it('removes with the swipe action and with the screen reader action', async () => {
    const { props, render } = setup({ organizer: true });
    await render();

    await fireEvent.press(
      screen.getByTestId('participant-swipe-remove-reg-1', { includeHiddenElements: true }),
    );
    expect(props.onRemove).toHaveBeenCalledTimes(1);

    const row = screen.getByRole('button', { name: pixelRow });
    expect(row).toHaveProp('accessibilityActions', [
      { name: 'owner', label: `Voir ${otherUser.displayName}` },
      { name: 'dog', label: 'Voir Pixel' },
      { name: 'remove', label: t.walk.removeFromWalk },
    ]);
    await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'remove' } });
    expect(props.onRemove).toHaveBeenCalledTimes(2);
  });

  it('shows a spinner on the row being removed, in place of the chevron', async () => {
    const { render } = setup({ organizer: true, decliningId: 'reg-1' });
    await render();
    expect(screen.queryByRole('button', { name: pixelRow })).toBeNull();
    expect(screen.queryByTestId('participant-swipe-reg-1')).toBeNull();
  });
});

describe('requests to validate', () => {
  const pending = walkWith({ pendingRegistrations: [moka] });
  const accept = `Accepter Moka de ${otherUser.displayName}`;
  const decline = `Refuser Moka de ${otherUser.displayName}`;

  it('lists them for the organizer, with a round accept and a round decline button on each', async () => {
    const { props, render } = setup({ organizer: true, walk: pending });
    await render();
    expect(screen.getByText('1 demande à valider')).toBeTruthy();
    expect(screen.getAllByText(otherUser.displayName).length).toBeGreaterThan(0);
    expect(screen.getByText('avec Moka · Grand')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: accept }));
    expect(props.onAccept).toHaveBeenCalledWith('reg-2');
    await fireEvent.press(screen.getByRole('button', { name: decline }));
    expect(props.onDecline).toHaveBeenCalledWith('reg-2');
  });

  it('answers from the screen reader actions of the row', async () => {
    const { props, render } = setup({ organizer: true, walk: pending });
    await render();
    const row = screen.getByTestId('participant-reg-2');
    expect(row).toHaveProp('accessibilityActions', [
      { name: 'owner', label: `Voir ${otherUser.displayName}` },
      { name: 'dog', label: 'Voir Moka' },
      { name: 'accept', label: accept },
      { name: 'decline', label: decline },
    ]);
    await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'accept' } });
    expect(props.onAccept).toHaveBeenCalledWith('reg-2');
    await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'decline' } });
    expect(props.onDecline).toHaveBeenCalledWith('reg-2');
  });

  it('counts several requests', async () => {
    const { render } = setup({
      organizer: true,
      walk: walkWith({ pendingRegistrations: [moka, pixel] }),
    });
    await render();
    expect(screen.getByText('2 demandes à valider')).toBeTruthy();
  });

  it('shows a spinner in place of the icon while a request is being handled', async () => {
    const { render } = setup({ organizer: true, walk: pending, acceptingId: 'reg-2' });
    await render();
    const button = screen.getByRole('button', { name: accept });
    expect(button).toBeBusy();
    expect(button).toBeDisabled();
    expect(screen.getByRole('button', { name: decline })).not.toBeBusy();
  });

  it('shows nothing when there is no request', async () => {
    const { render } = setup({ organizer: true });
    await render();
    expect(screen.queryByTestId('pending-requests')).toBeNull();
    expect(screen.queryByText(/à valider/)).toBeNull();
    expect(screen.queryByText('Aucune demande en attente.')).toBeNull();
  });

  it('are for the organizer only', async () => {
    const { render } = setup({ walk: pending });
    await render();
    expect(screen.queryByText(/à valider/)).toBeNull();
    expect(screen.queryByRole('button', { name: accept })).toBeNull();
  });

  it('have no button once the walk is no longer open', async () => {
    const { render } = setup({ organizer: true, walk: pending, open: false });
    await render();
    expect(screen.getByText('1 demande à valider')).toBeTruthy();
    expect(screen.queryByRole('button', { name: accept })).toBeNull();
    expect(screen.queryByRole('button', { name: decline })).toBeNull();
  });
});
