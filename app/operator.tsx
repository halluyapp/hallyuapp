import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { OperatorWorkspace } from '../components/ai/OperatorWorkspace';
import { Button } from '../components/ui/Button';
import { Screen } from '../components/ui/Screen';
import { EmptyState } from '../components/ui/States';
import { TopBar } from '../components/ui/TopBar';
import { useApp } from '../lib/hooks';
import { hasAdminAccess } from '../lib/roles';

export default function OperatorWorkspaceScreen() {
  const params = useLocalSearchParams<{ conversationId?: string }>();
  const router = useRouter();
  const { me } = useApp();

  if (!hasAdminAccess(me.role)) {
    return (
      <Screen header={<TopBar mode="stack" title="Hallyu AI Operator" />}>
        <EmptyState
          icon="lock-closed-outline"
          title="Administrator access required"
          body="The Operator Workspace is limited to Hallyu administrators and the CEO."
        />
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <TopBar
          mode="stack"
          title="Hallyu AI Operator"
          subtitle="Executive Operations & Multi-Department Delegation"
          right={
            <Button
              label="Command Centre"
              variant="secondary"
              size="sm"
              icon="grid-outline"
              onPress={() => router.push('/admin?section=operator')}
            />
          }
        />
      }
    >
      <OperatorWorkspace initialConversationId={params.conversationId} />
    </Screen>
  );
}
