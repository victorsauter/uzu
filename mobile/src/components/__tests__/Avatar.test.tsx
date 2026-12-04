import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithTheme } from '@/test/render';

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
