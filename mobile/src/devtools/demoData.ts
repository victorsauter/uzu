import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/api/client';
import type { components } from '@/api/schema';
import { LOCALE } from '@/lib/dates';

type Schemas = components['schemas'];

export type DemoDataStatus = Omit<Schemas['DemoDataStatusResponse'], 'accounts'> & {
  accounts: DemoAccount[];
};
export type DemoDataGeneration = Schemas['DemoDataGenerationResponse'];
/** An API older than the showcase tags does not send `showcaseTag` at all. */
export type DemoAccount = Omit<Schemas['DemoAccountResponse'], 'showcaseTag'> & {
  showcaseTag?: string | null;
};

export const demoDataKeys = {
  status: ['dev', 'demo-data'] as const,
};

/** `GET /dev/demo-data`: whether demo data exists, its counts and the accounts. 404 when disabled on the API. */
export function useDemoData() {
  return useQuery({
    queryKey: demoDataKeys.status,
    queryFn: () => unwrap(api.GET('/api/v1/dev/demo-data')),
    retry: false,
  });
}

/** `POST /dev/demo-data`: replaces the demo data (with photos, it can take up to a minute). */
export function useGenerateDemoData() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (photos: boolean) =>
      unwrap(api.POST('/api/v1/dev/demo-data', { body: { photos } })),
    // Other people's dogs, walks and organisations were replaced: everything on screen is stale.
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

/** `DELETE /dev/demo-data`: removes the demo accounts and everything they own. */
export function useDeleteDemoData() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.DELETE('/api/v1/dev/demo-data')),
    // The demo accounts, their dogs, walks and organisations are gone: everything on screen is stale.
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

/** Lower case, without accents: « Léonie » matches « leonie ». */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase(LOCALE);
}

/** Search on the name, the dogs and the organisation; every word must match. */
export function matchesDemoAccount(account: DemoAccount, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const haystack = fold(
    [account.displayName, account.organizationName ?? '', ...account.dogNames].join(' '),
  );
  return words.every((word) => haystack.includes(word));
}
