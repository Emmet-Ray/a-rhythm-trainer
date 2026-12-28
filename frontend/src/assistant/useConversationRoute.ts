import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useMatch, useNavigate } from "react-router";
import { conversationPath, conversationRoute } from "../navigation/usePageNavigation";

export function pendingPath(key: string) {
  return "/?pending=" + encodeURIComponent(key);
}

export type ConversationRoute = ReturnType<typeof useConversationRoute>;

export function useConversationRoute() {
  const { pathname, search } = useLocation();
  const routeId = useMatch(conversationRoute)?.params.conversationId;
  const active = pathname === "/" || !!routeId;
  const navigate = useNavigate();
  // 首轮只有本页的 Chat ID。保留对应关系，让后退也能找到已保存的对话。
  const [local, setLocal] = useState(() => new Map<string, string | undefined>());
  const [lastKey, setLastKey] = useState<string>();
  const pending = pathname === "/" ? new URLSearchParams(search).get("pending") : null;
  const keysById = useMemo(() => {
    const keys = new Map<string, string>();
    for (const [key, id] of local) if (id) keys.set(id, key);
    return keys;
  }, [local]);
  const keyFor = (id: string) => keysById.get(id) ?? id;
  const pendingKey = pending && local.has(pending) ? pending : undefined;
  const key = !active ? lastKey : routeId ? keyFor(routeId) : pendingKey;
  if (active && lastKey !== key) setLastKey(key);
  const conversationId = key && local.has(key) ? local.get(key) : key;
  const path = key && !conversationId ? pendingPath(key) : conversationPath(conversationId);

  function start(key: string) {
    setLocal(previous => new Map(previous).set(key, undefined));
    void navigate(pendingPath(key), { replace: true });
  }
  const onCreated = useCallback((key: string, id: string) => {
    setLocal(previous => new Map(previous).set(key, id));
  }, []);
  useEffect(() => {
    if (active && pending && (!key || conversationId)) void navigate(path, { replace: true });
  }, [active, pending, key, conversationId, navigate, path]);

  function forget(key: string) {
    setLocal(previous => {
      const next = new Map(previous);
      next.delete(key);
      return next;
    });
  }
  return { active, key, conversationId, path, keyFor, start, onCreated, forget };
}
