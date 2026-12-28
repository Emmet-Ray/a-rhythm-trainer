# 后端运行与维护

后端面向本地单人实例，题库与练习记录共用一个 SQLite 数据库。模块与业务规则见 [架构说明](../docs/ARCHITECTURE.md)。

## 本地运行

从仓库根目录执行：

```sh
cd backend
uv sync --locked
uv run --locked uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Python 版本与依赖以 [pyproject.toml](pyproject.toml)、`uv.lock` 为准。
启动自动创建或升级数据库。后端单独从仓库根目录的 `.env` 读取 DeepSeek 密钥，其他配置使用进程环境变量。

| 环境变量 | 默认值与用途 |
| --- | --- |
| `DEEPSEEK_API_KEY` | 可选，使用 DeepSeek API，也可以从设置页填写。 |
| `RHYTHM_ENV_FILE` | 可选，指定后端读取和更新 DeepSeek 密钥的文件。Docker 指向挂载的项目 `.env`，测试使用临时路径。 |
| `CODEX_HOME` | 可选，Codex CLI 登录文件所在目录，默认 `~/.codex`。 |
| `DATABASE_URL` | `sqlite:///./data/rhythm_trainer.db`；相对启动目录的 SQLite 文件 |
| `ALLOWED_ORIGINS` | 浏览器来源白名单，完整地址以逗号分隔；默认 localhost/127.0.0.1 的 5173、8000、8080 端口 |

非空 `ALLOWED_ORIGINS` 优先于兼容配置 `AI_ALLOWED_ORIGINS`，详见 [settings.py](settings.py)。

Docker 热加载联调见[Docker 开发模式](../frontend/README.md#docker-开发模式)，开发配置使用独立数据卷。

## 助手模型

首次打开助手或助手设置时，后端按供应商获取模型列表。成功结果缓存在后端进程内，刷新页面或新开标签页可复用，重启后端后首次访问会重新获取。「刷新模型列表」会重新请求所有已配置的供应商。列表响应的 `providers` 为每个已配置的供应商返回 `ready` 或错误码。获取失败时设置页显示原因，下次读取列表时重试。

列表包含模型 ID、显示名称、图片能力和上下文容量 `contextWindow`。容量优先取供应商目录，缺失时参考 Pydantic AI 的模型资料，无法确定时返回 `null`。Codex 只展示目录中标为 `list` 的模型。未配置模型时仍可查看历史和使用练习功能。若历史对话缺少模型 ID，或上次使用的模型不在列表里，继续对话前需手动选择模型。

模型列表由浏览器通过 TanStack Query 共享。后端复用已配置的 Provider，发送、重试或重新生成时，直接使用所选模型调用供应商，不请求模型列表。如果供应商拒绝了旧模型，可在「设置 → 模型服务」中点击「管理」刷新列表，切换模型后手动重试。

- **DeepSeek** 在「设置 → 模型服务」保存或替换密钥时，后端先用新密钥请求模型列表。取得至少一个可选模型后，才写入项目根目录 `.env` 的 `DEEPSEEK_API_KEY`，切换连接并缓存这次取得的列表。验证失败时保留原密钥和原列表。列表验证不发起推理，无法保证账户余额或某个模型的调用权限。清除只将该项置空。文件中没有密钥时，后端使用进程环境变量中的值。浏览器只收到来源和状态。手动修改文件后需重启后端。
- **ChatGPT 订阅** 使用 Pydantic AI 的 `OpenAICodexProvider`。先用 `codex login` 登录，确认 CLI 将登录信息保存在 `$CODEX_HOME/auth.json`。仅存于系统钥匙串的登录信息无法读取。Provider 只读文件，刷新后的凭证仅在内存中有效。若授权失效，请重新登录并重启后端，Docker 需重建容器以挂载更新后的文件。

Docker 开发和生产配置都将仓库根目录的 `.env` 单文件读写挂载到后端。同一工作区的容器共享该文件，Compose 不再把宿主机的 `DEEPSEEK_API_KEY` 复制进容器。首次运行请按[快速开始](../README.md#快速开始)创建文件。密钥为明文，限制文件访问权限，并确保后端用户（容器内 UID 10001）可读写。Docker 单文件挂载采用原地写回，避免同时从其他进程编辑。若编辑器替换了文件，请重建后端容器以重新挂载。

Docker 默认不共享 Codex 凭证。要启用 ChatGPT 订阅，在仓库根目录的 `.env` 中设置 `CODEX_AUTH_FILE`，例如 `CODEX_AUTH_FILE=${HOME}/.codex/auth.json`。开发和生产都使用[常规启动命令](../README.md#快速开始)，只向后端只读挂载该文件。留空时挂载 `/dev/null`，无需安装 Codex CLI。指定的文件不存在时，Docker 会拒绝启动后端，请检查路径或清空该项。

## 数据与备份

Docker 将数据库保存在 `backend-data` 卷的 `/var/lib/rhythm-trainer`；预设题库由独立 `content/` 目录提供。

节奏助手使用 Pydantic AI Harness 的独立 SQLite 会话库，将 `DATABASE_URL` 对应文件的扩展名替换为 `.conversations.db`，默认路径为 `data/rhythm_trainer.conversations.db`。Harness 在首次访问时维护自己的表，题库与记录仍由 Alembic 管理。

备份时停止后端，同时复制主库和会话库，如有对应的 `-wal` 文件也一并复制。若保留了旧版助手数据，请单独保管会话目录和含凭证的连接文件。当前版本不会读取或迁移这些文件。
恢复时放回相同配置路径，再启动兼容版本。更新容器应保留数据卷；`docker compose down -v` 会删除该卷。
浏览器中的外观与精度偏好、未保存草稿不包含在后端备份中。

题库与练习记录数据库升级前会为已有版本创建同目录 `数据库文件名.before-版本号.bak`，不覆盖已有备份，实现见 [db/initialize.py](db/initialize.py)。
历史迁移保留；旧账号清理等迁移无法完整降级恢复，回退需使用对应备份。升级后刷新前端，避免旧页面继续使用旧保存协议。

## 接口与联调

运行后可访问 `/docs` 和 `/openapi.json`；路径、请求字段及参数约束以路由源码和生成的 API 说明为准。

| 接口族 | 源码入口 |
| --- | --- |
| 节奏助手 | [模型配置](assistant/models.py)、[出题与练习查询工具](assistant/agent.py)、[流式对话与会话管理](api/assistant.py) |
| 自定义题库 | [api/custom_exercises.py](api/custom_exercises.py) |
| 练习记录与本地数据管理 | [api/local_data.py](api/local_data.py) |

`POST /api/assistant/chat` 使用 Vercel AI SDK 7 的消息和流式响应格式。浏览器只提交当前提问和所选模型等请求参数。`model` 使用 `provider:model_name` 格式。后端检查格式和提供商配置，未配置的提供商返回 503（`model_not_configured`）。模型是否可用由供应商在推理时判定。首轮请求使用 `id: "new"`，后端由 Pydantic AI 分配正式 ID，并通过 `data-conversation-saved` 事件返回。追问使用正式 ID，指定不存在的会话会返回 404。Pydantic AI 适配器从会话库加载历史并将上下文发给所选模型。切换供应商也会把当前会话历史发给新供应商，包括谱图和工具结果。回复成功后整轮保存，失败或中途停止的轮次不写入历史。请求格式错误返回 422。请勿提交敏感信息。

密钥验证失败通过 HTTP 400 的 `detail.code` 返回错误码，聊天中的模型异常通过流式 `error` 事件的 `errorText` 返回同一套错误码。前端按错误码显示处理建议，未知错误使用通用提示，均不展示上游异常原文。收到保存确认后以已保存为准。模型明确报错时可以手动重试。遇到断线、网关超时或流提前结束且未收到保存确认时，请刷新页面核对历史，避免重复提交。

成功回复通过 `message-metadata` 返回 `usage.inputTokens` 和 `usage.outputTokens`。用量按本轮所有模型请求汇总，包括每次请求携带的上下文、工具调用和纠错。输入已含缓存命中量 `cachedInputTokens`，输出已含推理用量 `reasoningTokens`。任一请求缺少缓存统计时省略缓存明细。历史只在该轮最后一条助手消息上提供同样的用量。模型未报告用量时省略 `usage`。

`contextTokens` 取最后一次模型请求的输入和输出之和，用于估算回复后的上下文占用，避免重复计算多次请求携带的同一段历史。最后一次请求缺少输入统计时省略此字段。

浏览器支持一次选择多张 PNG、JPEG、WebP 或 GIF 谱图，限制单张原图 6 MiB、每轮合计 24 MiB、最长边 8192 像素。每张图通过 SDK 的 `file` 消息部分以内联 data URL 发送。生产环境 Nginx 限制整个聊天请求体为 34 MiB。后端由适配器解析消息并忽略外部文件链接，不重复执行浏览器的选图检查。模型默认按图片顺序合成一道击拍练习。浏览器只允许选择目录中明确支持图片的模型发送或重试谱图、继续含图对话。直接调用聊天接口的客户端也需自行检查所选模型的图片能力，后端不会根据模型列表拦截或移除图片。原图会发给所选模型，成功后保存在本地会话库，后续对话也会携带图片历史。上传前请裁掉无关内容，练习前请核对谱面。

助手用 `create_rhythm_exercise` 工具生成击拍或听写练习。Pydantic AI 根据嵌套的谱面模型生成工具参数 Schema，结构或音乐规则校验失败时会将错误反馈给模型修正一次。再次失败时，本轮撤下出题工具，由模型根据最后一次校验结果简述问题并建议下一步。这次解释也计入本轮用量。回复完成后，用户可以沿用原图继续追问，下一轮恢复出题工具。工具成功后返回练习 ID、模式、题名和校验后的完整谱面。模型通过 `fromScoreImage` 逐题标记是否转写自本轮或历史谱图，省略时默认为否。卡片只使用成功结果。Vercel AI Adapter 随对话保存和恢复工具输入与结果，听写答案也在会话数据中。

用户询问表现或要求针对表现出题时，助手可调用 `get_practice_history` 读取当前会话的已保存练习。后端仅匹配本会话成功生成的 AI 题目 ID、模式和规范化谱面。未指定题目时按档案最近活动时间选择，指定题目无记录时返回空。每页最多 20 次原始尝试，第 1 页最新，页内从旧到新。未保存的练习不会出现在查询结果里。

助手的[回答规则](assistant/agent.py)要求保护听写答案。只有确认对应尝试已完成或已查看答案，且用户要求讲解时，才可在回复中透露标准答案。模型仍能看到出题工具返回的完整谱面。

查询结果包含逐拍判定或听写作答等原始数据，发送给模型并随成功对话保存。查询工具设为 `redacted`，浏览器能收到调用参数和执行状态，工具结果和错误详情用占位符替代。对话中显示查询状态和助手给出的分析。删除练习档案不会清除对话中已保存的查询结果。

`GET /api/assistant/conversations` 按创建时间倒序返回会话摘要。首轮成功保存后，标题取首次提问合并空白后的前 40 个字符，纯图片提问使用“谱图击拍练习”。创建时间以首轮请求开始时间为准，存入 Harness 会话的 `metadata.created_at`。追问不修改标题或创建时间。

`GET /api/assistant/conversations/{conversation_id}` 返回当前历史和最后一条存储记录的 ID，不存在时返回 404。后续提问通过 `pydanticAiEntryId` 携带读取或上次保存时的记录 ID。如果另一个标签页已续写对话，适配器会拒绝过期请求，刷新页面后再提问。

`PATCH /api/assistant/conversations/{conversation_id}` 仅修改 `title`，去除首尾空白后须为 1 至 40 个字符。修改成功返回 204，会话不存在时返回 404。改名保留原有创建时间和历史版本。

`DELETE /api/assistant/conversations/{conversation_id}` 删除指定会话。删除成功或会话已不存在均返回 204。已删除的会话无法通过追问重新创建。

聊天、题库和练习记录接口共用来源校验。请求携带 `Origin` 时必须只有一个值，格式合法且与白名单精确匹配。缺少 `Origin` 时，仅放行未标记为 `Sec-Fetch-Site: cross-site` 的 GET、HEAD、OPTIONS 请求。校验失败返回 403。

命令行和脚本调用写接口也要带上允许的来源，例如在默认开发环境下给 curl 添加 `-H 'Origin: http://localhost:5173'`。来源校验不验证用户身份，开放访问会共用实例数据，也会消耗配置的模型额度。

业务接口的请求参数未通过 FastAPI 校验时，统一返回 422 和 `{"detail":"请求参数格式错误。"}`，避免回显输入内容。接口主动返回的业务错误保留具体提示，例如时区无效。未单独处理的 SQLAlchemy 异常统一返回 503，隐藏 SQL 和数据库参数。

后端为 `/api/` 下的响应默认设置 `Cache-Control: no-store`，保留接口显式指定的缓存策略，见 [api/http_policy.py](api/http_policy.py)。代理透传这些响应头，代理自身生成的错误响应不经过后端。

练习档案按 `mode` 校验击拍或听写数据。追加和更新尝试沿用档案的模式和谱面，未知字段、跨模式字段或不符合[记录规则](../docs/ARCHITECTURE.md#题目记录与保存)的写入返回 422。重复提交相同的已完成听写结果仍然成功。

按题目查询进度使用 `POST /api/local-data/records/progress`，每批最多 50 题，按输入顺序返回档案摘要或 `null`。明细通过 `GET /api/local-data/records/{record_id}` 分页读取。

历史查询按击拍完成时间或听写开始时间筛选和排序。读取尝试时只返回对应模式定义的字段，忽略额外字段，保留数据库原文。已保存的尝试无法通过模型校验时，详情接口返回 500，助手报告读取失败。

记录首次创建重试会归并同题档案，尝试使用稳定 ID；已删除档案或尝试的更新返回 404，不自动重新创建。
迟到的首次创建可能在清空后建立档案；极端超时下不严格检测同一尝试的新旧更新顺序。题目创建响应丢失时先检查题库，避免重复新建。

## 开发与测试

在 `backend/` 执行 `uv run --locked --no-env-file pytest`。
测试使用临时数据库，不读取日常数据。浏览器联调见 [前端说明](../frontend/README.md#浏览器回归)。
调整助手提示词时，可用[行为评估用例](tests/assistant-evals.md)检查真实模型的回复和工具选择。
表结构修改新增 Alembic 迁移并验证升级。
