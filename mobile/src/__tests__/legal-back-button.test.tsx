import { screen } from '@testing-library/react-native';

import { renderWithTheme } from '@/test/render';
import { t } from '@/strings';
import { backItemOptions } from '@/lib/stackHeader';

describe('back control of the first screen of a navigator (legal stack)', () => {
  it('is a native item with a chevron and the word « Retour » on iOS', () => {
    const onBack = jest.fn();
    const options = backItemOptions({ onBack, os: 'ios' });
    expect(options).not.toHaveProperty('headerLeft');
    const [item] = options.unstable_headerLeftItems!({ tintColor: undefined, canGoBack: false });
    expect(item).toMatchObject({
      type: 'button',
      label: t.common.back,
      icon: { type: 'sfSymbol', name: 'chevron.left' },
    });
    (item as { onPress: () => void }).onPress();
    expect(onBack).toHaveBeenCalled();
  });

  it('is the back arrow on Android, so the word does not crowd the title', async () => {
    const onBack = jest.fn();
    const options = backItemOptions({ onBack, os: 'android' });
    await renderWithTheme(<>{options.headerLeft!({ canGoBack: false })}</>);
    expect(screen.getByRole('button', { name: t.common.back })).toBeTruthy();
    expect(screen.queryByText(t.common.back)).toBeNull();
  });
});
