import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  SectionList,
  TextInput,
  View,
  type SectionListData,
} from 'react-native';

import { SEARCH_MAX_LENGTH, searchTextFor, useSearch } from '@/api/search';
import type { SearchMember, SearchOrganization } from '@/api/types';
import {
  Avatar,
  EmptyState,
  ErrorState,
  Icon,
  KindMark,
  leaveScreen,
  ListItem,
  Screen,
  Text,
} from '@/components';
import { useDebouncedValue } from '@/lib/hooks';
import { useLocalities, type Locality } from '@/lib/localities';
import { useKnownPosition } from '@/lib/location';
import { requestMapIntent } from '@/lib/mapIntent';
import { FAMILY_CHIPS } from '@/lib/mapKinds';
import { useGuardedRouter } from '@/lib/navigation';
import {
  matchSearchCategories,
  SEARCH_CATEGORIES,
  type SearchCategory,
} from '@/lib/searchCategories';
import { memberLine, organizationLine } from '@/lib/searchRows';
import { format, t } from '@/strings';
import { scaledSize, useFontScale, useTheme } from '@/theme';

/** Typing pause before the search is sent. */
export const SEARCH_DEBOUNCE_MS = 300;

type Row =
  | { kind: 'category'; key: string; category: SearchCategory }
  | { kind: 'organization'; key: string; organization: SearchOrganization }
  | { kind: 'member'; key: string; member: SearchMember }
  | { kind: 'locality'; key: string; locality: Locality };

interface Section {
  key: string;
  title: string;
  data: Row[];
}

/**
 * The search of the map (spec V2 §4.17, ADR 0054), full screen over the tabs.
 * The text field is focused; « Annuler » goes back. Empty, it offers the
 * categories as shortcuts. From 2 characters (after a short pause) it searches
 * professionals and people (`GET /search`) and, from 3 characters and a longer
 * pause, localities (the phone's geocoder). Each section is left out when empty.
 * A member is never shown with a distance or a place, only what links them to
 * me and their dogs. Choosing a category or a locality goes back to the map
 * and asks it (`mapIntent`) to show that kind, or to move there.
 */
export default function SearchScreen() {
  const router = useGuardedRouter();
  const { colors, radii, spacing, minTouchSize, typography } = useTheme();
  const fontScale = useFontScale();
  const [text, setText] = useState('');
  const query = useDebouncedValue(text, SEARCH_DEBOUNCE_MS);
  const position = useKnownPosition();
  const search = useSearch(query, position);
  const localities = useLocalities(text);

  const typed = text.trim();
  const active = searchTextFor(text) !== null;
  // The debounce is still running, or a request is under way.
  const refreshing = active && (typed !== query.trim() || search.isFetching);
  const stale = active && search.isPlaceholderData;
  const data = active ? search.data : undefined;

  const sections = useMemo(() => {
    const result: Section[] = [];
    if (!active) {
      result.push({
        key: 'categories',
        title: t.search.categories,
        data: SEARCH_CATEGORIES.map((category) => ({
          kind: 'category' as const,
          key: `category-${category.id}`,
          category,
        })),
      });
      return result;
    }
    const matches = matchSearchCategories(typed);
    if (matches.length > 0) {
      result.push({
        key: 'categories',
        title: t.search.categories,
        data: matches.map((category) => ({
          kind: 'category' as const,
          key: `category-${category.id}`,
          category,
        })),
      });
    }
    if (data && data.organizations.length > 0) {
      result.push({
        key: 'organizations',
        title: t.search.professionals,
        data: data.organizations.map((organization) => ({
          kind: 'organization' as const,
          key: `organization-${organization.id}`,
          organization,
        })),
      });
    }
    if (data && data.members.length > 0) {
      result.push({
        key: 'members',
        title: t.search.people,
        data: data.members.map((member) => ({
          kind: 'member' as const,
          key: `member-${member.id}`,
          member,
        })),
      });
    }
    if (localities.length > 0) {
      result.push({
        key: 'localities',
        title: t.search.places,
        data: localities.map((locality, index) => ({
          kind: 'locality' as const,
          key: `locality-${index}-${locality.label}`,
          locality,
        })),
      });
    }
    return result;
  }, [active, typed, data, localities]);

  // A shortcut is not a result: « Aucun résultat » may sit under it.
  const hasResults = sections.some((section) => section.key !== 'categories');

  function close() {
    Keyboard.dismiss();
    leaveScreen();
  }

  function press(row: Row) {
    Keyboard.dismiss();
    switch (row.kind) {
      case 'category':
        requestMapIntent({ type: 'family', family: row.category.family });
        leaveScreen();
        break;
      case 'locality':
        requestMapIntent({ type: 'center', point: row.locality.point, label: row.locality.label });
        leaveScreen();
        break;
      case 'organization':
        router.push({ pathname: '/organizations/[id]', params: { id: row.organization.id } });
        break;
      case 'member':
        router.push({ pathname: '/users/[id]', params: { id: row.member.id } });
        break;
    }
  }

  const fieldHeight = scaledSize(minTouchSize, fontScale);

  // What sits under the rows: a failure, or nothing found. Never while rows already answer.
  const footer = (() => {
    if (!active) return null;
    if (search.isError && !data) {
      return <ErrorState error={search.error} onRetry={() => search.refetch()} />;
    }
    if (data && !stale && !refreshing && !hasResults) {
      return (
        <EmptyState
          icon="search"
          title={format(t.search.noResultsTitle, { query: typed })}
          message={t.search.noResultsMessage}
        />
      );
    }
    return null;
  })();

  return (
    <Screen scroll={false} edges={['top', 'left', 'right', 'bottom']} padded={false}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.sm,
        }}
      >
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            minHeight: fieldHeight,
            paddingLeft: spacing.md,
            borderRadius: radii.pill,
            backgroundColor: colors.surfaceMuted,
          }}
        >
          <Icon name="search" size={18} color="textMuted" />
          <TextInput
            testID="search-input"
            autoFocus
            value={text}
            onChangeText={setText}
            placeholder={t.search.placeholder}
            placeholderTextColor={colors.textMuted}
            accessibilityLabel={t.search.inputLabel}
            accessibilityRole="search"
            returnKeyType="search"
            maxLength={SEARCH_MAX_LENGTH}
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="never"
            onSubmitEditing={() => Keyboard.dismiss()}
            style={[
              typography.body,
              {
                flex: 1,
                minHeight: fieldHeight,
                paddingHorizontal: spacing.sm,
                paddingVertical: spacing.xs,
                color: colors.text,
              },
            ]}
          />
          {text.length > 0 ? (
            <Pressable
              testID="search-clear"
              accessibilityRole="button"
              accessibilityLabel={t.search.clear}
              onPress={() => setText('')}
              style={{
                width: minTouchSize,
                height: fieldHeight,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="close" size={16} color="textMuted" />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          testID="search-cancel"
          accessibilityRole="button"
          accessibilityLabel={t.search.cancel}
          accessibilityHint={t.search.cancelHint}
          onPress={close}
          style={{ minHeight: minTouchSize, justifyContent: 'center' }}
        >
          <Text color="primary">{t.search.cancel}</Text>
        </Pressable>
      </View>
      {/* A line of fixed height while a search is active: the spinner comes and goes in it,
          so the list below never jumps. */}
      {active ? (
        <View
          testID="search-status"
          accessibilityLiveRegion="polite"
          accessibilityLabel={refreshing ? t.search.loading : undefined}
          style={{
            height: spacing.lg + spacing.xs,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {refreshing ? <ActivityIndicator size="small" color={colors.primary} /> : null}
        </View>
      ) : null}
      <SectionList<Row, Section>
        testID="search-results"
        sections={sections}
        keyExtractor={(row) => row.key}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: spacing.xl }}
        renderSectionHeader={({ section }: { section: SectionListData<Row, Section> }) => (
          <Text
            variant="label"
            color="textMuted"
            accessibilityRole="header"
            style={{
              paddingHorizontal: spacing.lg,
              paddingTop: spacing.md,
              paddingBottom: spacing.xs,
            }}
          >
            {section.title}
          </Text>
        )}
        renderItem={({ item }) => <SearchRow row={item} onPress={() => press(item)} />}
        ListFooterComponent={footer ? <View style={{ flex: 1 }}>{footer}</View> : undefined}
      />
    </Screen>
  );
}

/** Round mark of a locality row (a map pin on the soft primary colour). */
function PlaceMark() {
  const { colors, radii } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: 32,
        height: 32,
        borderRadius: radii.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.primarySoft,
      }}
    >
      <Icon name="pin" size={16} color="primary" />
    </View>
  );
}

function SearchRow({ row, onPress }: { row: Row; onPress: () => void }) {
  const chevron = <Icon name="chevron" size={14} color="textMuted" />;
  switch (row.kind) {
    case 'category': {
      const { category } = row;
      return (
        <ListItem
          title={category.label}
          accessibilityLabel={`${category.label}. ${t.search.categoryHint}`}
          left={<KindMark kind={FAMILY_CHIPS[category.family].style} size={32} />}
          right={chevron}
          onPress={onPress}
        />
      );
    }
    case 'organization': {
      const { organization } = row;
      return (
        <ListItem
          title={organization.name}
          subtitle={organizationLine(organization)}
          left={
            <Avatar
              name={organization.name}
              photoUrl={organization.photoUrl}
              placeholderIcon="building"
              decorative
            />
          }
          right={chevron}
          onPress={onPress}
        />
      );
    }
    case 'member': {
      const { member } = row;
      return (
        <ListItem
          title={member.displayName}
          subtitle={memberLine(member) || undefined}
          left={<Avatar name={member.displayName} photoUrl={member.photoUrl} decorative />}
          right={chevron}
          onPress={onPress}
        />
      );
    }
    case 'locality': {
      const { locality } = row;
      return (
        <ListItem
          title={locality.label}
          accessibilityLabel={`${locality.label}. ${t.search.placeHint}`}
          left={<PlaceMark />}
          right={chevron}
          onPress={onPress}
        />
      );
    }
  }
}
