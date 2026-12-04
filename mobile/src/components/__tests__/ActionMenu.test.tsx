import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { renderWithTheme } from '@/test/render';
import { lightTheme } from '@/theme';

import { ActionMenu } from '..';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

const actions = [
  { id: 'promote', label: 'Nommer organisateur' },
  { id: 'remove', label: 'Retirer de la balade', destructive: true },
];

describe('ActionMenu', () => {
  it('is a compact round icon button, named by its label, that keeps its test id', async () => {
    await renderWithTheme(
      <ActionMenu testID="menu" label="Actions pour Scout" actions={actions} onAction={() => {}} />,
    );
    const button = screen.getByRole('button', { name: 'Actions pour Scout' });
    expect(button.props.testID).toBe('menu');
    expect(StyleSheet.flatten(button.props.style)).toMatchObject({ width: 44, height: 44 });
    const face = screen.getByTestId('menu-face');
    expect(StyleSheet.flatten(face.props.style)).toMatchObject({
      width: lightTheme.controlHeights.sm,
      height: lightTheme.controlHeights.sm,
    });
  });

  it('draws the circle on material over a map or a photo', async () => {
    await renderWithTheme(
      <ActionMenu
        testID="menu"
        variant="material"
        label="Plus d’actions"
        actions={actions}
        onAction={() => {}}
      />,
    );
    const button = screen.getByRole('button', { name: 'Plus d’actions' });
    // Material is drawn at 44 on iOS (the box is the touch target).
    expect(StyleSheet.flatten(button.props.style)).toMatchObject({ width: 44, height: 44 });
    expect(StyleSheet.flatten(screen.getByTestId('menu-face').props.style)).toMatchObject({
      width: lightTheme.controlHeights.md,
    });
  });

  it('opens its menu, says it is expanded, and runs the chosen action', async () => {
    const onAction = jest.fn();
    await renderWithTheme(
      <SafeAreaProvider initialMetrics={metrics}>
        <ActionMenu label="Actions pour Scout" actions={actions} onAction={onAction} />
      </SafeAreaProvider>,
    );
    const button = screen.getByRole('button', { name: 'Actions pour Scout' });
    expect(button.props.accessibilityState).toMatchObject({ expanded: false });

    await fireEvent.press(button);
    expect(
      screen.getByRole('button', { name: 'Actions pour Scout' }).props.accessibilityState,
    ).toMatchObject({ expanded: true });
    await fireEvent.press(screen.getByText('Retirer de la balade'));
    expect(onAction).toHaveBeenCalledWith('remove');
  });
});
