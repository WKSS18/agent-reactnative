# Fieldnote React Native

`python-agent-demo` 的 React Native/Expo 移动客户端，功能对齐同级 `agent-frontfond` Web 项目。项目使用 TypeScript 严格模式、Expo Router、SecureStore、Feature 分层和自定义 POST-SSE 解析器，可用于 Android、iOS、内部测试包与商店生产包。

## 功能

- 注册、登录、JWT 安全恢复和 401 自动失效。
- 知识对话、会话列表、历史消息恢复、新建会话。
- POST SSE 增量回答，支持 `session/sources/thinking/delta/form/attachment/done/error`。
- 显示 Agent 执行步骤、Markdown、真实笔记引用。
- 结构化创建笔记表单，不执行模型生成的任意 URL。
- 文档/图片选择、OSS 上传、流式文件分析和孤儿附件删除 API。
- 系统语音识别输入。
- 笔记搜索、新增、编辑、删除。
- PDF/DOCX/图片等文档异步导入，轮询 RabbitMQ 后台任务。

## 架构与面试要点

```text
app/                    Expo Router 页面与导航
src/domain/             纯业务模型，无 UI/网络依赖
src/data/               API Envelope、错误映射、POST-SSE、上传
src/features/auth/      身份状态与 SecureStore 生命周期
src/config/             dev/test/production 运行环境
src/ui/                 品牌主题 token
```

- API 协议集中在 `src/data/api.ts`，页面不拼 URL。
- JWT 使用 SecureStore，不使用 AsyncStorage 明文保存。
- React Native 对 POST SSE 支持不统一，因此使用 XHR `onprogress`，按传输块累积 buffer，再按空行拆出完整 SSE 事件；传输 chunk 不等于 SSE event。
- Screen 只协调交互，Domain、Data、Auth 分离，便于替换状态库或后端。
- 临时用户消息先乐观插入，服务端 `done` 后由历史接口恢复真实 ID。
- Android 模拟器访问宿主机使用 `10.0.2.2`；真机必须配置局域网地址或 HTTPS 测试域名。

## 环境隔离

| 环境 | APP_ENV | 包名 | API |
| --- | --- | --- | --- |
| 开发 | development | `com.fieldnote.mobile.development` | 本机/LAN |
| 测试 | test | `com.fieldnote.mobile.test` | 测试后端 |
| 生产 | production | `com.fieldnote.mobile` | 生产 HTTPS |

复制相应 `.env.*.example`，密钥不得使用 `EXPO_PUBLIC_`。公开变量会进入安装包，模型、OSS、数据库密钥必须留在 Python 后端。

## 启动与测试

```bash
npm install
npm run typecheck
npm test
npm run dev
```

语音识别包含原生模块，需使用 development build：

```bash
npx expo prebuild
npm run android
```

## 构建发布

```bash
eas login
eas build --profile preview --platform android
eas build --profile production --platform all
eas submit --profile production --platform all
```

上线前确认：生产 API 为 HTTPS；Android/iOS 包名、签名、隐私说明、麦克风权限正确；测试账号与生产数据隔离；执行真机弱网、SSE 断流、后台恢复、10 MB 上传边界和商店隐私清单测试。

## 后端

开发环境指向 `python-agent-demo` 的 `http://10.0.2.2:8000`。生产环境指向前文 Compose + Nginx 部署后的 HTTPS API。移动端不会连接 MySQL、Qdrant、RabbitMQ 或 OSS 密钥，只访问 FastAPI。
### 流式请求取消与竞态保护

- 使用 `AbortController` 统一控制上传、SSE 流和历史消息加载；生成按钮可随时切换为“停止”。
- XHR 流适配器监听 `AbortSignal` 并在取消时释放监听器。
- 请求版本号与临时助手消息 ID 共同限定更新目标，避免旧流、旧历史请求覆盖新会话消息。
