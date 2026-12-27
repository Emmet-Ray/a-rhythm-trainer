# 后端运行与维护

后端面向本地单人实例，题库与练习记录共用一个 SQLite 数据库，助手会话使用独立的 SQLite 文件。模块与业务规则见 [架构说明](../docs/ARCHITECTURE.md)。

## 本地运行

从仓库根目录执行：

```sh
cd backend
uv sync --locked
uv run --locked uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Python 版本与依赖以 [pyproject.toml](pyproject.toml)、`uv.lock` 为准。
启动自动创建或升级数据库，不要求模型配置。需要环境文件时显式使用 `uv run --locked --env-file .env ...`。
模型连接通过「设置 → 模型服务」管理，更新即时生效；助手内选择本次会话使用的模型。
ChatGPT 订阅授权要求从本机 HTTP loopback 来源打开网站，授权回调由前端代理转发到后端。登录流程在当前后端进程内有效 10 分钟，中途重启需重新发起登录。完成授权的账号和凭证持久化到连接文件。

| 环境变量 | 默认值与用途 |
| --- | --- |
| `DATABASE_URL` | `sqlite:///./data/rhythm_trainer.db`；相对启动目录的 SQLite 文件 |
| `AI_SESSIONS_DIR` | `data/assistant-sessions`；助手会话目录 |
| `AI_CONNECTIONS_FILE` | 会话目录的父目录下 `model-connections.json`；模型连接与凭证 |
| `ALLOWED_ORIGINS` | 浏览器来源白名单，完整地址以逗号分隔；默认 localhost/127.0.0.1 的 5173、8000、8080 端口 |

非空 `ALLOWED_ORIGINS` 优先于兼容配置 `AI_ALLOWED_ORIGINS`，详见 [settings.py](settings.py)。
只启动一个 worker，会话目录的排他锁会拒绝第二个后端进程。独立实例应各用一份连接文件，避免同时轮换同一账号的刷新令牌。

Docker 热加载联调见[Docker 开发模式](../frontend/README.md#docker-开发模式)，开发配置使用独立数据卷。

## 数据与备份

Docker 将数据库、会话和连接配置保存在 `backend-data` 卷的 `/var/lib/rhythm-trainer`；预设题库由独立 `content/` 目录提供。

备份时停止后端，复制 SQLite、会话目录和连接配置；自定义数据路径须分别备份。连接文件包含凭证，会话可能包含图片、工具结果和页面快照。
恢复时放回相同配置路径，再启动兼容版本。更新容器应保留数据卷；`docker compose down -v` 会删除该卷。
浏览器外观与精度偏好、未保存草稿不包含在后端备份中。

题库与练习记录数据库升级前会为已有版本创建同目录 `数据库文件名.before-版本号.bak`，不覆盖已有备份，实现见 [db/initialize.py](db/initialize.py)。
历史迁移保留；旧账号清理等迁移无法完整降级恢复，回退需使用对应备份。升级后刷新前端，避免旧页面继续使用旧保存协议。

助手会话保存在 `AI_SESSIONS_DIR/conversations.sqlite3`。恢复时请停服并整体替换会话目录。当前版本只读取 SQLite，不会自动导入或删除旧 JSONL。仅有 JSONL 的备份需用对应的旧版后端读取。

助手通过 Pydantic AI 的 SQLite Store 在整轮成功后一起保存用户输入、工具结果和回复。重启时直接读取已保存历史，不重放模型请求。列表只显示已保存消息的会话。旧版逐轮状态和中断输入不再单独恢复，旧消息 ID 可能改变。升级前请备份会话目录。

升级模型 SDK 前备份会话目录，升级后验证旧会话能否恢复并继续对话。Pydantic AI 2.84.0 可以读取 2.54.0 写入的工具重试记录，反向读取可能失败。回退旧版时同时恢复升级前的会话备份。

## 接口与联调

运行后可访问 `/docs` 和 `/openapi.json`；路径、请求字段及参数约束以路由源码和生成的 API 说明为准。

| 接口族 | 源码入口 |
| --- | --- |
| 自定义题库 | [api/custom_exercises.py](api/custom_exercises.py) |
| 练习记录与本地数据管理 | [api/local_data.py](api/local_data.py) |
| 助手会话、消息与模型选择 | [api/assistant.py](api/assistant.py) |
| 模型连接与授权回调 | [api/model_connections.py](api/model_connections.py) |

题库、练习记录、助手和模型连接接口共用来源校验。请求携带 `Origin` 时必须只有一个值，格式合法且与白名单精确匹配。缺少 `Origin` 时，仅放行未标记为 `Sec-Fetch-Site: cross-site` 的 GET、HEAD、OPTIONS 请求。校验失败返回 403。授权回调不应用这项规则。

命令行和脚本调用写接口也要带上允许的来源，例如在默认开发环境下给 curl 添加 `-H 'Origin: http://localhost:5173'`。来源校验不验证用户身份，开放访问会共用实例数据和模型额度。

业务接口的请求参数未通过 FastAPI 校验时，统一返回 422 和 `{"detail":"请求参数格式错误。"}`，避免回显输入内容。接口主动返回的业务错误保留具体提示，例如时区无效。未单独处理的 SQLAlchemy 异常统一返回 503，隐藏 SQL 和数据库参数。

后端为 `/api/` 下的响应默认设置 `Cache-Control: no-store`，保留接口显式指定的缓存策略，见 [api/http_policy.py](api/http_policy.py)。`/auth/callback` 单独禁止缓存。代理透传这些响应头，代理自身生成的错误响应不经过后端。

记录首次创建重试会归并同题档案，尝试使用稳定 ID；已删除档案或尝试的更新返回 404，不自动重新创建。
迟到的首次创建可能在清空后建立档案；极端超时下不严格检测同一尝试的新旧更新顺序。题目创建响应丢失时先检查题库，避免重复新建。

## 助手会话契约

前端用 AI SDK 的 `DefaultChatTransport` 提交一条 `submit-message`，保留 `messages` 数组中的最后一条用户消息。会话 ID 与路径一致，图片使用内联 `file`，页面快照放在 `metadata.page_context`。服务端只接受用户文字和图片，正式历史由后端持有。前后端须配套更新并刷新旧页面。

新对话直接向 `POST /api/assistant/sessions/{id}/messages` 发送首轮消息。前端用 Chat 生成的 ID，提交 `modelSelection` 和空的 `pydanticAiEntryId`。首轮保存后才会出现在历史中。后续消息只带版本和本轮输入，模型从会话读取。切换已有会话的模型时，`PUT /api/assistant/sessions/{id}/model` 仅返回该会话的 `model_selection`。新会话使用浏览器内上次明确选中的可用模型。首次使用或偏好失效时需手动选择。

会话手动名称保存在会话数据库中，后续消息和重启恢复不会覆盖；名称去除首尾空白后为 1–60 个字符。
恢复会话时只校验历史模型选择的数据格式。移除服务商后仍可读取会话，继续发送前需重新选择可用模型。新会话不会自动切换到其他服务。
模型服务从一次配置快照中取得所选模型的凭证和图片能力。API Key 客户端按轮释放。并发的 ChatGPT 目录查询和对话共用同一连接的 Provider，最后一个请求结束后释放。生成工具只返回练习，不直接修改编辑器或题库。
每轮 Agent 运行限时 120 秒，最多 10 次模型请求和 8 次成功的工具调用。参数校验失败后请求模型修正会消耗请求额度，下一轮重新计数。

`GET /api/model-connections` 以服务 ID 为键返回本地连接和目录。打开选择器不请求供应商。保存 API Key 时先验证目录，ChatGPT 授权后单独获取该账号的目录。目录失败时已完成的授权仍然有效，可在「设置 → 模型服务 → 管理」手动刷新单个服务（`POST /api/model-connections/{provider}/models`）。刷新失败保留上次成功的目录。

API Key 通过 `PUT` 或 `DELETE /api/model-connections/{provider}/key` 管理，只接受已注册的 API Key 服务。ChatGPT 使用单独的授权流程，回调后返回设置页并携带服务 ID 和授权结果。公开配置不包含密钥或令牌。

[VercelAIAdapter](https://pydantic.dev/docs/ai/integrations/ui/vercel-ai/) 从 `SqliteConversationStore` 加载历史、运行 Agent 并发送 SSE。正常完成后，浏览器保留 `data-conversation-saved` 的最后一个 `entry_ids` 元素。打开会话时从快照的 `head_id` 取同一版本标识，下一次请求作为 `pydanticAiEntryId` 提交。不能把它与消息 ID 混用。

同一会话一次只接受一轮。生成期间再次发送、改名、切换模型或删除均返回 409。已保存卡片仍可标记为看过答案。提交旧版本返回 409，携带版本提交到已删除会话返回 404。每次发送使用新的用户消息 ID，客户端不自动重发。

停止、出错或缺少保存确认时，浏览器查询一次正式历史。如果本轮未保存，移除临时回复和卡片，将文字、图片放回输入框。无法核实时等待手动同步。未保存的草稿只在当前页面内保留。练习卡片可以提前使用，卡片状态和练习活动确认等到整轮保存后再提交。供应商推理内容保留在模型历史，UI 不展示。

本次 `page_context` 省略或为 null 表示当前未知，不继承历史快照；模型输入区分 current 与 historical。
快照是只读信息，不授权工具修改页面。听写的生成工具历史可能含标准答案，因此快照裁剪之外仍需模型遵守保密规则。

图片随消息持久化，类型、数量、大小及像素限制见 [assistant/sessions/messages.py](assistant/sessions/messages.py) 和 [请求校验](api/assistant_ui.py)。
模型图片能力取自供应商目录，明确不支持时禁止含图请求；缺失能力信息时允许尝试，目录实现见 [assistant/models/service.py](assistant/models/service.py)。
工具参数和输出校验失败时，Pydantic AI 按默认次数让模型纠错。单次模型请求使用 SDK 默认超时和重试策略，响应流中断后不自动重放已开始的回答。整轮超时、调用次数和错误处理见 [助手流](api/assistant_ui.py)、[assistant/models/errors.py](assistant/models/errors.py)。

## 开发与测试

在 `backend/` 执行 `uv run --locked --no-env-file pytest`。
测试使用临时数据库、会话目录和模拟上游，不读取日常数据或调用真实模型。浏览器联调见 [前端说明](../frontend/README.md#浏览器回归)。
表结构修改新增 Alembic 迁移并验证升级；模型或协议变化验证中断恢复与历史兼容。真实模型效果需要单独试用。
