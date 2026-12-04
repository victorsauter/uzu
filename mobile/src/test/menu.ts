import { fireEvent, screen, waitFor } from 'expo-router/testing-library';

/**
 * Opens the « … » menu (`ActionMenu`) whose button is named `menuLabel` and returns the labels of
 * its entries, or `null` when the screen has no such menu (nothing to open: an action that a
 * person may not do is not offered).
 */
export async function openMenu(menuLabel: string | RegExp): Promise<string[] | null> {
  const button = screen.queryByRole('button', { name: menuLabel });
  if (!button) return null;
  await fireEvent.press(button);
  return screen.queryAllByRole('menuitem').map((item) => item.props.accessibilityLabel as string);
}

/** Opens the « … » menu named `menuLabel` and chooses the entry `action` in it. */
export async function chooseFromMenu(menuLabel: string | RegExp, action: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name: menuLabel }));
  await fireEvent.press(await screen.findByRole('menuitem', { name: action }));
  // The menu leaves with a short animation: the next one is opened once it is gone.
  await waitFor(() => expect(screen.queryByRole('menuitem')).toBeNull());
}
