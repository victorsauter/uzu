import { act, fireEvent, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { View } from 'react-native';

import { ApiError } from '@/api/errors';
import { FieldAnchor, FormScrollProvider } from '@/components/FormScroll';
import { serverFieldErrors } from '@/lib/forms';
import { haptics } from '@/lib/haptics';
import { t } from '@/strings';
import { renderWithTheme } from '@/test/render';

import { useFormSubmit, type FormSubmit } from '../useFormSubmit';

interface Values {
  name: string;
}
type Field = 'name' | 'note';

const network = () => new ApiError({ kind: 'network' });
const refusedOn = (...fields: string[]) =>
  new ApiError({
    kind: 'http',
    status: 400,
    problem: {
      code: 'validation.failed',
      errors: Object.fromEntries(fields.map((field) => [field, ['bad']])),
    } as never,
  });

/** What the hook gave at the last render. */
let form: FormSubmit<Values, Field>;

/** A form that draws the field `name`; `note` is a field it does not draw at the moment. */
function Form({
  submit,
}: {
  submit: Parameters<typeof useFormSubmit<Values, Field>>[0]['submit'];
}) {
  const current = useFormSubmit<Values, Field>({
    validate: ({ name }) => (name ? {} : { name: t.common.required }),
    fieldErrors: (error) => serverFieldErrors(error, ['name', 'note'] as const),
    submit,
  });
  useEffect(() => {
    form = current;
  });
  return (
    <FormScrollProvider scrollRef={{ current: null }}>
      {current.bridge}
      <FieldAnchor name="name">
        <View testID="save" onTouchEnd={() => void current.handleSubmit({ name: 'Nala' })} />
      </FieldAnchor>
    </FormScrollProvider>
  );
}

let errorHaptic: jest.SpyInstance;
beforeEach(() => {
  errorHaptic = jest.spyOn(haptics, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const save = async () => {
  await fireEvent(screen.getByTestId('save'), 'touchEnd');
  await act(async () => {});
};

describe('useFormSubmit', () => {
  it('sends nothing while the form has an error, shown on its field', async () => {
    const submit = jest.fn(async () => {});
    await renderWithTheme(<Form submit={submit} />);
    await act(() => form.handleSubmit({ name: '' }));

    expect(submit).not.toHaveBeenCalled();
    expect(form.errors.name).toBe(t.common.required);
    expect(form.formError).toBeNull();
    expect(errorHaptic).toHaveBeenCalledTimes(1);
  });

  it('shows a refusal of a field on the field only', async () => {
    await renderWithTheme(<Form submit={() => Promise.reject(refusedOn('name'))} />);
    await save();

    expect(form.errors.name).toBe(t.common.fieldInvalid);
    expect(form.formError).toBeNull();
    expect(form.submitting).toBe(false);
    expect(errorHaptic).toHaveBeenCalledTimes(1);
  });

  it('shows a refusal without a field in the action bar', async () => {
    await renderWithTheme(<Form submit={() => Promise.reject(network())} />);
    await save();

    expect(form.errors).toEqual({});
    expect(form.formError).toBe(t.errors.network);
    expect(errorHaptic).toHaveBeenCalledTimes(1);
  });

  it('shows a refusal in the action bar when the form does not draw its field', async () => {
    await renderWithTheme(<Form submit={() => Promise.reject(refusedOn('note'))} />);
    await save();

    expect(form.formError).toBe(t.errors['validation.failed']);
    expect(errorHaptic).toHaveBeenCalledTimes(1);
  });

  it('shows the message the form gives itself, and forgets it once a value changes', async () => {
    await renderWithTheme(<Form submit={async (_values, refuse) => refuse('La photo manque.')} />);
    await save();
    expect(form.formError).toBe('La photo manque.');
    expect(errorHaptic).toHaveBeenCalledTimes(1);

    await act(async () => form.clearError('name'));
    expect(form.formError).toBeNull();
  });
});
