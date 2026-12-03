import { Stack, type Href } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { Card, Icon, type IconName, ListItem, Screen, Text } from '@/components';
import { useGuardedRouter } from '@/lib/navigation';
import { beginWelcome, endWelcome } from '@/lib/welcomeNudge';
import { t } from '@/strings';
import { useTheme } from '@/theme';

interface Choice {
  key: string;
  icon: IconName;
  title: string;
  hint: string;
  href: Href | null;
}

const choices: Choice[] = [
  {
    key: 'dog',
    icon: 'paw',
    title: t.welcome.haveDog,
    hint: t.welcome.haveDogHint,
    href: { pathname: '/dogs/new', params: { welcome: '1' } },
  },
  {
    key: 'carer',
    icon: 'house',
    title: t.welcome.canCare,
    hint: t.welcome.canCareHint,
    href: { pathname: '/carer-profile', params: { welcome: '1' } },
  },
  {
    key: 'both',
    icon: 'group',
    title: t.welcome.both,
    hint: t.welcome.bothHint,
    href: { pathname: '/dogs/new', params: { welcome: 'both' } },
  },
  {
    key: 'discover',
    icon: 'map',
    title: t.welcome.discover,
    hint: t.welcome.discoverHint,
    href: null,
  },
];

/**
 * The step after the profile of a new member who has no dog yet and no invitation waiting: what
 * brings them to Uzu. « J'ai un chien » goes on to the first dog, « Je peux garder des chiens » to
 * the carer profile and then « Ma zone », « Les deux » to the dog, then the same, and « Je découvre »
 * straight to the map. Nothing is required: each choice replaces this screen, the back gesture
 * leaves it too, and everything is found again in the Profil tab (spec V2: a member without a dog is
 * a member like any other). It counts as the welcome in progress, so an invitation link that
 * arrives meanwhile waits until it is left.
 */
export default function WelcomeScreen() {
  const router = useGuardedRouter();
  const { colors, spacing } = useTheme();

  useEffect(() => {
    beginWelcome('choice');
    return () => endWelcome('choice');
  }, []);

  function choose(choice: Choice) {
    if (choice.href) router.replace(choice.href);
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: t.welcome.title }} />
      <Text color="textMuted">{t.welcome.intro}</Text>
      <Text variant="heading" accessibilityRole="header">
        {t.welcome.question}
      </Text>
      <Card style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
        {choices.map((choice, index) => (
          <View
            key={choice.key}
            style={index > 0 ? { borderTopWidth: 1, borderTopColor: colors.border } : undefined}
          >
            <ListItem
              title={choice.title}
              subtitle={choice.hint}
              left={<Icon name={choice.icon} size={24} color="primary" />}
              right={<Icon name="chevron" size={16} color="textMuted" />}
              onPress={() => choose(choice)}
            />
          </View>
        ))}
      </Card>
      <Text variant="caption" color="textMuted" style={{ marginTop: spacing.sm }}>
        {t.welcome.findLater}
      </Text>
    </Screen>
  );
}
