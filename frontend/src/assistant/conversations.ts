import { DefaultChatTransport, validateUIMessages, type UIMessage } from "ai";
import { useChat } from "@ai-sdk/react";
import { useRef } from "react";
import { queryOptions, skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export const conversationList = queryOptions({
  queryKey: ["conversations"],
  queryFn: listConversations,
  staleTime: 30_000,
});

export type ConversationSummary = { id: string; title: string; createdAt: string };

async function listConversations({ signal }: { signal: AbortSignal }): Promise<ConversationSummary[]> {
  const response = await fetch("/api/conversations", { signal });
  if (!response.ok) throw new Error("无法读取对话列表");
  return response.json();
}

type SavedTurn = { conversation_id: string; entry_ids: string[] };
type Message = UIMessage<unknown, {
  "conversation-saved": SavedTurn;
}>;
type Conversation = { id: string; headId: string; messages: Message[] };

// 服务端拥有历史。只发送本次提问，避免把停止或失败的轮次带入下一次请求。
const transport = new DefaultChatTransport<Message>({
  prepareSendMessagesRequest: ({ id, trigger, messages, body }) => ({
    body: { ...body, id, trigger, messages: messages.slice(-1) },
  }),
});

const conversationKey = (id?: string) => ["conversation", id] as const;

const conversationUrl = (id: string) => `/api/conversations/${encodeURIComponent(id)}`;

type ConversationChange = { action: "rename"; id: string; title: string } | { action: "delete"; id: string };

export function useConversationChange() {
  const client = useQueryClient();
  return useMutation({
    async mutationFn(change: ConversationChange) {
      const response = await fetch(conversationUrl(change.id), change.action === "delete" ? { method: "DELETE" } : {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: change.title }),
      });
      if (response.status === 404) throw new Error("对话已不存在，请刷新页面。");
      if (!response.ok) throw new Error(change.action === "delete" ? "删除失败，请重试。" : "保存失败，请重试。");
    },
    async onSuccess(_, change) {
      // 防止较早发出的列表请求覆盖本次写入。
      await client.cancelQueries({ queryKey: conversationList.queryKey });
      client.setQueryData(conversationList.queryKey, list => change.action === "delete"
        ? list?.filter(item => item.id !== change.id)
        : list?.map(item => item.id === change.id ? { ...item, title: change.title } : item));
      if (change.action === "delete") client.removeQueries({ queryKey: conversationKey(change.id) });
    },
  });
}

async function loadConversation(id: string, signal: AbortSignal): Promise<Conversation | null> {
  const response = await fetch(conversationUrl(id), { signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("无法读取对话");
  const { headId, messages } = await response.json();
  if (typeof headId !== "string" || !headId) throw new Error("会话版本缺失");
  return { id, headId, messages: await validateUIMessages<Message>({ messages }) };
}

export function useConversationChat(active: boolean, conversationId: string | undefined, onCreated: (id: string) => void) {
  const client = useQueryClient();
  const history = useQuery({
    queryKey: conversationKey(conversationId),
    queryFn: conversationId ? ({ signal }) => loadConversation(conversationId, signal) : skipToken,
    enabled: active && !!conversationId,
    staleTime: Infinity,
  });
  const saved = useRef<SavedTurn | null>(null);
  const chat = useChat<Message>({
    id: history.data?.id ?? "new",
    messages: history.data?.messages,
    transport,
    onData(part) {
      if (part.type === "data-conversation-saved") saved.current = part.data;
    },
    onFinish({ messages }) {
      // 保存事件先于标题写入。等流结束再刷新列表，只缓存已确认保存的这一轮。
      const turn = saved.current;
      saved.current = null;
      const headId = turn?.entry_ids.at(-1);
      if (!turn || !headId) return;
      const id = turn.conversation_id;
      client.setQueryData<Conversation>(conversationKey(id), previous => ({
        id, headId, messages: [...(previous?.messages ?? []), ...messages.slice(-2)],
      }));
      if (!conversationId) {
        void client.invalidateQueries({ queryKey: conversationList.queryKey });
        onCreated(id);
      }
    },
  });
  return { chat, history };
}
