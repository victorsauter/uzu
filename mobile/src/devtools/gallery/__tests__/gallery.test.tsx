import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';

import { sessionStore } from '@/auth/sessionStore';
import { config } from '@/lib/config';
import { format, t } from '@/strings';
import { mockApi, ok } from '@/test/mockApi';
import { lightTheme } from '@/theme';

import { loadGalleryLink, renderGalleryScreen } from '../..';
import { gallerySections } from '../sections';

jest.mock('@/lib/config', () => ({
  config: {
    apiUrl: 'http://api.test',
    devLogin: true,
    googleWebClientId: undefined,
    googleIosClientId: undefined,
    defaultCenter: { latitude: 47.5339, longitude: 7.1844 },
  },
}));

const mutableConfig = config as { devLogin: boolean };
const APP_DIR = './src/app';

beforeEach(() => {
  mutableConfig.devLogin = true;
  // The sign-in screen asks the API for the demo data state.
  mockApi({ 'GET /api/v1/dev/demo-data': () => ok({}) });
});

afterEach(async () => {
  await act(() => sessionStore.clear());
});

describe('the development gallery', () => {
  it('lists its sections in an index', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/gallery' });

    expect(await screen.findByText('Design gallery')).toBeTruthy();
    const index = within(screen.getByTestId('gallery-index'));
    expect(index.getAllByRole('button')).toHaveLength(gallerySections.length);
    for (const { id, title } of gallerySections) {
      expect(index.getByRole('button', { name: title })).toBeTruthy();
      // Nothing of a section is drawn until its row is opened.
      expect(screen.queryByTestId(`gallery-section-${id}`)).toBeNull();
    }
    expect(gallerySections.map(({ id }) => id)).toEqual([
      'colours',
      'typography',
      'scales',
      'buttons',
      'badges',
      'fields',
      'chips',
      'cards-lists',
      'facts',
      'mascot',
      'paw',
      'avatars',
      'actions',
    ]);
  });

  it('opens a section alone from the index and comes back to the index', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/gallery' });
    await screen.findByText('Design gallery');

    await fireEvent.press(screen.getByTestId('gallery-index-buttons'));
    expect(screen.getByTestId('gallery-section-buttons')).toBeTruthy();
    expect(screen.queryByTestId('gallery-section-colours')).toBeNull();
    expect(screen.queryByTestId('gallery-index')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'All sections' }));
    expect(screen.getByTestId('gallery-index')).toBeTruthy();
    expect(screen.queryByTestId('gallery-section-buttons')).toBeNull();
  });

  it.each(gallerySections.map(({ id }) => id))(
    'draws the %s section at /gallery?section=%s',
    async (id) => {
      await renderRouter(APP_DIR, { initialUrl: `/gallery?section=${id}` });

      expect(await screen.findByTestId(`gallery-section-${id}`)).toBeTruthy();
      expect(screen.queryByTestId('gallery-index')).toBeNull();
    },
  );

  it('draws the paw moment: a double tap on the photo stamps it and changes the count', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/gallery?section=paw' });
    await screen.findByText('Design gallery');
    const photo = screen.getByRole('button', { name: 'Photo of the gallery' });

    await fireEvent.press(photo);
    await fireEvent.press(photo);

    expect(
      screen.getByRole('button', { name: format(t.souvenir.pawedA11y, { count: 9 }) }),
    ).toBeTruthy();
    expect(screen.getAllByTestId('paw-stamp', { includeHiddenElements: true })).toHaveLength(1);
  });

  it('shows the index for an unknown section', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/gallery?section=nope' });

    expect(await screen.findByTestId('gallery-index')).toBeTruthy();
  });

  it('shows every colour role of the theme with its value', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/gallery?section=colours' });
    await screen.findByText('Design gallery');
    for (const [name, value] of Object.entries(lightTheme.colors)) {
      expect(screen.getByTestId(`gallery-swatch-${name}`)).toBeTruthy();
      expect(screen.getAllByText(value).length).toBeGreaterThan(0);
    }
  });

  it('shows every type role with its metrics, and the display face on a heading', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/gallery?section=typography' });
    await screen.findByText('Design gallery');
    expect(screen.getByText('display · 34 / 40 · 800')).toBeTruthy();
    expect(screen.getByText('title · 28 / 34 · 700')).toBeTruthy();
    expect(screen.getByText('Bonjour Régis')).toBeTruthy();
    expect(screen.getByText('Une balade pour toi')).toBeTruthy();
  });

  it('draws every scale with its token names', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/gallery?section=scales' });
    await screen.findByText('Design gallery');
    for (const id of [
      'spacing',
      'radii',
      'controlHeights',
      'rowHeights',
      'avatarSizes',
      'iconSizes',
    ]) {
      expect(screen.getByTestId(`gallery-scale-${id}`)).toBeTruthy();
    }
    expect(screen.getByText('pill')).toBeTruthy();
    expect(screen.getAllByText('xl').length).toBeGreaterThan(0);
  });

  it('shows every button variant at every size, with its states, the text link and the icon buttons', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/gallery?section=buttons' });
    await screen.findByText('Design gallery');
    for (const size of ['sm', 'md', 'lg']) {
      const group = within(screen.getByTestId(`gallery-buttons-size-${size}`));
      for (const variant of ['primary', 'tonal', 'plain', 'dangerSoft', 'danger']) {
        expect(group.getByRole('button', { name: variant })).toBeTruthy();
      }
    }
    const icons = within(screen.getByTestId('gallery-buttons-icon'));
    expect(icons.getAllByRole('button')).toHaveLength(5);
    const disabled = within(screen.getByTestId('gallery-buttons-disabled'));
    for (const button of disabled.getAllByRole('button')) expect(button).toBeDisabled();
    const loading = within(screen.getByTestId('gallery-buttons-loading'));
    for (const button of loading.getAllByRole('button')) expect(button).toBeBusy();
    expect(screen.getByRole('link', { name: "Conditions d'utilisation" })).toBeTruthy();
    for (const variant of ['tonal', 'compact', 'material']) {
      expect(screen.getByRole('button', { name: `${variant} icon button` })).toBeTruthy();
    }
  });

  it('draws every field with its states', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/gallery?section=fields' });
    await screen.findByText('Design gallery');
    expect(screen.getByTestId('gallery-section-fields')).toBeTruthy();
    expect(screen.getAllByText(t.common.optional).length).toBeGreaterThan(1);
    expect(screen.getByRole('switch', { name: 'Répéter chaque semaine' })).toBeTruthy();
    expect(screen.getByText('Indique un lieu de rendez-vous.')).toBeTruthy();
    expect(
      screen.getAllByRole('button', { name: /Diminuer nombre maximum de chiens/ }),
    ).toHaveLength(2);
  });

  it('shows the action bar in its states, the toast trigger, the dog selector and the slots', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/gallery?section=actions' });
    await screen.findByText('Design gallery');
    const enabled = within(screen.getByTestId('gallery-actionbar-enabled'));
    expect(enabled.getByRole('button', { name: 'Inscrire Filou' })).toBeEnabled();
    const disabled = within(screen.getByTestId('gallery-actionbar-disabled'));
    expect(disabled.getByRole('button', { name: 'Inscrire' })).toBeDisabled();
    expect(disabled.getByText('Choisis au moins un chien')).toBeTruthy();
    const secondary = within(screen.getByTestId('gallery-actionbar-secondary'));
    expect(secondary.getByRole('button', { name: 'Brouillon' })).toBeTruthy();
    expect(
      within(screen.getByTestId('gallery-dog-selector')).getByRole('checkbox', {
        name: 'Filou, Moyen, choisi',
      }),
    ).toBeChecked();
    expect(screen.getByTestId('gallery-slots-12').props.accessibilityLabel).toBe('5 chiens sur 12');

    await fireEvent.press(screen.getByRole('button', { name: 'Show a toast' }));
    expect(await screen.findByText('Souvenir publié')).toBeTruthy();
  });

  it.each(['Detail', 'Form', 'List', 'Settings'])(
    'opens the %s template demo and comes back',
    async (name) => {
      await renderRouter(APP_DIR, { initialUrl: '/gallery?section=actions' });
      await screen.findByText('Design gallery');
      await fireEvent.press(screen.getByRole('button', { name: `${name} template` }));
      expect(screen.getByTestId(`gallery-demo-${name.toLowerCase()}`)).toBeTruthy();
      expect(screen.queryByText('Design gallery')).toBeNull();
      await fireEvent.press(screen.getByRole('button', { name: 'Back to the gallery' }));
      expect(screen.getByText('Design gallery')).toBeTruthy();
    },
  );

  it('docks the form demo’s primary button with its reason until the form is filled', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/gallery?section=actions' });
    await screen.findByText('Design gallery');
    await fireEvent.press(screen.getByRole('button', { name: 'Form template' }));
    expect(screen.getByRole('button', { name: 'Créer la balade' })).toBeDisabled();
    expect(screen.getByText('Donne un titre à la balade')).toBeTruthy();
  });

  it('draws every avatar and icon size, the fallbacks, the stack and the skeletons', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/gallery?section=avatars' });
    await screen.findByText('Design gallery');
    for (const scheme of ['light', 'dark']) {
      for (const id of ['avatar-person', 'avatar-dog', 'avatar-nameless', 'avatar-stack']) {
        expect(screen.getByTestId(`gallery-${id}-${scheme}`)).toBeTruthy();
      }
    }
    // Five sizes of a person, in both palettes.
    expect(
      within(screen.getByTestId('gallery-avatar-person-dark')).getAllByLabelText(
        'Photo de Marie Schmitt',
      ),
    ).toHaveLength(5);
    expect(screen.getByTestId('gallery-icons')).toBeTruthy();
    expect(screen.getByTestId('gallery-skeleton-parts')).toBeTruthy();
    for (const shape of ['card', 'conversation', 'feed', 'dog', 'listItem', 'detail']) {
      expect(screen.getByTestId(`gallery-skeleton-${shape}`)).toBeTruthy();
    }
  });

  it('shows the five mascot expressions at each size, the three coat blocks and the three states', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/gallery?section=mascot' });
    await screen.findByText('Design gallery');
    for (const size of ['sm', 'md', 'lg']) {
      const group = within(screen.getByTestId(`gallery-mascot-size-${size}`));
      for (const expression of ['neutral', 'happy', 'wink', 'curious', 'asleep']) {
        expect(
          group.getByTestId(`mascot-${expression}`, { includeHiddenElements: true }),
        ).toBeTruthy();
      }
    }
    for (const coat of ['fawn', 'warmBlack', 'sand']) {
      const group = within(screen.getByTestId(`gallery-coat-${coat}`));
      // Title only, with a button, with a strip, a target, and holding cards (the profile's block).
      expect(group.getAllByTestId(`coat-block-${coat}`)).toHaveLength(5);
      expect(group.getAllByTestId('coat-block-strip')).toHaveLength(1);
    }
    for (const state of [
      'empty',
      'empty-text',
      'empty-compact',
      'error-offline',
      'error-missing',
      'loading',
    ]) {
      expect(screen.getByTestId(`gallery-state-${state}`)).toBeTruthy();
    }
    expect(
      within(screen.getByTestId('gallery-state-loading')).getByRole('progressbar'),
    ).toBeTruthy();
  });

  it('opens from the sign-in screen', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/sign-in' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Open the design gallery' }));

    expect(await screen.findByText('Design gallery')).toBeTruthy();
    expect(screen).toHavePathname('/gallery');
  });

  it('is not reachable without the test sign-in: the address answers like an unknown one', async () => {
    mutableConfig.devLogin = false;
    await renderRouter(APP_DIR, { initialUrl: '/gallery' });

    expect(await screen.findByText(t.states.notFoundTitle)).toBeTruthy();
    expect(screen.queryByText('Design gallery')).toBeNull();
    expect(screen.queryByTestId('gallery')).toBeNull();
  });

  it('has no entry on the sign-in screen without the test sign-in', async () => {
    mutableConfig.devLogin = false;
    await renderRouter(APP_DIR, { initialUrl: '/sign-in' });

    expect(await screen.findByText(t.auth.noMethodTitle)).toBeTruthy();
    expect(screen.queryByText('Open the design gallery')).toBeNull();
  });

  it('loads nothing without the test sign-in', () => {
    mutableConfig.devLogin = false;
    expect(renderGalleryScreen()).toBeNull();
    expect(loadGalleryLink()).toBeNull();
    mutableConfig.devLogin = true;
    expect(renderGalleryScreen()).not.toBeNull();
    expect(loadGalleryLink()).not.toBeNull();
  });
});
