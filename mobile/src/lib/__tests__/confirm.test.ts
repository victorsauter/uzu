import { Alert } from 'react-native';

import { t } from '@/strings';

import { confirmDestructive } from '../confirm';

describe('confirmDestructive', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

  beforeEach(() => alert.mockClear());
  afterAll(() => alert.mockRestore());

  it('shows « Annuler » first, then the destructive button', () => {
    confirmDestructive({
      title: 'Supprimer ?',
      message: 'C’est définitif.',
      confirmLabel: 'Supprimer',
      onConfirm: jest.fn(),
    });

    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith('Supprimer ?', 'C’est définitif.', [
      { text: t.common.cancel, style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: expect.any(Function) },
    ]);
  });

  it('takes another label for the way out, and no message', () => {
    confirmDestructive({
      title: 'Quitter ?',
      confirmLabel: 'Quitter',
      cancelLabel: 'Rester',
      onConfirm: jest.fn(),
    });

    const [, message, buttons] = alert.mock.calls[0]!;
    expect(message).toBeUndefined();
    expect(buttons?.map((button) => button.text)).toEqual(['Rester', 'Quitter']);
  });

  it('acts only when the destructive button is pressed', () => {
    const onConfirm = jest.fn();
    confirmDestructive({ title: 'Supprimer ?', confirmLabel: 'Supprimer', onConfirm });
    expect(onConfirm).not.toHaveBeenCalled();

    const [cancel, confirm] = alert.mock.calls[0]![2]!;
    expect(cancel?.onPress).toBeUndefined();
    confirm?.onPress?.();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
