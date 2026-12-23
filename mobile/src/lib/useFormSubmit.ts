import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/errors';
import { useScrollToErrorsBridge } from '@/components/FormScroll';

import type { FieldErrors } from './forms';
import { haptics } from './haptics';

export interface FormSubmitOptions<V, K extends string> {
  /** The errors found before anything is sent; nothing is sent while there is one. */
  validate: (values: V) => FieldErrors<K>;
  /** The errors of a refused save, by form field (`serverFieldErrors`, or the form's own mapping). */
  fieldErrors: (error: unknown) => FieldErrors<K>;
  /**
   * Saves. Throw to have the refusal shown; call `refuse` instead for a message of the form's own
   * (« Ton profil est enregistré, mais la photo… »).
   */
  submit: (values: V, refuse: (message: string) => void) => Promise<void>;
}

export interface FormSubmit<V, K extends string> {
  errors: FieldErrors<K>;
  /** A refusal that no field shows: pass it to the `error` of the docked `ActionBar`. */
  formError: string | null;
  submitting: boolean;
  /** First child of the `FormScreen`: it gives the hook the scroll of the screen. */
  bridge: ReactNode;
  /**
   * To call when a value changes: its error and the last refusal no longer apply. Without a key,
   * only the refusal is forgotten (a photo, which has no field in the errors).
   */
  clearError: (key?: K | Extract<keyof V, string>) => void;
  /** The same for the whole form (a choice that changes which fields there are). */
  clearErrors: () => void;
  /** Puts a message on one field, outside a submit (a choice past its limit). */
  setError: (key: K, message: string) => void;
  /** Shows a refusal in the action bar, with one error haptic; also for the form's other actions. */
  refuse: (message: string) => void;
  handleSubmit: (values: V) => Promise<void>;
}

/**
 * The submit of a form on `FormScreen`, with one rule for every refusal (charter 5.2 and 7):
 * - on a field, found by the app or by the server: the message shows on the field, the screen
 *   scrolls to the first one, and there is no message for the form;
 * - without a field (network, 403, a limit reached), or on a field the form does not draw at that
 *   moment: the message shows in the docked action bar, just above the button.
 * Either way the error haptic is requested once.
 */
export function useFormSubmit<V, K extends string>({
  validate,
  fieldErrors,
  submit,
}: FormSubmitOptions<V, K>): FormSubmit<V, K> {
  const [errors, setErrors] = useState<FieldErrors<K>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { scrollToFirstError, drawsField, bridge } = useScrollToErrorsBridge();

  function refuse(message: string) {
    setFormError(message);
    haptics.error();
  }

  function clearErrors() {
    setErrors({});
    setFormError(null);
  }

  async function handleSubmit(values: V) {
    const found = validate(values);
    setErrors(found);
    setFormError(null);
    if (Object.values(found).some(Boolean)) {
      void scrollToFirstError(found);
      return;
    }
    setSubmitting(true);
    try {
      await submit(values, refuse);
    } catch (error) {
      const refused = fieldErrors(error);
      setErrors(refused);
      if (drawsField(refused)) void scrollToFirstError(refused);
      else refuse(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return {
    errors,
    formError,
    submitting,
    bridge,
    clearError: (key) => {
      if (key !== undefined) setErrors((current) => ({ ...current, [key]: undefined }));
      setFormError(null);
    },
    clearErrors,
    setError: (key, message) => setErrors((current) => ({ ...current, [key]: message })),
    refuse,
    handleSubmit,
  };
}
