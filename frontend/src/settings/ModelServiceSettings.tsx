import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useConfirm } from "../ui/confirmation";
import { Modal } from "../ui/Modal";
import { AsyncStatus } from "../ui/AsyncStatus";
import { useEffect, useState } from "react";
import { ActionError } from "../ui/ActionError";
import { SuccessToast } from "../ui/SuccessToast";
import {
  authorize, refreshModels, connectionsOptions, disconnect, removeApiKey, saveApiKey,
  type Connection, type Connections,
} from "../api/modelConnections";

function connectionStatus(service: Connection) {
  if (service.needs_authorization) return "凭证已失效";
  if (service.auth === "api_key") return service.configured ? "已配置" : "未配置";
  if (!service.configured) return "未授权";
  return service.account ? `已授权 · ${service.account}` : "已授权";
}

function connectionAction(service: Connection) {
  if (service.needs_authorization) return service.auth === "api_key" ? "更新凭证" : "重新授权";
  if (service.configured) return "管理";
  return service.auth === "api_key" ? "配置" : "授权";
}

export default function ModelServiceSettings() {
  const confirm = useConfirm();
  const { data, error: loadError, isFetching, refetch } = useQuery(connectionsOptions);
  const [managing, setManaging] = useState<string | null>(null);
  const active = managing ? data?.[managing] : undefined;
  const [key, setKey] = useState("");
  const client = useQueryClient();
  function finish() { setManaging(null); setKey(""); }
  const [notice, setNotice] = useState<string | null>(null);
  const [callback] = useState(() => new URLSearchParams(window.location.search));
  const authorizedService = data?.[callback.get("provider") ?? ""];
  const authorization = authorizedService?.auth === "oauth" && callback.get("authorization");
  const authNotice = authorization === "success" ? `${authorizedService?.name} 已授权` : "已取消授权";
  const feedback = notice ?? (authorization === "catalog-error" ? "" : authorization ? authNotice : "");
  useEffect(() => {
    if (!authorization) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("authorization");
    url.searchParams.delete("provider");
    window.history.replaceState(window.history.state, "", url);
  }, [authorization]);
  const mutation = useMutation({
    gcTime: 0,
    mutationFn: (action: () => Promise<void>) => action(),
    onMutate: () => setNotice(""),
    onError: () => client.invalidateQueries({ queryKey: connectionsOptions.queryKey }),
  });
  const { mutate: run, isPending: busy } = mutation;
  const error = mutation.error?.message;
  function updated(value: Connections, message: string) {
    void client.cancelQueries({ queryKey: connectionsOptions.queryKey });
    client.setQueryData(connectionsOptions.queryKey, value);
    finish();
    setNotice(message);
  }
  async function remove(id: string, service: Connection) {
    const apiKey = service.auth === "api_key";
    const confirmed = await confirm({
      title: apiKey ? "移除 API Key" : `移除 ${service.name} 授权`,
      description: apiKey ? "使用前需重新配置。" : "使用前需重新授权。",
      confirmLabel: "移除",
      danger: true,
    });
    if (!confirmed) return;
    run(async () => {
      if (apiKey) updated(await removeApiKey(id), "API Key 已移除");
      else {
        const result = await disconnect(id);
        updated(result.connections, result.message);
      }
    });
  }

  return <section className="settings-section model-service-settings" aria-labelledby="model-service-heading">
    <h2 id="model-service-heading">模型服务</h2>
    {!data ? <><AsyncStatus pending={isFetching} label="正在读取模型配置…" />
      {loadError && <p>无法读取模型配置 <button onClick={() => void refetch()}>重试</button></p>}</> : <>
      {Object.entries(data).map(([id, service]) => (
        <div className="model-service-row" key={id}>
          <div className="model-service-summary">
            <h3>{service.name} <span>{service.auth === "api_key" ? "API Key" : "订阅授权"}</span></h3>
            <p>{connectionStatus(service)}</p>
          </div>
          <button disabled={busy} aria-label={`${service.configured ? "管理" : "配置"} ${service.name}`}
            onClick={() => { setManaging(id); setKey(""); mutation.reset(); }}>
            {connectionAction(service)}
          </button>
        </div>
      ))}
    </>}
    {managing && active && <Modal title={active.name} closeLabel="关闭模型服务管理" busy={busy} onClose={finish}>
      {close => <>
        {active.auth === "api_key" && (
          <form className="model-connection-form" onSubmit={event => {
            event.preventDefault();
            run(async () => updated(await saveApiKey(managing, key), "API Key 已验证并保存"));
          }}>
            <label htmlFor="model-api-key">{active.configured ? "更新 API Key" : "API Key"}</label>
            <input data-dialog-autofocus id="model-api-key" type="password" autoComplete="new-password"
              value={key} onChange={e => setKey(e.target.value)} placeholder={`输入 ${active.name} API Key`} disabled={busy} />
            <div className="app-dialog-footer">
              <button type="button" disabled={busy} onClick={close}>取消</button>
              <button className="app-dialog-primary" disabled={busy || !key.trim()} type="submit">{busy ? "验证中…" : "保存"}</button>
            </div>
          </form>
        )}
        {active.auth === "oauth" && <>
          <p className="model-service-account">{active.configured ? active.account || "已授权" : `使用 ${active.name} 账号授权`}</p>
          <div className="app-dialog-footer">
            <button type="button" disabled={busy} onClick={close}>取消</button>
            <button className="app-dialog-primary" disabled={busy}
              onClick={() => run(async () => window.location.assign(await authorize(managing)))}>
              {busy ? "正在连接…" : active.configured ? "重新授权" : `授权 ${active.name}`}
            </button>
          </div>
        </>}
        {active.configured && <div className="model-service-dialog-secondary">
          <button type="button" disabled={busy}
            onClick={() => run(async () => updated(await refreshModels(managing), "模型列表已刷新"))}>
            刷新模型列表
          </button>
          {active.usage_url && <a href={active.usage_url} target="_blank" rel="noreferrer">用量与应用权限 ↗</a>}
          <button className="danger" disabled={busy} onClick={() => void remove(managing, active)}>
            {active.auth === "api_key" ? "移除 API Key" : "移除授权"}
          </button>
        </div>}
        {error && <p className="assistant-error" role="alert">{error}</p>}
      </>}
    </Modal>}
    {authorization === "catalog-error" && notice === null && <ActionError message="已授权，但模型列表读取失败，请在管理中刷新模型列表。" />}
    {data && loadError && !managing && <ActionError message={loadError.message} />}
    {feedback && <SuccessToast key={feedback} message={feedback} />}
  </section>;
}
