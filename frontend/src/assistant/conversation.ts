import { Chat } from "@ai-sdk/react";
import { DefaultChatTransport, generateId, type FileUIPart } from "ai";
import { renameSession, AssistantApiError, assistantFetch, getSession, type AssistantMessage, type ChatSession, saveCardState, selectSessionModel, type CardState } from "../api/assistant";
import type { ModelSelection } from "../api/modelConnections";
import type { PageContext } from "./assistantContext";
import { queryClient } from "../query/queryClient";

export const historyKey = ["assistant-sessions"] as const;

type State = { draftSelection?: ModelSelection; initialized: boolean; session: Omit<ChatSession, "messages"> | null; acceptedInput?: AssistantMessage;
  restoring: boolean; busy: boolean; needsSync: boolean; expired: boolean; error: string; notice: string };
const preferenceKey = "rhythm:assistant-model:v1";
function modelPreference(): ModelSelection | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(preferenceKey) ?? "null");
    if (typeof value?.provider === "string" && typeof value.model === "string")
      return { provider: value.provider, model: value.model };
  } catch { /* 允许在禁用存储时手动选模。 */ }
}
function rememberModel(selection: ModelSelection) {
  try { localStorage.setItem(preferenceKey, JSON.stringify(selection)); } catch { /* 当前选择仍有效。 */ }
}
const initial = (): State => ({ draftSelection: modelPreference(), initialized: true, session: null, restoring: false, busy: false,
  needsSync: false, expired: false, error: "", notice: "" });
type Operation = { lifetime: AbortController; userMessageId?: string; stopped?: boolean; savedHead?: string };
export type SendResult = "accepted" | "rejected" | "unknown";

/** SDK 管理消息与流；这里仅协调服务端会话、运行互斥及中断后的核对。 */
export class AssistantConversation {
  private state = initial();
  private storageKey: string | null;
  constructor(identity?: string) {
    this.storageKey = identity ? `rhythm:assistant:v1:${identity}` : null;
    this.state.initialized = !identity;
  }
  private remember(id: string | null) {
    if (!this.storageKey) return;
    try { if (id) localStorage.setItem(this.storageKey, id); else localStorage.removeItem(this.storageKey); } catch { /* 后端历史仍可手动打开。 */ }
  }
  async restore() {
    if (this.operation || this.state.session) return;
    let id: string | null = null;
    try { if (this.storageKey) id = localStorage.getItem(this.storageKey); } catch { /* 浏览器存储不可用。 */ }
    if (id) await this.open(id);
    else this.update({ initialized: true });
  }
  async open(id: string): Promise<boolean> {
    if (this.state.restoring) return false;
    const interrupted = !!this.operation || this.state.needsSync;
    if (this.operation) {
      // 切换只停止旧请求；保留其可见内容，目标读取失败时仍可同步原会话。
      // 换一个 Chat 实例隔离旧流的迟到片段，避免写入目标对话。
      const messages = this.chat.messages;
      this.operation.lifetime.abort();
      void this.chat.stop();
      this.chat = this.createChat();
      this.chat.messages = messages;
    }
    const op = { lifetime: new AbortController() };
    this.operation = op;
    this.update({ busy: true, restoring: true, error: "", notice: "" });
    try {
      const session = await getSession(id, op.lifetime.signal);
      if (!this.current(op)) return false;
      this.chat = this.createChat();
      this.chat.messages = session.messages;
      this.remember(id);
      this.update({ session, expired: false, needsSync: false });
      return true;
    } catch (error) {
      if (this.current(op)) {
        // 暂时性网络失败不能遗忘会话，防止下一次刷新悄悄开始新对话。
        const missing = error instanceof AssistantApiError && error.status === 404;
        if (missing) this.remember(null);
        this.update({ error: error instanceof Error ? error.message : "恢复对话失败。", expired: !this.state.session, needsSync: interrupted && !!this.state.session });
      }
      return false;
    } finally {
      if (this.current(op)) { this.operation = null; this.update({ initialized: true, busy: false, restoring: false }); }
    }
  }
  async rename(id: string, title: string, signal: AbortSignal) {
    const saved = await renameSession(id, title, signal);
    if (this.state.session?.id === id) this.update({ session: { ...this.state.session, ...saved } });
    return saved;
  }
  async saveCard(exerciseId: string, value: CardState) {
    const id = this.state.session?.id;
    if (!id) return;
    try {
      const saved = await saveCardState(id, exerciseId, value, new AbortController().signal);
      if (this.state.session?.id === id) this.update({ session: { ...this.state.session,
        card_states: { ...this.state.session.card_states, [exerciseId]: saved } } });
    } catch {
      if (this.state.session?.id === id) this.update({ error: "练习卡片状态未能保存。" });
    }
  }
  private operation: Operation | null = null;
  private listeners = new Set<() => void>();
  chat = this.createChat();
  private createChat() {
    const chat = new Chat<AssistantMessage>({
      onData: part => {
        const op = this.operation;
        if (chat !== this.chat || !op?.userMessageId || part.type !== "data-conversation-saved") return;
        const data = part.data as { conversation_id?: unknown; entry_ids?: unknown };
        const ids = data?.entry_ids;
        if (data?.conversation_id !== this.state.session?.id || !Array.isArray(ids) || !ids.length
          || !ids.every(id => typeof id === "string" && id.length > 0))
          throw new Error("会话保存信息异常，请同步状态。");
        op.savedHead = ids.at(-1);
      },
      transport: new DefaultChatTransport({
        prepareSendMessagesRequest: ({ messages, trigger }) => {
          const session = this.state.session!;
          return { api: `/api/assistant/sessions/${encodeURIComponent(session.id)}/messages`,
            body: { id: session.id, trigger, messages: messages.slice(-1),
              modelSelection: session.head_id ? undefined : session.model_selection, pydanticAiEntryId: session.head_id } };
        },
        fetch: (url, options) => assistantFetch(String(url), options ?? {},
          options?.signal ?? this.operation!.lifetime.signal, 135_000),
      }),
    });
    return chat;
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private update(patch: Partial<State>) {
    // 快照只在恢复时提供消息；运行状态不再持有第二份消息列表。
    if (patch.session && "messages" in patch.session) {
      const { messages, ...session } = patch.session as ChatSession;
      patch = { ...patch, session, acceptedInput: messages.findLast(message => message.role === "user") };
    }
    this.state = { ...this.state, ...patch };
    this.listeners.forEach(listener => listener());
  }
  private current(op: Operation) { return this.operation === op && !op.lifetime.signal.aborted; }
  private async reconcile(op: Operation) {
    const id = this.state.session?.id;
    if (!id) return;
    let session: ChatSession;
    try {
      session = await getSession(id, op.lifetime.signal);
    } catch (error) {
      // 首轮失败时 SDK 从未创建记录。保留选择和草稿供下次发送。
      if (!(error instanceof AssistantApiError && error.status === 404 && this.state.session?.head_id === null)) throw error;
      session = { ...this.state.session, messages: [] };
    }
    if (!this.current(op)) return;
    if (session.head_id) {
      this.remember(id);
      void queryClient.invalidateQueries({ queryKey: historyKey });
    }
    this.chat.messages = session.messages;
    this.update({ session, needsSync: false, expired: false });
    if (!op.userMessageId) return;
    const saved = session.messages.some(m => m.role === "user" && m.id === op.userMessageId);
    if (saved) this.update({ error: "", notice: "回答已保存，已恢复完整记录。" });
    else if (op.stopped) this.update({ error: "", notice: "已停止，消息已放回输入框。" });
    else if (!this.state.error) this.update({ error: "本轮生成未完成，消息已放回输入框。" });
  }
  async selectModel(selection: ModelSelection): Promise<boolean> {
    if (this.operation || this.state.needsSync || this.state.expired) return false;
    const session = this.state.session;
    if (!session?.head_id) {
      rememberModel(selection);
      this.update({ draftSelection: selection, session: null, error: "", notice: "" });
      return true;
    }
    const op = { lifetime: new AbortController() };
    this.operation = op;
    this.update({ busy: true, error: "" });
    try {
      const saved = await selectSessionModel(session.id, selection, op.lifetime.signal);
      if (!this.current(op)) return false;
      this.update({ session: { ...this.state.session!, model_selection: saved.model_selection }, notice: "" });
      rememberModel(saved.model_selection);
      return true;
    } catch (error) {
      if (this.current(op)) this.update({ error: error instanceof Error ? error.message : "模型选择未能保存", needsSync: !(error instanceof AssistantApiError && error.status === 400) });
      return false;
    } finally {
      if (this.current(op)) { this.operation = null; this.update({ busy: false }); }
    }
  }
  private async finishSend(op: Operation) {
    const session = this.state.session;
    const messages = this.chat.messages;
    const input = messages.at(-2), reply = messages.at(-1);
    if (!op.savedHead || !session || input?.role !== "user" || input.id !== op.userMessageId ||
        reply?.role !== "assistant" || op.stopped || this.chat.error) {
      await this.reconcile(op);
      return;
    }
    // SDK 在提交后发出保存事件。保留流中的卡片和本地交互，只校准用户消息时间。
    const created_at = reply.metadata?.created_at ?? input.metadata?.created_at;
    const acceptedInput = { ...input, metadata: { ...input.metadata, created_at } };
    this.chat.messages = [...messages.slice(0, -2), acceptedInput, reply];
    this.remember(session.id);
    void queryClient.invalidateQueries({ queryKey: historyKey });
    this.update({ draftSelection: undefined, acceptedInput, session: { ...session, head_id: op.savedHead, updated_at: created_at } });
  }
  async send(text: string, context: PageContext | null, selection?: ModelSelection, images: FileUIPart[] = []): Promise<SendResult> {
    if (this.operation || this.state.needsSync || this.state.expired || (!text.trim() && !images.length)) return "rejected";
    const op: Operation = { lifetime: new AbortController(), userMessageId: generateId() };
    this.operation = op;
    const pageContext = structuredClone(context);
    this.update({ busy: true, error: "", notice: "" });
    try {
      if (!this.state.session?.head_id) {
        this.update({ session: { id: this.chat.id, head_id: null, model_selection: selection ?? this.state.draftSelection } });
      }
      const chat = this.chat;
      chat.clearError();
      await chat.sendMessage({ id: op.userMessageId, role: "user", parts: [...(text ? [{ type: "text" as const, text, state: "done" as const }] : []), ...images], metadata: { created_at: new Date().toISOString(), page_context: pageContext } });
      if (chat.error) throw chat.error;
    } catch (error) {
      if (this.current(op)) {
        if (op.stopped) this.update({ notice: "已请求停止，正在核对已保存的记录。" });
        else this.update({ error: error instanceof Error ? error.message : "助手请求失败。" });
        if (error instanceof AssistantApiError && error.status === 404) this.update({ expired: true });
      }
    } finally {
      if (this.current(op)) {
        try { await this.finishSend(op); }
        catch (error) {
          if (this.current(op)) this.update({ needsSync: true,
            expired: error instanceof AssistantApiError && error.status === 404,
            error: "无法确认后端会话状态，请同步状态或开始新对话，不要重复发送原问题。" });
        }
        if (this.current(op)) {
          this.operation = null;
          this.update({ busy: false });
        }
      }
    }
    if (op.lifetime.signal.aborted || this.state.needsSync) return "unknown";
    return this.chat.messages.some(message => message.id === op.userMessageId && message.role === "user") ? "accepted" : "rejected";
  }
  stop() { if (this.operation) this.operation.stopped = true; void this.chat.stop(); }
  async sync() {
    if (this.operation || !this.state.session || this.state.expired) return;
    const op = { lifetime: new AbortController() };
    this.operation = op;
    this.update({ busy: true, error: "", notice: "" });
    try { await this.reconcile(op); }
    catch (error) {
      if (this.current(op)) this.update({ needsSync: true,
        expired: error instanceof AssistantApiError && error.status === 404,
        error: error instanceof Error ? error.message : "同步失败。" });
    } finally {
      if (this.current(op)) { this.operation = null; this.update({ busy: false }); }
    }
  }
  reset(forget = true) {
    if (forget) this.remember(null);
    this.operation?.lifetime.abort(); this.operation = null;
    void this.chat.stop();
    this.chat = this.createChat();
    this.state = initial(); this.listeners.forEach(listener => listener());
  }
  dispose() { this.reset(false); }
}
