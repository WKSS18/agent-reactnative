import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeSyntheticEvent,
  type TextInputKeyPressEventData,
  type TextStyle,
} from "react-native";
import Markdown, { type RenderRules } from "react-native-markdown-display";
import * as DocumentPicker from "expo-document-picker";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from "expo-speech-recognition";
import { api } from "@/data/api";
import type { Attachment, FileAsset, FormDescriptor, Message, Note, Session, Step } from "@/domain/models";
import { useAuth } from "@/features/auth/AuthContext";
import { colors } from "@/ui/theme";
import { ThinkingChain } from "@/ui/ThinkingChain";

const SUGGESTIONS = [
  "我的 Agent 项目完整请求链路是什么？",
  "项目如何保证 RAG 检索准确度？",
  "上传 PDF 后是怎样进入向量库的？",
];

// Web 端 TextInput 聚焦时浏览器会绘制默认 outline，与圆角输入框不协调。
const webInputStyle = Platform.OS === "web" ? ({ outline: "none" } as unknown as TextStyle) : undefined;

export default function Chat() {
  const { token } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [file, setFile] = useState<FileAsset | null>(null);
  const [uploaded, setUploaded] = useState<Attachment | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [history, setHistory] = useState(false);
  const requestVersion = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const listRef = useRef<ScrollView>(null);

  useSpeechRecognitionEvent("result", (event) => setQuestion(event.results[0]?.transcript ?? question));
  useEffect(
    () => () => {
      requestVersion.current += 1;
      controller.current?.abort();
    },
    [],
  );

  const stop = () => {
    requestVersion.current += 1;
    controller.current?.abort();
    controller.current = null;
    setSending(false);
    setMessages((current) =>
      current.map((message) =>
        typeof message.id === "string" && message.id.endsWith("-a") && !message.content
          ? { ...message, content: "已停止生成" }
          : message,
      ),
    );
  };

  const loadSessions = async () => {
    if (token) setSessions(await api.sessions(token));
  };
  const openSession = async (id: number) => {
    if (!token) return;
    stop();
    const version = ++requestVersion.current;
    const nextController = new AbortController();
    controller.current = nextController;
    try {
      const loaded = await api.messages(token, id, nextController.signal);
      if (requestVersion.current !== version || nextController.signal.aborted) return;
      setMessages(loaded);
      setSessionId(id);
      setHistory(false);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        Alert.alert("加载失败", error instanceof Error ? error.message : "未知错误");
    } finally {
      if (requestVersion.current === version) controller.current = null;
    }
  };
  const pick = async () => {
    const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (!result.canceled) {
      const asset = result.assets[0];
      if (asset)
        setFile({
          uri: asset.uri,
          name: asset.name,
          mimeType: asset.mimeType ?? "application/octet-stream",
          size: asset.size,
        });
    }
  };

  const send = async () => {
    if (!token || sending || (!question.trim() && !file)) return;
    const version = ++requestVersion.current;
    const nextController = new AbortController();
    controller.current?.abort();
    controller.current = nextController;
    const isCurrent = () => requestVersion.current === version && !nextController.signal.aborted;
    const temp = `temp-${Date.now()}`;
    const assistantId = `${temp}-a`;
    const prompt = question.trim() || "请总结并分析这个文件";
    setSending(true);
    setMessages((current) => [
      ...current,
      {
        id: temp,
        session_id: sessionId ?? 0,
        role: "user",
        content: prompt,
        message_type: "text",
        message_data: null,
        used_notes: [],
        attachment: uploaded,
        created_at: new Date().toISOString(),
      },
      {
        id: assistantId,
        session_id: sessionId ?? 0,
        role: "assistant",
        content: "",
        message_type: "text",
        message_data: null,
        used_notes: [],
        attachment: null,
        created_at: new Date().toISOString(),
        steps: [],
      },
    ]);
    try {
      let attachment = uploaded;
      if (file && !attachment) attachment = await api.upload(token, file, nextController.signal);
      if (!isCurrent()) return;
      if (attachment) setUploaded(attachment);
      const onEvent = ({ event, data }: { event: string; data: Record<string, unknown> }) => {
        if (!isCurrent()) return;
        if (event === "session") setSessionId(data.session_id as number);
        setMessages((current) =>
          current.map((message) => {
            if (message.id !== assistantId) return message;
            if (event === "delta") return { ...message, content: message.content + String(data.content ?? "") };
            if (event === "sources") return { ...message, used_notes: (data.used_notes ?? []) as Note[] };
            // 后端按 step.id 先 loading 后 success 重发同一阶段，需按 id 覆盖而不是追加。
            if (event === "thinking") {
              const step = data.step as Step;
              const steps = message.steps ?? [];
              return {
                ...message,
                steps: steps.some((item) => item.id === step.id)
                  ? steps.map((item) => (item.id === step.id ? step : item))
                  : [...steps, step],
              };
            }
            if (event === "done") {
              return {
                ...message,
                steps: (message.steps ?? []).map((item) =>
                  item.status === "loading" ? { ...item, status: "success" as const } : item,
                ),
              };
            }
            if (event === "form")
              return { ...message, message_type: "form", message_data: data.form as FormDescriptor };
            return message;
          }),
        );
        if (event === "error") throw new Error(String(data.message ?? "模型服务不可用"));
      };
      if (file && attachment?.object_key)
        await api.streamFile(token, file, prompt, sessionId, attachment.object_key, onEvent, nextController.signal);
      else await api.streamChat(token, question.trim(), sessionId, onEvent, nextController.signal);
      if (!isCurrent()) return;
      setQuestion("");
      setFile(null);
      setUploaded(null);
    } catch (error) {
      if (isCurrent() && !(error instanceof DOMException && error.name === "AbortError"))
        Alert.alert("发送失败", error instanceof Error ? error.message : "未知错误");
    } finally {
      if (requestVersion.current === version) {
        setSending(false);
        controller.current = null;
      }
    }
  };

  const newConversation = () => {
    stop();
    setSessionId(null);
    setMessages([]);
  };
  const canSend = !!question.trim() || !!file;

  // Web 端回车直接发送；Shift+Enter 换行；输入法组词中的回车不发送。
  const submitOnEnter = (event: NativeSyntheticEvent<TextInputKeyPressEventData> & { preventDefault?: () => void }) => {
    if (Platform.OS !== "web") return;
    const native = event.nativeEvent as unknown as { key?: string; shiftKey?: boolean; isComposing?: boolean };
    if (native.key !== "Enter" || native.shiftKey || native.isComposing) return;
    event.preventDefault?.();
    if (!sending && canSend) void send();
  };

  return (
    <View style={s.root}>
      <View style={s.toolbar}>
        <Pressable onPress={newConversation} style={({ pressed }) => [s.toolButton, pressed && s.pressed]}>
          <Text style={s.toolText}>＋ 新对话</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            void loadSessions();
            setHistory(true);
          }}
          style={({ pressed }) => [s.toolButton, pressed && s.pressed]}
        >
          <Text style={s.toolTextMuted}>历史会话</Text>
        </Pressable>
      </View>

      <ScrollView
        ref={listRef}
        style={s.list}
        contentContainerStyle={s.listContent}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        showsVerticalScrollIndicator={false}
      >
        {messages.length === 0 ? (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>你好，我是你的知识 Agent</Text>
            <Text style={s.emptyDesc}>基于你的笔记回答问题，并展示检索过程与引用来源</Text>
            <View style={s.suggestions}>
              {SUGGESTIONS.map((text) => (
                <Pressable
                  key={text}
                  onPress={() => setQuestion(text)}
                  style={({ pressed }) => [s.suggestion, pressed && s.pressed]}
                >
                  <Text style={s.suggestionText}>{text}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          messages.map((message) => <Bubble key={String(message.id)} message={message} token={token!} />)
        )}
      </ScrollView>

      <View style={s.composer}>
        <View style={s.sender}>
          {file && (
            <View style={s.fileChip}>
              <Text numberOfLines={1} style={s.fileName}>
                附件 · {file.name}
              </Text>
              <Pressable
                onPress={() => {
                  setFile(null);
                  setUploaded(null);
                }}
                hitSlop={8}
              >
                <Text style={s.fileRemove}>移除</Text>
              </Pressable>
            </View>
          )}
          <TextInput
            multiline
            value={question}
            onChangeText={setQuestion}
            onKeyPress={submitOnEnter}
            placeholder={file ? "补充分析要求（可选）" : "向知识库提问…"}
            placeholderTextColor={colors.muted}
            style={[s.senderInput, webInputStyle]}
          />
          <View style={s.senderBar}>
            <Pressable onPress={() => void pick()} style={({ pressed }) => [s.iconButton, pressed && s.pressed]}>
              <Text style={s.iconText}>＋</Text>
              <Text style={s.iconLabel}>附件</Text>
            </Pressable>
            <Pressable
              onPress={() => void ExpoSpeechRecognitionModule.start({ lang: "zh-CN", interimResults: true })}
              style={({ pressed }) => [s.iconButton, pressed && s.pressed]}
            >
              <Text style={s.iconText}>◉</Text>
              <Text style={s.iconLabel}>语音</Text>
            </Pressable>
            <View style={s.spacer} />
            <Pressable
              disabled={!sending && !canSend}
              onPress={sending ? stop : () => void send()}
              style={({ pressed }) => [
                s.send,
                sending && s.stop,
                !sending && !canSend && s.sendDisabled,
                pressed && s.pressed,
              ]}
            >
              <Text style={s.sendText}>{sending ? "■" : "↑"}</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <Modal visible={history} animationType="slide">
        <View style={s.modal}>
          <View style={s.modalHeader}>
            <Text style={s.modalTitle}>历史会话</Text>
            <Pressable onPress={() => setHistory(false)} style={s.toolButton}>
              <Text style={s.toolText}>关闭</Text>
            </Pressable>
          </View>
          {sessions.length === 0 ? (
            <Text style={[s.muted, s.emptyHint]}>还没有历史会话</Text>
          ) : (
            <ScrollView contentContainerStyle={s.sessionList}>
              {sessions.map((item) => (
                <Pressable key={String(item.id)} style={s.session} onPress={() => void openSession(item.id)}>
                  <Text numberOfLines={1} style={s.sessionTitle}>
                    {item.title}
                  </Text>
                  <Text style={s.muted}>{new Date(item.created_at).toLocaleString()}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>
      </Modal>
    </View>
  );
}

function Typing() {
  const dots = useRef([new Animated.Value(0.25), new Animated.Value(0.25), new Animated.Value(0.25)]).current;
  useEffect(() => {
    const animations = dots.map((dot, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(index * 160),
          Animated.timing(dot, { toValue: 1, duration: 280, useNativeDriver: false }),
          Animated.timing(dot, { toValue: 0.25, duration: 280, useNativeDriver: false }),
          Animated.delay((2 - index) * 160),
        ]),
      ),
    );
    animations.forEach((animation) => animation.start());
    return () => animations.forEach((animation) => animation.stop());
  }, [dots]);
  return (
    <View style={s.typing}>
      {dots.map((dot, index) => (
        <Animated.View key={index} style={[s.typingDot, { opacity: dot }]} />
      ))}
    </View>
  );
}

function Bubble({ message, token }: { message: Message; token: string }) {
  const [form, setForm] = useState(message.message_type === "form");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const isUser = message.role === "user";
  return (
    <View style={[s.message, isUser ? s.messageUser : s.messageAssistant]}>
      {!isUser && !!message.steps?.length && <ThinkingChain steps={message.steps} />}
      <View style={[s.bubble, isUser ? s.user : s.assistant]}>
        <View style={s.mdWrap}>
          {message.content ? (
            <Markdown style={md} rules={mdRules}>
              {message.content}
            </Markdown>
          ) : (
            <Typing />
          )}
        </View>
        {message.attachment && <Text style={s.attachment}>附件 · {message.attachment.name}</Text>}
        {message.used_notes.length > 0 && (
          <View style={s.sources}>
            <Text style={s.sourcesTitle}>引用来源 · {message.used_notes.length} 条笔记</Text>
            {message.used_notes.map((note) => (
              <View key={note.id} style={s.sourceItem}>
                <Text numberOfLines={1} style={s.sourceName}>
                  {note.title}
                </Text>
                <Text numberOfLines={2} style={s.sourceSnippet}>
                  {note.content}
                </Text>
              </View>
            ))}
          </View>
        )}
        {form && (
          <View style={s.form}>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="笔记标题"
              placeholderTextColor={colors.muted}
              style={[s.formInput, webInputStyle]}
            />
            <TextInput
              value={content}
              onChangeText={setContent}
              placeholder="笔记内容"
              placeholderTextColor={colors.muted}
              multiline
              style={[s.formInput, s.formContent, webInputStyle]}
            />
            <Pressable
              style={s.formButton}
              onPress={async () => {
                if (typeof message.id === "number") {
                  await api.submitForm(token, message.id, title, content);
                  setForm(false);
                }
              }}
            >
              <Text style={s.formButtonText}>创建笔记</Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const md = {
  body: { color: colors.text, fontSize: 15, lineHeight: 26 },
  heading1: {
    fontSize: 21,
    lineHeight: 30,
    fontWeight: "800" as const,
    color: colors.text,
    marginTop: 6,
    marginBottom: 8,
  },
  heading2: {
    fontSize: 19,
    lineHeight: 28,
    fontWeight: "800" as const,
    color: colors.text,
    marginTop: 6,
    marginBottom: 8,
  },
  heading3: {
    fontSize: 17,
    lineHeight: 26,
    fontWeight: "700" as const,
    color: colors.text,
    marginTop: 4,
    marginBottom: 6,
  },
  heading4: {
    fontSize: 16,
    lineHeight: 26,
    fontWeight: "700" as const,
    color: colors.text,
    marginTop: 4,
    marginBottom: 6,
  },
  heading5: { fontSize: 15, lineHeight: 26, fontWeight: "700" as const, color: colors.text },
  heading6: { fontSize: 15, lineHeight: 26, fontWeight: "700" as const, color: colors.muted },
  paragraph: { marginTop: 0, marginBottom: 10, lineHeight: 26 },
  strong: { fontWeight: "700" as const },
  bullet_list: { marginBottom: 8 },
  ordered_list: { marginBottom: 8 },
  list_item: { marginBottom: 4, lineHeight: 26 },
  code_inline: {
    backgroundColor: "#eef3f2",
    color: colors.primary,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 5,
    fontSize: 14,
  },
  code_block: {
    backgroundColor: "#f5f8f7",
    borderWidth: 0,
    borderRadius: 10,
    padding: 12,
    marginVertical: 8,
    color: colors.text,
    lineHeight: 22,
  },
  fence: {
    backgroundColor: "#f5f8f7",
    borderWidth: 0,
    borderRadius: 10,
    padding: 12,
    marginVertical: 8,
    color: colors.text,
    lineHeight: 22,
  },
  blockquote: {
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginVertical: 8,
    borderRadius: 8,
  },
  link: { color: colors.primary, fontWeight: "600" as const },
  table: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, marginVertical: 8 },
  tr: { borderBottomWidth: 1, borderColor: colors.border },
  th: { padding: 8, backgroundColor: colors.primarySoft, fontWeight: "700" as const },
  td: { padding: 8 },
  hr: { height: 1, backgroundColor: colors.border, marginVertical: 12 },
};

// RN Web 下段落默认是 flex row + wrap，混排行内样式时文字会叠压；改为单个 Text 承载整段。
const mdRules: RenderRules = {
  paragraph: (node, children) => (
    <Text key={node.key} style={md.paragraph}>
      {children}
    </Text>
  ),
};

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  pressed: { opacity: 0.6 },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4,
  },
  toolButton: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: colors.primarySoft },
  toolText: { color: colors.primary, fontWeight: "600", fontSize: 13 },
  toolTextMuted: { color: colors.muted, fontWeight: "600", fontSize: 13 },
  list: { flex: 1 },
  listContent: {
    width: "100%",
    maxWidth: 820,
    alignSelf: "center",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 22,
    flexGrow: 1,
  },
  empty: { flex: 1, alignItems: "center", paddingTop: 88, paddingHorizontal: 8 },
  emptyTitle: { fontSize: 22, fontWeight: "800", color: colors.text, textAlign: "center" },
  emptyDesc: { marginTop: 8, fontSize: 14, lineHeight: 22, color: colors.muted, textAlign: "center" },
  suggestions: { marginTop: 28, width: "100%", gap: 10 },
  suggestion: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  suggestionText: { color: colors.text, fontSize: 14, lineHeight: 20 },
  message: { width: "100%" },
  messageUser: { alignItems: "flex-end" },
  messageAssistant: { alignItems: "flex-start" },
  bubble: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 16,
    maxWidth: "100%",
    flexShrink: 1,
    minWidth: 0,
  },
  user: { backgroundColor: colors.primarySoft, maxWidth: "82%", borderBottomRightRadius: 4 },
  assistant: { backgroundColor: colors.surface, borderWidth: 1, borderColor: "#e8efed", borderTopLeftRadius: 4 },
  muted: { color: colors.muted, fontSize: 13 },
  mdWrap: { flexShrink: 1, minWidth: 0 },
  attachment: { marginTop: 8, fontSize: 12, color: colors.muted },
  sources: { borderTopWidth: 1, borderColor: "#edf2f0", paddingTop: 10, marginTop: 12, gap: 8 },
  sourcesTitle: { fontSize: 12, fontWeight: "700", color: colors.muted },
  sourceItem: {
    backgroundColor: colors.background,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  sourceName: { fontSize: 13, fontWeight: "700", color: colors.primary },
  sourceSnippet: { fontSize: 12, lineHeight: 18, color: colors.muted },
  typing: { flexDirection: "row", gap: 5, paddingVertical: 6, paddingHorizontal: 2 },
  typingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primary },
  form: { gap: 10, marginTop: 12 },
  formInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  formContent: { minHeight: 88, textAlignVertical: "top" },
  formButton: {
    alignSelf: "flex-start",
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 18,
  },
  formButtonText: { color: "white", fontSize: 14, fontWeight: "700" },
  composer: { backgroundColor: colors.background, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 12 },
  sender: {
    width: "100%",
    maxWidth: 820,
    alignSelf: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 6,
  },
  senderInput: {
    minHeight: 42,
    maxHeight: 132,
    paddingHorizontal: 4,
    paddingVertical: 8,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  senderBar: { flexDirection: "row", alignItems: "center", gap: 4 },
  iconButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 14,
  },
  iconText: { color: colors.muted, fontSize: 14, fontWeight: "700" },
  iconLabel: { color: colors.muted, fontSize: 13 },
  spacer: { flex: 1 },
  send: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  stop: { backgroundColor: "#b6423e" },
  sendDisabled: { opacity: 0.35 },
  sendText: { color: "white", fontSize: 16, fontWeight: "800", lineHeight: 19 },
  fileChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.primarySoft,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  fileName: { flex: 1, color: colors.text, fontSize: 13 },
  fileRemove: { color: colors.danger, fontSize: 13, fontWeight: "700" },
  modal: { flex: 1, backgroundColor: colors.background, paddingHorizontal: 20, paddingTop: 56 },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16 },
  modalTitle: { fontSize: 20, fontWeight: "800", color: colors.text },
  emptyHint: { marginTop: 24, textAlign: "center" },
  sessionList: { gap: 10, paddingBottom: 24 },
  session: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 16,
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sessionTitle: { fontWeight: "700", color: colors.text, fontSize: 15 },
});
