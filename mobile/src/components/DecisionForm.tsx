import { useState, type PropsWithChildren } from 'react';

import { ADMIN_REASON_MAX, validateAdminReason } from '@/lib/admin';
import { decisionReasonHint } from '@/lib/adminOrganizations';
import { serverFieldErrors } from '@/lib/forms';
import { useFocusedRouter } from '@/lib/hooks';
import { useFormSubmit } from '@/lib/useFormSubmit';
import { t } from '@/strings';

import type { ActionBarAction } from './ActionBar';
import { SectionHeader } from './SectionHeader';
import { FormScreen } from './templates';
import { TextField } from './TextField';

export interface DecisionFormProps {
  title: string;
  onCancel: () => void;
  /** An example of a reason. */
  placeholder: string;
  hint?: string;
  /** Lines of the field (5 by default). */
  lines?: number;
  submit: Pick<ActionBarAction, 'label' | 'variant'>;
  /** Why nothing can be sent any more (someone else answered meanwhile): the button is disabled. */
  blocked?: string;
  /**
   * Reads again, just before sending, whether the decision still applies: the reason why not is shown
   * and nothing is sent. Throws, when it could not be read, to have that refusal shown instead.
   */
  checkFirst?: () => Promise<string | undefined>;
  /** Asks once more before sending, once the reason is acceptable; without it, writing it is enough. */
  confirm?: (send: () => void) => void;
  /** Sends the reason, trimmed. Throws to have the refusal shown. The screen then closes. */
  onSend: (reason: string) => Promise<unknown>;
  /** The form's own words for a refusal of `onSend`; without them, the message of the API's code. */
  refusalText?: (error: unknown) => string | undefined;
}

/**
 * A decision of the administration that goes with a reason (charter 5.4, 6.7, mock-ups A6 and A7):
 * what is decided (`children`), « Pourquoi ? », and one docked button.
 */
export function DecisionForm({
  title,
  onCancel,
  placeholder,
  hint = decisionReasonHint,
  lines = 5,
  submit,
  blocked,
  checkFirst,
  confirm,
  onSend,
  refusalText,
  children,
}: PropsWithChildren<DecisionFormProps>) {
  const [reason, setReason] = useState('');
  // For what follows the sending: the person may have left the form in the meantime.
  const leave = useFocusedRouter();
  const { errors, formError, submitting, bridge, clearError, handleSubmit } = useFormSubmit<
    { reason: string },
    'reason'
  >({
    validate: (values) => ({ reason: validateAdminReason(values.reason) }),
    fieldErrors: (error) => serverFieldErrors(error, ['reason']),
    submit: async (values, refuse) => {
      const refusal = await checkFirst?.();
      if (refusal) return refuse(refusal);
      try {
        await onSend(values.reason.trim());
      } catch (error) {
        const text = refusalText?.(error);
        if (text === undefined) throw error;
        return refuse(text);
      }
      leave.back();
    },
  });

  function press() {
    const send = () => void handleSubmit({ reason });
    if (confirm && validateAdminReason(reason) === undefined) confirm(send);
    else send();
  }

  return (
    <FormScreen
      title={title}
      onCancel={onCancel}
      actionBar={{
        primary: {
          ...submit,
          loading: submitting,
          disabled: blocked !== undefined,
          onPress: press,
        },
        reason: blocked,
        error: formError,
      }}
    >
      {bridge}
      {children}
      <SectionHeader title={t.adminOrganizations.why} />
      <TextField
        name="reason"
        label={t.adminOrganizations.reasonLabel}
        value={reason}
        onChangeText={(value) => {
          setReason(value);
          clearError('reason');
        }}
        placeholder={placeholder}
        hint={hint}
        error={errors.reason}
        maxLength={ADMIN_REASON_MAX}
        multiline
        lines={lines}
      />
    </FormScreen>
  );
}
