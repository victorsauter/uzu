import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useDeleteAccount } from '@/api/account';
import { errorMessage } from '@/api/errors';
import { useSession } from '@/auth';
import { BulletList, Button, Card, SettingsScreen, Text, TextField } from '@/components';
import { LOCALE } from '@/lib/dates';
import { setSignInNotice } from '@/lib/signInNotice';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

/** The typed word counts however it is capitalised or spaced. */
const matchesWord = (text: string) =>
  text.trim().toLocaleUpperCase(LOCALE) === t.deleteAccount.confirmWord;

/**
 * Deletes the account after an explicit confirmation (typing a word): the confirmation step of the
 * row at the bottom of the settings, so its button is the filled red `danger` one (charter 5.4).
 * The server removes devices and tokens itself, so the session is only forgotten
 * locally afterwards: no logout, no device removal (ADR 0023).
 */
export default function DeleteAccountScreen() {
  const { spacing } = useTheme();
  const { endSession } = useSession();
  const deleteAccount = useDeleteAccount();
  const [word, setWord] = useState('');
  const [error, setError] = useState<string | null>(null);
  const confirmed = matchesWord(word);
  const reason = format(t.deleteAccount.confirmReason, { word: t.deleteAccount.confirmWord });

  function submit() {
    setError(null);
    deleteAccount.mutate(undefined, {
      onSuccess: async () => {
        setSignInNotice(t.auth.accountDeleted);
        await endSession();
      },
      onError: (e) => setError(errorMessage(e)),
    });
  }

  return (
    <SettingsScreen>
      <Stack.Screen options={{ title: t.deleteAccount.title }} />
      <View style={{ gap: spacing.lg }}>
        <Text>{t.deleteAccount.intro}</Text>
        <Card>
          <BulletList items={t.deleteAccount.consequences} />
        </Card>
        <TextField
          label={t.deleteAccount.confirmField}
          // Seen above the button only; a screen reader hears it on the field too.
          accessibilityHint={reason}
          value={word}
          onChangeText={setWord}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={20}
        />
        {error ? (
          <View accessibilityLiveRegion="polite" style={{ gap: spacing.xs }}>
            <Text variant="subheading" color="danger">
              {t.deleteAccount.failed}
            </Text>
            <Text color="danger">{error}</Text>
          </View>
        ) : null}
        <View style={{ gap: spacing.sm }}>
          {confirmed ? null : (
            <Text variant="caption" color="textMuted" align="center">
              {reason}
            </Text>
          )}
          <Button
            label={t.deleteAccount.submit}
            variant="danger"
            disabled={!confirmed}
            loading={deleteAccount.isPending}
            onPress={submit}
          />
        </View>
      </View>
    </SettingsScreen>
  );
}
