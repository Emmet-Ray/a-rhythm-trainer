import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
  assistantModels, fetchAssistantModels, modelErrorHint, modelServices, ModelSettingsError, saveDeepSeekKey, type ModelService,
} from "../api/assistantModels";
import { AsyncStatus } from "../ui/AsyncStatus";
import { useConfirm } from "../ui/confirmation";
import { Modal } from "../ui/Modal";
import { SuccessToast } from "../ui/SuccessToast";

export default function ModelServiceSettings() {
  const { data, isPending, isError, refetch } = useQuery(assistantModels);
  const client = useQueryClient();
  const confirm = useConfirm();
  const [active, setActive] = useState<ModelService | null>(null);
  const key = useRef<HTMLInputElement>(null);
  const update = useMutation({
    // Mutation 缓存只记录操作类型，密钥仅从表单读取。
    mutationFn: (action: "save" | "clear" | "refresh") => action === "refresh"
      ? fetchAssistantModels(true)
      : saveDeepSeekKey(action === "save" ? key.current!.value.trim() : null),
    async onSuccess(result, action) {
      await client.cancelQueries({ queryKey: assistantModels.queryKey });
      client.setQueryData(assistantModels.queryKey, result);
      if (action !== "refresh") setActive(null);
    },
  });
  const busy = update.isPending;
  const deepSeek = active?.id === "deepseek";
  const status = active && data?.providers[active.id];

  async function removeKey() {
    if (await confirm({
      title: "移除 API Key",
      description: "将清除 .env 中的 DeepSeek 密钥。如果设置了环境变量，将恢复使用环境变量。",
      confirmLabel: "移除",
      danger: true,
    })) update.mutate("clear");
  }

  return <section className="settings-section" aria-labelledby="model-service-heading">
    <h2 id="model-service-heading">模型服务</h2>
    {isPending && <AsyncStatus pending initial label="正在读取模型配置…" />}
    {isError && <p role="alert">无法读取模型配置 <button onClick={() => void refetch()}>重试</button></p>}
    {data && modelServices.map(service => {
      const configured = data.providers[service.id];
      const apiKey = service.id === "deepseek";
      const action = configured ? "管理" : apiKey ? "配置" : "查看说明";
      return <div className="model-service-row" key={service.id}>
        <div className="model-service-summary">
          <h3>{service.name} <span>{apiKey ? "API Key" : "订阅授权"}</span></h3>
          <p>{apiKey ? (configured ? "已配置" : "未配置") : (configured ? "已读取 Codex 登录信息" : "未登录 Codex")}
            {configured && configured !== "ready" && " · 模型列表读取失败"}</p>
        </div>
        <button aria-label={`${action} ${service.name}`} disabled={busy}
          onClick={() => { update.reset(); setActive(service); }}>{action}</button>
      </div>;
    })}
    {active && data && <Modal title={active.name} closeLabel="关闭模型服务管理" busy={busy} onClose={() => setActive(null)}>
      {close => <>
        {deepSeek && <form className="model-connection-form" onSubmit={event => {
          event.preventDefault();
          update.mutate("save");
        }}>
          <input ref={key} data-dialog-autofocus aria-label="DeepSeek API Key"
            autoComplete="new-password" type="password" required maxLength={512} disabled={busy}
            placeholder={status ? "输入新的 API Key" : "输入 API Key"} onChange={() => update.reset()} />
          <div className="app-dialog-footer">
            <button type="button" disabled={busy} onClick={close}>取消</button>
            <button className="app-dialog-primary" type="submit" disabled={busy}>
              {busy && update.variables === "save" ? "正在验证…" : "保存"}
            </button>
          </div>
        </form>}
        {!deepSeek && !status && <p className="settings-description">请先登录本机 Codex CLI，再重启后端。</p>}
        {status && <div className="model-service-dialog-secondary">
          {status === "ready" && <span role="status">
            {update.isSuccess && update.variables === "refresh" && "已刷新 · "}
            {data.models.filter(item => item.id.startsWith(active.id + ":")).length} 个模型
          </span>}
          <button type="button" disabled={busy} onClick={() => update.mutate("refresh")}>
            {busy && update.variables === "refresh" ? "正在刷新…" : "刷新模型列表"}
          </button>
          {deepSeek && data.deepSeekKeySource === "file" &&
            <button type="button" className="danger" disabled={busy} onClick={removeKey}>移除 API Key</button>}
        </div>}
        {update.isError && <p role="alert" className="settings-message">
          {update.error instanceof ModelSettingsError ? update.error.message
            : update.variables === "refresh" ? "无法刷新模型列表，请稍后重试。" : ModelSettingsError.unconfirmed}
        </p>}
        {!update.isError && status && status !== "ready" &&
          <p role="alert" className="settings-message">
            {modelErrorHint(status, active.id) ?? "模型列表读取失败，请检查凭证或网络后刷新。"}
          </p>}
      </>}
    </Modal>}
    {update.isSuccess && update.variables !== "refresh" &&
      <SuccessToast message={update.variables === "save" ? "API Key 已保存" : "API Key 已移除"} />}
  </section>;
}
