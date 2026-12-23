import { useQueryClient } from '@tanstack/react-query';

import { findDirectConversation } from '@/api/conversations';
import { useAcceptFriendRequest } from '@/api/friends';
import { messageKeys } from '@/api/keys';
import { useToast } from '@/components/Toast';
import { t } from '@/strings';

import { shownPathname, useGuardedRouter } from './navigation';

/** The request to accept: its id and the person who sent it. */
export interface AcceptedRequest {
  friendshipId: string;
  userId: string;
}

/**
 * Accepts a friend request, the same way on every screen that offers it (ADR 0077): the person
 * stays where they are, a toast says « Demande d’ami acceptée » and its « Écrire » opens the
 * conversation the request started, or the profile when that conversation cannot be found. The
 * refusal belongs to the screen (`onError`), which shows it in its banner.
 */
export function useAcceptFriend() {
  const router = useGuardedRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { mutate, isPending } = useAcceptFriendRequest();

  async function write(userId: string) {
    let conversationId: string | null = null;
    try {
      conversationId = await findDirectConversation(userId);
    } catch {
      conversationId = null;
    }
    // The toast outlives the screen it was shown on: the person may already be where it leads.
    if (conversationId) {
      if (shownPathname() === `/conversations/${conversationId}`) return;
      router.push({ pathname: '/conversations/[id]', params: { id: conversationId } });
    } else if (shownPathname() !== `/users/${userId}`) {
      router.push({ pathname: '/users/[id]', params: { id: userId } });
    }
  }

  function accept(
    { friendshipId, userId }: AcceptedRequest,
    { onError }: { onError: (error: unknown) => void },
  ) {
    mutate(friendshipId, {
      onError,
      onSuccess: () => {
        // The message of the request joins our conversation, which may already be loaded.
        void queryClient.invalidateQueries({ queryKey: messageKeys.conversations });
        toast.show({
          message: t.toast.friendAccepted,
          action: { label: t.conversation.write, onPress: () => void write(userId) },
        });
      },
    });
  }

  return { accept, isPending };
}
