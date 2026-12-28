import { AISDKError, APICallError, DefaultChatTransport, isTextUIPart, validateUIMessages, type FileUIPart, type UIMessage } from "ai";
import { modelErrorHint } from "../api/assistantModels";
import type { ExerciseDraft } from "../exercises/customExercises";
import { Chat, useChat } from "@ai-sdk/react";
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { type QueryClient, queryOptions, skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ConversationRoute } from "./useConversationRoute";

const conversationsUrl = "/api/assistant/conversations";

export const conversationList = queryOptions({
  queryKey: ["conversations"],
  queryFn: listConversations,
  staleTime: 30_000,
});

export type ConversationSummary = { id: string; title: string; createdAt: string };

async function listConversations({ signal }: { signal: AbortSignal }): Promise<ConversationSummary[]> {
  const response = await fetch(conversationsUrl, { signal });
  if (!response.ok) throw new Error("无法读取对话列表");
  return response.json();
}

type SavedTurn = { conversation_id: string; entry_ids: string[] };
type TurnNotice = { text: string; kind: "stopped" | "retry" | "rejected" | "unconfirmed" };
type AssistantExerciseDraft = ExerciseDraft & { fromScoreImage?: boolean };
export type AssistantExercise = AssistantExerciseDraft & { id: string };
type ExerciseTool = { input: AssistantExerciseDraft; output: AssistantExercise };
type PracticeHistoryTool = { input: { exercise_id?: string | null; page?: number }; output: unknown };

export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
  reasoningTokens?: number;
};
export type Message = UIMessage<{
  usage?: TokenUsage;
  contextTokens?: number;
  model?: string;
  sentAt?: string;
  pydantic_ai?: { timestamp?: string };
}, {
  "conversation-saved": SavedTurn;
}, { create_rhythm_exercise: ExerciseTool; get_practice_history: PracticeHistoryTool }> & { notice?: TurnNotice };
type Conversation = { id: string; headId: string; messages: Message[] };

export function messageText(message: Message) {
  return message.parts.filter(isTextUIPart).map(part => part.text).join("");
}

const unconfirmed: TurnNotice = { kind: "unconfirmed", text: "无法确认本轮是否已保存，请刷新页面核对历史对话。" };

function failureNotice(error: Error): TurnNotice {
  if (APICallError.isInstance(error)) {
    let code: unknown;
    try { code = JSON.parse(error.responseBody ?? "")?.detail?.code; }
    catch { /* 代理也可能返回 HTML。 */ }
    if (code === "model_not_configured") {
      return { kind: "retry", text: "所选模型未配置，请检查设置或切换模型。" };
    }
    switch (error.statusCode) {
      case 503: return { kind: "retry", text: "助手服务暂时不可用，请稍后重试。" };
      case 403: return { kind: "rejected", text: "请求被拒绝，请检查后端允许的访问来源。" };
      case 404: return { kind: "rejected", text: "对话已不存在，请新建对话。" };
      case 413: return { kind: "rejected", text: "消息过大，请缩短文字或裁剪图片后再发送。" };
      case 422: return { kind: "rejected", text: "消息格式有误，请检查后重新发送。" };
      case 429: return { kind: "retry", text: "请求过于频繁，请稍后重试。" };
      default: return error.isRetryable ? unconfirmed : { kind: "rejected", text: "请求未被接受，请检查后重试。" };
    }
  }
  // 断线或 SDK 无法解析流时，服务端可能已保存，不能直接重发。
  if (error instanceof TypeError || AISDKError.isInstance(error)) return unconfirmed;
  // SDK 把流式 error 事件的 errorText 放在 Error.message 中。
  const hint = modelErrorHint(error.message);
  return { kind: "retry", text: hint ? "本轮未保存。" + hint : "回复失败，本轮未保存。" };
}

// 服务端拥有历史。只发送本次提问，避免把停止或失败的轮次带入下一次请求。
const transport = new DefaultChatTransport<Message>({
  api: "/api/assistant/chat",
  prepareSendMessagesRequest: ({ trigger, messages, body }) => ({
    body: { ...body, trigger, messages: messages.slice(-1) },
  }),
});

const conversationKey = (id?: string) => ["conversation", id] as const;
const conversationUrl = (id: string) => `${conversationsUrl}/${encodeURIComponent(id)}`;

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

type TurnRequest = { text: string; files: FileUIPart[]; messageId?: string } | { regenerate: string };
export type TurnStatus = "generating" | "stopped" | "failed";
type LiveConversation = {
  session: ReturnType<typeof createSession>;
  title: string;
  status: TurnStatus;
  savedId?: string;
};
export type LiveConversations = Map<string, LiveConversation>;

function createSession(
  client: QueryClient,
  history: Conversation | null | undefined,
  localKey: string | undefined,
  setLive: Dispatch<SetStateAction<LiveConversations>>,
  onCreated: (key: string, id: string) => void,
) {
  let outcome: { id: string; headId: string } | TurnNotice | undefined;
  let beforeRegeneration: Message[] | undefined;
  const chat = new Chat<Message>({
    messages: history?.messages,
    transport,
    onData(part) {
      if (part.type !== "data-conversation-saved") return;
      const headId = part.data.entry_ids.at(-1);
      const id = part.data.conversation_id;
      if (!headId || !id) return;
      outcome = { id, headId };
      update({ savedId: id });
    },
    onError(error) {
      outcome ??= failureNotice(error);
    },
    onFinish({ messages, isAbort, isDisconnect }) {
      const turn = outcome;
      const original = beforeRegeneration;
      beforeRegeneration = undefined;
      outcome = undefined;
      if (!turn || "kind" in turn) {
        const notice: TurnNotice = isAbort ? { kind: "stopped", text: "已停止生成" }
          : isDisconnect ? unconfirmed : turn ?? unconfirmed;
        // 重新生成会先移除原答案，未保存时恢复整轮（包括工具卡片）。
        const visible = original ?? messages;
        const last = visible.at(-1);
        if (last) chat.messages = [...visible.slice(0, -1), { ...last, notice }];
        update({ status: isAbort ? "stopped" : "failed" });
        if (notice.kind === "unconfirmed" && !history) {
          void client.invalidateQueries({ queryKey: conversationList.queryKey });
        }
        return;
      }
      // 基于提交时的历史合并，后台生成期间缓存可能已过期。
      const saved = history?.messages ?? [];
      const end = original ? saved.findLastIndex(message => message.role === "user") : saved.length;
      client.setQueryData<Conversation>(conversationKey(turn.id), {
        ...turn, messages: [...saved.slice(0, end), ...messages.slice(-2)],
      });
      if (!history) {
        onCreated(key, turn.id);
        void client.invalidateQueries({ queryKey: conversationList.queryKey });
      }
      setLive(previous => {
        const next = new Map(previous);
        next.delete(key);
        return next;
      });
    },
  });
  const key = localKey ?? chat.id;
  function update(change: Partial<LiveConversation>) {
    setLive(previous => {
      const current = previous.get(key);
      return current ? new Map(previous).set(key, { ...current, ...change }) : previous;
    });
  }
  function submit(model: string, request: TurnRequest) {
    if (chat.status === "submitted" || chat.status === "streaming") return false;
    const title = "text" in request ? Array.from(request.text).slice(0, 40).join("") || "谱图击拍练习" : "";
    setLive(previous => new Map(previous).set(key, { session, title, status: "generating" }));
    const body = { id: history?.id ?? "new", model, pydanticAiEntryId: history?.headId };
    if ("regenerate" in request) {
      beforeRegeneration = chat.messages;
      void chat.regenerate({ messageId: request.regenerate, body });
    } else {
      void chat.sendMessage({
        ...request, text: request.text || undefined, metadata: { sentAt: new Date().toISOString() },
      }, { body });
    }
    return true;
  }
  const session = { key, chat, history, submit };
  return session;
}

export function useConversationChat(route: ConversationRoute) {
  const { active, key, conversationId, onCreated } = route;
  const client = useQueryClient();
  // 只保留生成中或有未保存内容的 Chat，已保存的历史交给 Query 管理。
  const [live, setLive] = useState<LiveConversations>(() => new Map());
  const current = key ? live.get(key) : undefined;
  const history = useQuery({
    queryKey: conversationKey(conversationId),
    queryFn: conversationId ? ({ signal }) => loadConversation(conversationId, signal) : skipToken,
    enabled: active && !!conversationId && !current,
    staleTime: Infinity,
    placeholderData: current?.session.history,
  });
  const session = useMemo(() => current?.session ?? createSession(client, history.data, key, setLive, onCreated),
    [current?.session, client, history.data, key, onCreated]);
  const chat = useChat({ chat: session.chat, throttle: 50 });
  function sendQuestion(model: string, text: string, files: FileUIPart[], messageId?: string) {
    if (!session.submit(model, { text, files, messageId })) return false;
    if (!key) route.start(session.key);
    return true;
  }
  function regenerateReply(model: string, questionId: string) {
    session.submit(model, { regenerate: questionId });
  }
  function discard(key: string) {
    setLive(previous => {
      const next = new Map(previous);
      next.delete(key);
      return next;
    });
  }
  return { sessionKey: session.key, chat, history, sendQuestion, regenerateReply, turnSaved: !!current?.savedId, live, discard };
}
