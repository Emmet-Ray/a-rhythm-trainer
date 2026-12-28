import { AISDKError, APICallError, DefaultChatTransport, isTextUIPart, validateUIMessages, type FileUIPart, type UIMessage } from "ai";
import { modelErrorHint } from "../api/assistantModels";
import type { ExerciseDraft } from "../exercises/customExercises";
import { useChat } from "@ai-sdk/react";
import { useRef, useState } from "react";
import { queryOptions, skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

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
  prepareSendMessagesRequest: ({ id, trigger, messages, body }) => ({
    body: { ...body, id, trigger, messages: messages.slice(-1) },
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

export function useConversationChat(active: boolean, conversationId: string | undefined, onCreated: (id: string) => void) {
  const client = useQueryClient();
  const history = useQuery({
    queryKey: conversationKey(conversationId),
    queryFn: conversationId ? ({ signal }) => loadConversation(conversationId, signal) : skipToken,
    enabled: active && !!conversationId,
    staleTime: Infinity,
  });
  const outcome = useRef<{ id: string; headId: string } | TurnNotice | null>(null);
  const beforeRegeneration = useRef<Message[] | null>(null);
  const [turnSaved, setTurnSaved] = useState(false);
  const chat = useChat<Message>({
    id: history.data?.id ?? "new",
    messages: history.data?.messages,
    transport,
    throttle: 50,
    onData(part) {
      if (part.type !== "data-conversation-saved") return;
      const headId = part.data.entry_ids.at(-1);
      if (!headId || !part.data.conversation_id) return;
      outcome.current = { id: part.data.conversation_id, headId };
      // 确认事件可能先于节流后的消息渲染到达，不能从渲染快照推断回复 ID。
      setTurnSaved(true);
    },
    onError(error) {
      outcome.current ??= failureNotice(error);
    },
    onFinish({ messages, isAbort, isDisconnect }) {
      // 保存事件先于标题写入。等流结束再刷新列表，只缓存已确认保存的这一轮。
      const turn = outcome.current;
      outcome.current = null;
      const original = beforeRegeneration.current;
      beforeRegeneration.current = null;
      if (!turn || "kind" in turn) {
        const notice: TurnNotice = isAbort ? { kind: "stopped", text: "已停止生成" }
          : isDisconnect ? unconfirmed : turn ?? unconfirmed;
        // regenerate 会先移除原答案。没有收到保存确认时，恢复整轮（包括工具卡片）。
        const visible = original ?? messages;
        // 提示仅附在本地这轮的末条消息上。重试替换原提问时，SDK 会一起移除它。
        const last = visible.at(-1);
        if (last) chat.setMessages([...visible.slice(0, -1), { ...last, notice }]);
        if (notice.kind === "unconfirmed" && !conversationId) {
          void client.invalidateQueries({ queryKey: conversationList.queryKey });
        }
        return;
      }
      const { id, headId } = turn;
      client.setQueryData<Conversation>(conversationKey(id), previous => {
        const saved = previous?.messages ?? [];
        // 历史中的卡片和文字可能是多条 assistant 消息，按提问确定替换范围。
        const end = original ? saved.findLastIndex(message => message.role === "user") : saved.length;
        return { id, headId, messages: [...saved.slice(0, end), ...messages.slice(-2)] };
      });
      if (!conversationId) {
        void client.invalidateQueries({ queryKey: conversationList.queryKey });
        onCreated(id);
      }
    },
  });
  function sendQuestion(model: string, text: string, files: FileUIPart[], messageId?: string) {
    setTurnSaved(false);
    return chat.sendMessage({
      files, text: text || undefined, messageId, metadata: { sentAt: new Date().toISOString() },
    }, { body: { model, pydanticAiEntryId: history.data?.headId } });
  }
  function regenerateReply(model: string, questionId: string) {
    beforeRegeneration.current = chat.messages;
    setTurnSaved(false);
    return chat.regenerate({ messageId: questionId, body: { model, pydanticAiEntryId: history.data?.headId } });
  }
  return { chat, history, sendQuestion, regenerateReply, turnSaved };
}
