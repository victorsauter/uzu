import { fireEvent, render, screen } from '@testing-library/react-native';
import { Stack } from 'expo-router';
import { renderRouter, screen as routerScreen } from 'expo-router/testing-library';
import type { ReactElement } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { t } from '@/strings';
import { darkTheme, lightTheme, ThemeProvider } from '@/theme';

import {
  DetailScreen,
  formHeaderLayout,
  formHeaderOptions,
  formTopPadding,
  FormScreen,
  ListScreen,
  SectionHeader,
  SettingsScreen,
  stateSlot,
} from '..';

const { spacing, colors } = lightTheme;

function renderTemplate(ui: ReactElement) {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 47, left: 0, right: 0, bottom: 34 },
      }}
    >
      <ThemeProvider scheme="light">{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
}

afterEach(() => {
  Platform.OS = 'ios';
});

describe('stateSlot', () => {
  it('shows the content when ready', () => {
    expect(stateSlot({})).toBeNull();
    expect(stateSlot({ status: 'ready', empty: <Text>vide</Text> })).toBeNull();
  });

  it('shows the slot of the state, given as an element', () => {
    const empty = <Text>vide</Text>;
    const error = <Text>erreur</Text>;
    expect(stateSlot({ status: 'empty', empty })).toBe(empty);
    expect(stateSlot({ status: 'error', error })).toBe(error);
  });

  it('draws the shared loading state by default', async () => {
    await renderTemplate(<>{stateSlot({ status: 'loading' })}</>);
    expect(screen.getByRole('progressbar')).toBeTruthy();
  });

  it('draws an EmptyState, with the curious mascot, from its props', async () => {
    await renderTemplate(
      <>{stateSlot({ status: 'empty', empty: { title: 'Pas encore de souvenir par ici' } })}</>,
    );
    expect(screen.getByText('Pas encore de souvenir par ici')).toBeTruthy();
    expect(screen.getByTestId('mascot-curious', { includeHiddenElements: true })).toBeTruthy();
  });

  it('draws an ErrorState, with its retry, from its props', async () => {
    const onRetry = jest.fn();
    await renderTemplate(<>{stateSlot({ status: 'error', error: { onRetry } })}</>);
    expect(screen.getByText(t.states.errorTitle)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t.common.retry }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('draws an EmptyState and an ErrorState even without slot props', () => {
    expect(stateSlot({ status: 'empty' })).not.toBeNull();
    expect(stateSlot({ status: 'error' })).not.toBeNull();
  });
});

describe('form header (charter 5.2)', () => {
  it('is « Annuler » and a centred title on iOS, close and a left-aligned title on Android', () => {
    expect(formHeaderLayout('ios')).toEqual({ titleAlign: 'center', cancel: 'text' });
    expect(formHeaderLayout('android')).toEqual({ titleAlign: 'left', cancel: 'icon' });
  });

  it('declares « Annuler » as a native header item on iOS, in place of the back button', () => {
    const onCancel = jest.fn();
    const options = formHeaderOptions({
      title: 'Nouvelle balade',
      onCancel,
      theme: lightTheme,
      os: 'ios',
    });
    expect(options).toMatchObject({
      title: 'Nouvelle balade',
      headerTitleAlign: 'center',
      headerBackVisible: false,
    });
    expect(options).not.toHaveProperty('headerLeft');
    const [item] = options.unstable_headerLeftItems!({ tintColor: undefined, canGoBack: false });
    expect(item).toMatchObject({ type: 'button', label: t.common.cancel });
    // Plain fawn text, no glass pill around it (mock-ups « Formulaire », decision of issue #81).
    expect(item).toMatchObject({
      variant: 'plain',
      hidesSharedBackground: true,
      tintColor: colors.primary,
      labelStyle: { color: colors.primary },
    });
    (item as { onPress: () => void }).onPress();
    expect(onCancel).toHaveBeenCalled();
  });

  it('draws « Annuler » in the fawn of the dark theme in dark', () => {
    const options = formHeaderOptions({
      title: 'Nouvelle balade',
      onCancel: jest.fn(),
      theme: darkTheme,
      os: 'ios',
    });
    const [item] = options.unstable_headerLeftItems!({ tintColor: undefined, canGoBack: false });
    expect(item).toMatchObject({
      variant: 'plain',
      tintColor: darkTheme.colors.primary,
      labelStyle: { color: darkTheme.colors.primary },
    });
    expect(darkTheme.colors.primary).not.toBe(lightTheme.colors.primary);
  });

  it('draws a close icon on Android, labelled, with a left-aligned title', async () => {
    const onCancel = jest.fn();
    const options = formHeaderOptions({
      title: 'Nouvelle balade',
      onCancel,
      theme: lightTheme,
      os: 'android',
    });
    expect(options).toMatchObject({ headerTitleAlign: 'left', headerBackVisible: false });
    expect(options).not.toHaveProperty('unstable_headerLeftItems');
    // A small top app bar on the page colour, no band, the title at 20 / 500.
    expect(options.headerStyle).toEqual({ backgroundColor: colors.background });
    expect(options.headerTitleStyle).toMatchObject({ fontSize: 20, fontWeight: '500' });
    await renderTemplate(<>{options.headerLeft!({ canGoBack: false })}</>);
    expect(screen.queryByText(t.common.cancel)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t.common.close }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('has no left control without onCancel (the back button stays)', () => {
    expect(formHeaderOptions({ title: 'Titre', theme: lightTheme, os: 'ios' })).not.toHaveProperty(
      'unstable_headerLeftItems',
    );
    expect(
      formHeaderOptions({ title: 'Titre', theme: lightTheme, os: 'android' }),
    ).not.toHaveProperty('headerLeft');
  });

  // The native header itself is drawn by the platform, not in tests: its options are checked above.
  it('sets its header options inside a navigator', async () => {
    await renderRouter({
      _layout: () => <Stack />,
      index: () => (
        <FormScreen title="Nouvelle balade" onCancel={() => {}}>
          <Text>champs</Text>
        </FormScreen>
      ),
    });
    expect(await routerScreen.findByText('champs')).toBeTruthy();
  });
});

describe('FormScreen', () => {
  it('docks the primary button, with the reason above it while it is disabled', async () => {
    await renderTemplate(
      <FormScreen
        testID="form"
        actionBar={{
          primary: { label: 'Créer la balade', onPress: () => {}, disabled: true },
          reason: 'Indique un lieu de rendez-vous',
        }}
      >
        <SectionHeader title="Rendez-vous" first />
        <Text>champs</Text>
      </FormScreen>,
    );
    expect(screen.getByRole('button', { name: 'Créer la balade' })).toBeDisabled();
    expect(screen.getByTestId('action-bar-note')).toHaveTextContent(
      'Indique un lieu de rendez-vous',
    );
    // The bar is the screen's footer: docked, out of the scroll.
    expect(screen.getByTestId('screen-footer')).toContainElement(
      screen.getByRole('button', { name: 'Créer la balade' }),
    );
    expect(screen.getByTestId('form')).not.toContainElement(
      screen.getByRole('button', { name: 'Créer la balade' }),
    );
  });

  it('shows the preview above the sections, with the screen inset', async () => {
    await renderTemplate(
      <FormScreen testID="form" preview={<Text>aperçu</Text>}>
        <Text>champs</Text>
      </FormScreen>,
    );
    expect(screen.getByText('aperçu')).toBeTruthy();
    const content = StyleSheet.flatten(screen.getByTestId('form').props.contentContainerStyle);
    expect(content.padding).toBe(spacing.lg);
    // Sections space themselves with their SectionHeader (24 above, 12 below).
    expect(content.gap).toBe(0);
  });

  it('starts the preview 8 under the iOS header (the mock-up), not 16', async () => {
    await renderTemplate(
      <FormScreen testID="form" preview={<Text>aperçu</Text>}>
        <Text>champs</Text>
      </FormScreen>,
    );
    const content = StyleSheet.flatten(screen.getByTestId('form').props.contentContainerStyle);
    expect(content.paddingTop).toBe(spacing.sm);
    expect(content.padding).toBe(spacing.lg);
    expect(formTopPadding({ preview: true, spacing, os: 'ios' })).toEqual({ paddingTop: 8 });
  });

  it('keeps the screen inset above the first section, and on Android', async () => {
    // No preview: the first section title keeps the 16.
    expect(formTopPadding({ preview: false, spacing, os: 'ios' })).toEqual({});
    // Android has a flat bar and the inset of 16 above the preview.
    expect(formTopPadding({ preview: true, spacing, os: 'android' })).toEqual({});
    await renderTemplate(
      <FormScreen testID="form">
        <Text>champs</Text>
      </FormScreen>,
    );
    const content = StyleSheet.flatten(screen.getByTestId('form').props.contentContainerStyle);
    expect(content.paddingTop).toBeUndefined();
    expect(content.padding).toBe(spacing.lg);
  });

  it('shows the error slot in place of the form and its bar', async () => {
    await renderTemplate(
      <FormScreen
        status="error"
        error={<Text>impossible</Text>}
        actionBar={{ primary: { label: 'Enregistrer', onPress: () => {} } }}
      >
        <Text>champs</Text>
      </FormScreen>,
    );
    expect(screen.getByText('impossible')).toBeTruthy();
    expect(screen.queryByText('champs')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull();
  });
});

describe('DetailScreen', () => {
  it('draws the media edge to edge, then the inset header and sections, and docks the action', async () => {
    await renderTemplate(
      <DetailScreen
        testID="detail"
        media={<Text>carte</Text>}
        header={<Text>Tour du lac</Text>}
        actionBar={{ primary: { label: 'Inscrire Filou', onPress: () => {} } }}
      >
        <SectionHeader title="Participants" />
      </DetailScreen>,
    );
    const content = StyleSheet.flatten(screen.getByTestId('detail').props.contentContainerStyle);
    expect(content.padding).toBe(0);
    expect(StyleSheet.flatten(screen.getByTestId('detail-body').props.style)).toMatchObject({
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
    });
    expect(screen.getByTestId('detail-body')).toContainElement(screen.getByText('Tour du lac'));
    expect(screen.getByTestId('detail-body')).not.toContainElement(screen.getByText('carte'));
    expect(screen.getByTestId('screen-footer')).toContainElement(
      screen.getByRole('button', { name: 'Inscrire Filou' }),
    );
  });

  it('pulls to refresh when asked', async () => {
    const onRefresh = jest.fn();
    await renderTemplate(
      <DetailScreen testID="detail" refreshing={false} onRefresh={onRefresh}>
        <Text>contenu</Text>
      </DetailScreen>,
    );
    const refreshControl = screen.getByTestId('detail').props.refreshControl;
    expect(refreshControl.props.tintColor).toBe(colors.primary);
    refreshControl.props.onRefresh();
    expect(onRefresh).toHaveBeenCalled();
  });

  it('shows the loading state in place of the content and the bar', async () => {
    await renderTemplate(
      <DetailScreen
        status="loading"
        actionBar={{ primary: { label: 'Inscrire', onPress: () => {} } }}
      >
        <Text>contenu</Text>
      </DetailScreen>,
    );
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.queryByText('contenu')).toBeNull();
    expect(screen.queryByTestId('screen-footer')).toBeNull();
  });
});

describe('ListScreen', () => {
  it('shows the large title, the filters, the cards 12 apart and the end of the list', async () => {
    await renderTemplate(
      <ListScreen testID="list" title="Discussions" filters={<Text>filtres</Text>} endOfList>
        <Text>carte 1</Text>
        <Text>carte 2</Text>
      </ListScreen>,
    );
    const title = screen.getByRole('header', { name: 'Discussions' });
    expect(StyleSheet.flatten(title.props.style).fontSize).toBe(
      lightTheme.typography.display.fontSize,
    );
    expect(screen.getByText('filtres')).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByTestId('list').props.contentContainerStyle).gap).toBe(
      spacing.md,
    );
    expect(screen.getByText(t.states.upToDate)).toBeTruthy();
    // The asleep mascot (44) on a sand disc of 56 (charter 5.3).
    expect(screen.getByTestId('mascot-asleep', { includeHiddenElements: true })).toBeTruthy();
    expect(
      StyleSheet.flatten(
        screen.getByTestId('list-end-disc', { includeHiddenElements: true }).props.style,
      ),
    ).toMatchObject({ width: 56, height: 56, backgroundColor: colors.infoSoft });
    // 24 under the last card: the gap (12) and the end's own padding (12).
    expect(
      StyleSheet.flatten(screen.getByTestId('list-end').props.style).paddingTop + spacing.md,
    ).toBe(spacing.xl);
  });

  it('keeps the title and the filters above the empty state, without the end marker', async () => {
    await renderTemplate(
      <ListScreen
        title="Discussions"
        filters={<Text>filtres</Text>}
        status="empty"
        empty={<Text>rien</Text>}
        endOfList
      >
        <Text>carte</Text>
      </ListScreen>,
    );
    expect(screen.getByText('Discussions')).toBeTruthy();
    expect(screen.getByText('filtres')).toBeTruthy();
    expect(screen.getByText('rien')).toBeTruthy();
    expect(screen.queryByText('carte')).toBeNull();
    expect(screen.queryByText(t.states.upToDate)).toBeNull();
  });

  it('takes a greeting row in place of the title', async () => {
    await renderTemplate(
      <ListScreen title="Fil" greeting={<Text>Bonjour Marie</Text>}>
        <Text>carte</Text>
      </ListScreen>,
    );
    expect(screen.getByText('Bonjour Marie')).toBeTruthy();
    expect(screen.queryByText('Fil')).toBeNull();
  });
});

describe('SettingsScreen', () => {
  it('ends with the destructive action as plain red text in its own group', async () => {
    const onDelete = jest.fn();
    await renderTemplate(
      <SettingsScreen destructive={{ label: 'Supprimer mon compte', onPress: onDelete }}>
        <SectionHeader title="Compte" first />
      </SettingsScreen>,
    );
    const row = screen.getByRole('button', { name: 'Supprimer mon compte' });
    expect(StyleSheet.flatten(screen.getByText('Supprimer mon compte').props.style).color).toBe(
      colors.danger,
    );
    // Plain text: nothing filled red.
    expect(StyleSheet.flatten(row.props.style).backgroundColor).not.toBe(colors.danger);
    expect(
      StyleSheet.flatten(screen.getByTestId('settings-destructive').props.style).marginTop,
    ).toBe(spacing.xl);
    await fireEvent.press(row);
    expect(onDelete).toHaveBeenCalled();
  });
});
