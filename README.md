# 智能客服（大模型 + RAG）

按 **`docs/v1.0.md`**：React 前端 + Node（Express）后端 + 本地 Ollama 对话模型。

后续版本说明：

| 版本 | 文档 | 内容概要 |
|------|------|----------|
| 2.0 | **`docs/v2.0.data-user-login.md`** | 模拟用户库、登录与鉴权 |
| 3.0 | **`docs/v3.0.streaming-markdown-ui.md`** | 流式对话、Markdown、SSE |
| 4.0 | **`docs/v4.0.chat-history.md`** | 按用户持久化多会话历史、侧栏 |
| 5.0 | **`docs/v5.0.ui-polish-and-message-actions.md`** | UI 与消息操作优化 |
| 6.0 | **`docs/v6.0.rag-local-public-private.md`** | RAG：公开知识库 + 用户私有知识库 |

请在**仓库根目录**执行 `npm run dev`，以便服务端正确解析 `data/` 路径（见 v2.0 文档）。

---

## 目录结构

```
customer-service-llm/
├── data/
│   ├── user/              # 模拟用户库（gitignore；首次访问 API 时可自动创建）
│   ├── history/           # 每用户对话历史 JSON（gitignore）
│   └── knowledge/         # RAG 知识库原文 + 本地生成的向量索引
│       ├── public/        # 全员可见（.md / .txt）
│       ├── private/       # 按 user_<手机号> 分目录，仅该用户检索
│       └── .index/        # `npm run rag:index` 生成（gitignore）
├── docs/                  # 方案与版本说明
├── server/                # Express API（Ollama、鉴权、历史、RAG）
├── web/                   # Vite + React
├── package.json           # workspaces：一键 dev、rag:index
└── README.md
```

---

## 前置条件

1. 安装 [Ollama](https://ollama.com/) 并保证本机可执行 `ollama serve`（默认 `http://127.0.0.1:11434`）。

2. **对话模型**（生成回答），例如：

   ```bash
   ollama pull qwen2.5:0.5b
   ```

3. **嵌入模型**（把文字变成向量，供 RAG 建索引与在线检索）。默认与代码中 `OLLAMA_EMBED_MODEL` 一致，一般为：

   ```bash
   ollama pull nomic-embed-text
   ```

   `nomic-embed-text` 只做语义向量，不负责聊天；没有它时，`npm run rag:index` 与对话阶段的嵌入会报错。若改用其他嵌入模型，需设置环境变量 **`OLLAMA_EMBED_MODEL`**，并**重新执行** `npm run rag:index`，保证索引与运行时使用同一模型。

4. Node.js **18+**（内置 `fetch`）。

---

## 安装依赖

在项目根目录：

```bash
npm install
```

---

## RAG：何时构建索引、会发生什么

- **`npm run rag:index` 不会在每次启动 API 时自动执行。** 启动服务时只会**读取**已有索引文件 `data/knowledge/.index/*.json` 到内存（预热公开库；私有库按用户懒加载）。
- **建议在下列时机手动执行一次**（需 Ollama 已启动且已 `pull` 嵌入模型）：
  - 新增、修改或删除了 `data/knowledge/public/` 或 `data/knowledge/private/user_*/` 下的 `.md` / `.txt`；
  - 更换了嵌入模型或相关环境变量。
- **执行后**：脚本扫描知识库 → 调用 Ollama 嵌入接口 → **覆盖写入** `data/knowledge/.index/`（例如 `public.json`、`private/user_<手机号>.json`），然后**进程退出**。不会常驻，也**不会**在本项目里新开监听端口（只是访问 Ollama 已有端口，如 `11434`）。
- **构建完成后请重启 API 进程**，以便重新加载公开索引；私有索引带内存缓存，重启最省事。

根目录与 `server` 均可触发：

```bash
npm run rag:index
```

等价于 `npm run rag:index -w server`。

---

## 开发运行

**一条命令**同时起 API（默认 **3001**）与前端 dev（**9527**）：

```bash
npm run dev
```

或分别启动：

```bash
npm run dev:server   # http://localhost:3001
npm run dev:web      # http://localhost:9527 ，/api 代理到 3001
```

浏览器打开 **http://localhost:9527**。前端通过 Vite 代理访问 `/api/*`。

推荐首次跑通流程：**拉取两个 Ollama 模型** → `npm install` → **`npm run rag:index`** → **`npm run dev`**。

---

## 常见问题（运维）

### 端口已被占用（`EADDRINUSE`）

查看占用进程（将 `9527` / `3001` 换成终端里提示的端口）：

```bash
lsof -i :9527
lsof -i :3001
```

结束对应 `node` 进程（把 `PID` 换成上一步第二列的数字）：

```bash
kill PID
# 仍占用时：
kill -9 PID
```

### 关掉 dev 后浏览器仍能打开页面

多半是**之前启动的 Node/Vite 仍在监听端口**（例如在别的终端里跑过 `npm run dev`）。用上面 `lsof` 确认并结束进程即可；若只是静态缓存，可 **⌘⇧R 强制刷新** 或用无痕窗口验证。

### 后端热重载

`server` 默认 `npm run dev -w server` 使用 **nodemon**，仅监视 `server/src`，并忽略仓库根目录 `data/`，减轻误触与文件监听压力。若不需要热重载，可用：

```bash
npm run dev:plain -w server
```

若本机出现 `node --watch` 相关的 `EMFILE`（打开文件过多），请避免使用 `dev:watch`，或调高系统 `ulimit`。

### 前端开发模式

根目录 `main.jsx` 使用 **React StrictMode**，开发环境下会双重渲染子组件，便于发现问题；生产构建不受影响。

---

## 环境变量（可选）

在 **`server`** 侧可设置：

| 变量 | 默认 | 说明 |
|------|------|------|
| `PORT` | `3001` | API 端口 |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Ollama 服务地址 |
| `OLLAMA_MODEL` | `qwen2.5:0.5b` | 对话模型（`/api/chat` 生成回答） |
| `OLLAMA_EMBED_MODEL` | `nomic-embed-text` | 嵌入模型（RAG 建索引与检索提问编码） |
| `RAG_ENABLED` | `true` | 设为 `false` 关闭检索，仅保留原客服提示词 |
| `RAG_FALLBACK_ON_ERROR` | `true` | 嵌入/检索失败时是否仍继续对话（无 RAG 上下文）；`false` 则返回 502 |
| `RAG_TOP_K_PUBLIC` | `4` | 公开库检索条数上限 |
| `RAG_TOP_K_PRIVATE` | `4` | 当前用户私有库检索条数上限 |
| `RAG_TOP_K_MERGED` | `6` | 合并后注入提示词的片段总数上限 |
| `RAG_CHUNK_MAX_CHARS` | `600` | 建索引时分块最大字符数 |
| `RAG_CHUNK_OVERLAP` | `80` | 分块重叠字符数 |

示例：

```bash
OLLAMA_MODEL=qwen2.5:1.5b npm run dev:server
```

---

## API

### 对话（3.0 流式 + 6.0 RAG）

`POST /api/chat`

请求头：`Content-Type: application/json`  

请求体（**须携带与历史接口一致的登录态**，见 v2.0 / v4.0）：

```json
{
  "message": "用户问题",
  "phone": "11位手机号",
  "encry": "与 password.json 对应的摘要字段"
}
```

- **401**：`phone` / `encry` 缺失或与服务器记录不一致（未登录或失效）。
- 成功：响应 `Content-Type: text/event-stream`，按 **SSE** 推送，每行形如：
  - `data: {"delta":"增量文本"}` — 模型输出片段（可多次）
  - `data: {"done":true}` — 流结束
- 失败（未建立流前）：JSON `{ "error": "..." }`（可能含 `detail`），例如 400 / 502 / 504。

UI 与 SSE 约定见 **`docs/v3.0.streaming-markdown-ui.md`**；RAG 行为见 **`docs/v6.0.rag-local-public-private.md`**。

### 用户（2.0）

| 方法 | 路径 | 说明 |
|------|------|------|
| `POST` | `/api/auth/login` | 手机号 + 明文密码；未注册则注册，已注册则校验密文 |
| `POST` | `/api/auth/verify` | 手机号 + `encry`（SHA256 摘要），与 `password.json` 比对 |

详情见 **`docs/v2.0.data-user-login.md`**。

### 历史（4.0）

见 **`docs/v4.0.chat-history.md`**（`/api/history/*` 等）。

---

## 生产构建（前端静态资源）

```bash
npm run build -w web
```

产物在 `web/dist/`。生产环境需自行部署静态站点，并将 `/api` 反向代理到 Node 服务；部署前请在构建环境中执行 **`npm run rag:index`**（或与 CI 约定生成 `data/knowledge/.index/`），并配置相同的 Ollama 或后续替换为远程嵌入服务。
