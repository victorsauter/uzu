import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useGuardedRouter } from '@/lib/navigation';
import { Banner, Button, Card, Mascot, Screen, Text, TextField } from '@/components';
import { isAppleSignInAvailable } from '@/auth/providers/apple';
import { isGoogleSignInAvailable } from '@/auth/providers/google';
import { signInErrorMessage, useAppleSignIn, useDevSignIn, useGoogleSignIn } from '@/auth/signIn';
import { loadDemoDataSection, loadGalleryLink } from '@/devtools';
import { config } from '@/lib/config';
import { formatExactMoment } from '@/lib/dates';
import { limits } from '@/lib/forms';
import { setSignInNotice, useSignInNotice } from '@/lib/signInNotice';
import { useSigningExpiry } from '@/signing';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

// Null (and never loaded) unless the test sign-in is on (`config.devLogin`: development build with
// EXPO_PUBLIC_DEV_LOGIN=true, or demo build).
const DemoDataSection = loadDemoDataSection();
const GalleryLink = loadGalleryLink();

export default function SignInScreen() {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const notice = useSignInNotice();
  const { expiry } = useSigningExpiry();
  const apple = useAppleSignIn();
  const google = useGoogleSignIn();
  const dev = useDevSignIn();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [googleAvailable] = useState(isGoogleSignInAvailable);
  const [subject, setSubject] = useState<string>(t.auth.devDefaultIdentifier);
  const [displayName, setDisplayName] = useState<string>(t.auth.devDefaultDisplayName);
  const [email, setEmail] = useState('');

  useEffect(() => {
    let active = true;
    void isAppleSignInAvailable().then((available) => {
      if (active) setAppleAvailable(available);
    });
    return () => {
      active = false;
    };
  }, []);

  // The notice (account deleted, session expired, account suspended) is shown once, until the person leaves this screen.
  useEffect(() => () => setSignInNotice(null), []);

  const busy = apple.isPending || google.isPending || dev.isPending;
  const error = [apple, google, dev].find((mutation) => mutation.isError)?.error;
  const devTools = config.devLogin;
  const hasMethod = appleAvailable || googleAvailable || devTools;

  return (
    <Screen contentStyle={{ justifyContent: 'center' }}>
      {notice ? <Banner tone="info" message={notice} /> : null}
      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <Mascot expression="neutral" />
        <Text variant="display" color="primary">
          {t.app.name}
        </Text>
        <Text color="textMuted" align="center">
          {t.app.tagline}
        </Text>
      </View>

      {appleAvailable || googleAvailable ? (
        <View style={{ gap: spacing.md }}>
          {appleAvailable ? (
            <Button
              label={t.auth.signInWithApple}
              loading={apple.isPending}
              disabled={busy}
              onPress={() => {
                google.reset();
                dev.reset();
                apple.mutate();
              }}
            />
          ) : null}
          {googleAvailable ? (
            <Button
              label={t.auth.signInWithGoogle}
              variant="tonal"
              loading={google.isPending}
              disabled={busy}
              onPress={() => {
                apple.reset();
                dev.reset();
                google.mutate();
              }}
            />
          ) : null}
        </View>
      ) : null}

      {devTools ? (
        <Card>
          <Text variant="subheading">{t.auth.devLoginSection}</Text>
          <Text variant="caption" color="textMuted">
            {t.auth.devLoginHint}
          </Text>
          <TextField
            label={t.auth.devIdentifier}
            value={subject}
            onChangeText={setSubject}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={limits.devSubject}
          />
          <TextField
            label={t.auth.devDisplayName}
            value={displayName}
            onChangeText={setDisplayName}
            maxLength={limits.displayName}
          />
          <TextField
            label={t.auth.devEmail}
            optional
            hint={t.auth.devEmailHint}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={limits.devEmail}
          />
          <Button
            label={t.auth.devLoginButton}
            variant="tonal"
            loading={dev.isPending}
            disabled={busy || !subject.trim() || !displayName.trim()}
            onPress={() => {
              apple.reset();
              google.reset();
              dev.mutate({
                subject: subject.trim(),
                displayName: displayName.trim(),
                // Left empty, the account keeps the e-mail it has (none for a new one).
                ...(email.trim() ? { email: email.trim() } : {}),
              });
            }}
          />
          {expiry ? (
            <Text variant="caption" color="textMuted">
              {format(t.signingExpiry.signInLine, { when: formatExactMoment(expiry) })}
            </Text>
          ) : null}
        </Card>
      ) : null}

      {devTools && DemoDataSection ? (
        <DemoDataSection
          busy={busy}
          onSignInAs={(account) => {
            apple.reset();
            google.reset();
            dev.mutate(account);
          }}
        />
      ) : null}

      {devTools && GalleryLink ? <GalleryLink /> : null}

      {!hasMethod ? (
        <Card>
          <Text variant="subheading">{t.auth.noMethodTitle}</Text>
          <Text color="textMuted">{t.auth.noMethodMessage}</Text>
        </Card>
      ) : null}

      {error ? <Banner tone="danger" message={signInErrorMessage(error)} /> : null}

      <Text variant="caption" color="textMuted" align="center">
        {t.auth.legalIntro}
        <Text
          variant="caption"
          color="primary"
          accessibilityRole="link"
          style={{ textDecorationLine: 'underline' }}
          onPress={() => router.push('/terms')}
        >
          {t.auth.legalTerms}
        </Text>
        {t.auth.legalAnd}
        <Text
          variant="caption"
          color="primary"
          accessibilityRole="link"
          style={{ textDecorationLine: 'underline' }}
          onPress={() => router.push('/privacy')}
        >
          {t.auth.legalPrivacy}
        </Text>
        {t.auth.legalEnd}
      </Text>
    </Screen>
  );
}
