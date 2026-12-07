// Nari Chat persistence — member-owned AI conversations (migration 100).
// RLS resolves the signed-in member on every query, so no owner filters here.

import { supabase } from './client';

function getClient() {
  if (!supabase) throw new Error('Backend not connected');
  return supabase;
}

export interface NariThread {
  id: string;
  title: string;
  model: string | null;
  created_at: string;
  updated_at: string;
}

export interface NariChatMessage {
  id: string;
  thread_id: string;
  role: 'user' | 'assistant';
  content: string;
  model: string | null;
  created_at: string;
}

export async function listNariThreads(limit = 60): Promise<NariThread[]> {
  const { data, error } = await getClient()
    .from('nari_chat_threads')
    .select('id, title, model, created_at, updated_at')
    .is('deleted_at', null)
    .order('updated_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as NariThread[];
}

export async function createNariThread(title: string, model: string): Promise<NariThread> {
  const { data, error } = await getClient()
    .from('nari_chat_threads')
    .insert({ title, model })
    .select('id, title, model, created_at, updated_at')
    .single();
  if (error) throw error;
  return data as NariThread;
}

export async function renameNariThread(threadId: string, title: string): Promise<void> {
  const { error } = await getClient()
    .from('nari_chat_threads')
    .update({ title })
    .eq('id', threadId);
  if (error) throw error;
}

export async function deleteNariThread(threadId: string): Promise<{ undo_id?: string | null }> {
  const { data, error } = await getClient().rpc('operator_delete_nari_thread', {
    p_thread_id: threadId,
  });
  if (error) throw error;
  return (data ?? {}) as { undo_id?: string | null };
}

export async function clearAllNariThreads(threadIds: string[]): Promise<void> {
  await Promise.all(threadIds.map((id) => deleteNariThread(id)));
}

export async function listNariMessages(threadId: string, limit = 200): Promise<NariChatMessage[]> {
  const { data, error } = await getClient()
    .from('nari_chat_messages')
    .select('id, thread_id, role, content, model, created_at')
    .eq('thread_id', threadId)
    .order('created_at', { ascending: true })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as NariChatMessage[];
}

export async function saveNariMessage(
  threadId: string,
  role: 'user' | 'assistant',
  content: string,
  model?: string | null,
): Promise<NariChatMessage> {
  const { data, error } = await getClient()
    .from('nari_chat_messages')
    .insert({ thread_id: threadId, role, content, model: model ?? null })
    .select('id, thread_id, role, content, model, created_at')
    .single();
  if (error) throw error;
  return data as NariChatMessage;
}
