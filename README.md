# 节奏训练

哪里不会练哪里，面向音乐自学者的节奏训练工具：看谱击拍、听音写谱，也可以通过单键节奏游戏练习。自由调整速度，把难点单独拿出来反复练，再根据反馈检查自己的节奏偏差。

内置预设题库，支持随机出题、自定义谱面和 AI 辅助生成练习。基础练习无需配置模型；使用 AI 助手时再连接模型服务。

[快速开始](#快速开始) · [界面预览](#界面预览) · [核心功能](#核心功能) · [开发与扩展](#开发与扩展)

## 界面预览

### 看谱击拍

试听谱面，按空格键击拍。练习结束后查看逐拍反馈，调整 BPM 或从指定符号开始，再练一次。

![击拍结束后的逐拍反馈与本次结果](demo/images/tapping.png)

### AI 助手

输入要求或上传乐谱图片，让 AI 助手讲解节奏、生成题目，并结合当前题目和练习表现继续交流。

![助手根据上传的谱面生成可试听、可练习的节奏题目](demo/images/assistant.png)

### 节奏游戏

https://github.com/user-attachments/assets/bd288207-790d-483d-8f31-b5c5e8899ce2

### [更多预览内容](demo/README.md)

## 核心功能

| 功能           | 说明                                                                                                                 |
| -------------- | -------------------------------------------------------------------------------------------------------------------- |
| 看谱击拍       | 可调整速度和起点，练习结束后显示整体准确度和每一拍的偏差。                                                           |
| 节奏听写       | 支持谱面输入、答案回放、逐小节重听与验证。                                                                           |
| 选题与 AI 助手 | 支持预设题目，随机题、AI 生成的题目和自编题均可编辑和保存。                                                          |
| 单键节奏游戏   | [《冰与火之舞》](https://store.steampowered.com/app/977950/A_Dance_of_Fire_and_Ice/)。支持观看示范、调速和调整范围。 |
| 练习记录       | 按时间和练习模式统计次数、天数和变化趋势，保留每道题的历次结果。                                                     |

## 快速开始

### Docker 启动

```sh
git clone https://github.com/Emmet-Ray/a-rhythm-trainer.git
cd a-rhythm-trainer
cp .env.example .env
docker compose up -d --build
```

打开 <http://localhost:8080> 即可使用。

### 热加载模式

```sh
docker compose -f compose.dev.yaml up --build --watch
```

打开 <http://localhost:8081> 即可使用。

### 配置 AI 助手（可选）

在「设置 → 模型服务」中配置模型。目前支持 DeepSeek API Key 和 ChatGPT 订阅授权。

## 开发与扩展

### 制作自己的游戏关卡

把乐谱图片、PDF 或 MIDI 交给 Codex 等编程助手，使用仓库里的[关卡制作技能](.agents/skills/create-rhythm-level/SKILL.md)制作关卡。

### 开发文档

[前端开发与部署](frontend/README.md) · [后端运行与维护](backend/README.md) · [架构说明](docs/ARCHITECTURE.md) · [预设题库编辑与发布](content/README.md)

## 技术栈

前端使用 React、TypeScript 和 Vite；谱面由 VexFlow 渲染，音频由 Web Audio API 调度，节奏游戏使用 Phaser 4。后端使用 FastAPI 和 SQLite，AI 助手通过 Pydantic AI 接入模型，支持 Docker 部署。

## TODO

### 新增功能

- [ ] AI 节奏助手
  - [x] AI对话助手，支持生成击拍练习、听写练习并开始练习
  - [x] 编辑保存 AI 生成的题目
  - [x] 页面上下文：练习与编辑、题目目录、生成设置、练习记录和设置页
  - [x] 会话持久化
  - [x] 模型切换与认证
  - [x] 图片输入
  - [ ] 搜索功能
- [ ] 自定义练习题目：支持文件导入
- [ ] 支持输入与音频输出延迟校准

### 功能改进

- [ ] 支持更多拍号与节奏记谱方式
  - [x] 4/4, 2/4, 3/4
- [ ] 节奏游戏
  - 支持选择不同的声部作为练习（目前默认是选择主旋律声部）
- [ ] 调整预设题目的内容安排
- [ ] 练习记录
  - [ ] 同一道题目的练习记录图表
- [ ] 声音设置与反馈
  - [x] 练习与节拍器音色选择，切换时自动试听
  - [x] 击拍声音自然衰减，连续敲击支持有限尾音重叠
  - [ ] 节拍器音量调节
  - [ ] 节拍器重音设置

### 界面与交互

- [ ] 检查UI/UX一致性
- [ ] 为预设题目提供不同视图（目前都是文字）

### 文档与演示

## 致谢

- [GeneralUser GS](https://github.com/mrbumpy409/GeneralUser-GS) 音色库（GeneralUser GS License v2.0）
- [claude pxl](https://github.com/crsolver/claude-pxl) 像素美术工具与技能（MIT）

## 许可

项目代码采用 [MIT License](LICENSE)。第三方音源、字体等资源保留各自许可，详见对应资源目录中的许可文件。
