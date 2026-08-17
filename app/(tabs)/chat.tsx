import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Markdown from "react-native-markdown-display";
import * as DocumentPicker from "expo-document-picker";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from "expo-speech-recognition";
import { api } from "@/data/api";
import type { Attachment, FileAsset, FormDescriptor, Message, Note, Session, Step } from "@/domain/models";
import { useAuth } from "@/features/auth/AuthContext";
import { colors } from "@/ui/theme";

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

  useSpeechRecognitionEvent("result", event => setQuestion(event.results[0]?.transcript ?? question));
  useEffect(() => () => { requestVersion.current += 1; controller.current?.abort(); }, []);

  const stop = () => {
    requestVersion.current += 1;
    controller.current?.abort();
    controller.current = null;
    setSending(false);
    setMessages(current => current.map(message =>
      typeof message.id === "string" && message.id.endsWith("-a") && !message.content
        ? { ...message, content: "已停止生成" }
        : message,
    ));
  };

  const loadSessions = async () => { if (token) setSessions(await api.sessions(token)); };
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
      if (!(error instanceof DOMException && error.name === "AbortError")) Alert.alert("加载失败", error instanceof Error ? error.message : "未知错误");
    } finally {
      if (requestVersion.current === version) controller.current = null;
    }
  };
  const pick = async () => { const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true }); if (!result.canceled) { const asset = result.assets[0]; if (asset) setFile({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? "application/octet-stream", size: asset.size }); } };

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
    setMessages(current => [...current,
      { id: temp, session_id: sessionId ?? 0, role: "user", content: prompt, message_type: "text", message_data: null, used_notes: [], attachment: uploaded, created_at: new Date().toISOString() },
      { id: assistantId, session_id: sessionId ?? 0, role: "assistant", content: "", message_type: "text", message_data: null, used_notes: [], attachment: null, created_at: new Date().toISOString(), steps: [] },
    ]);
    try {
      let attachment = uploaded;
      if (file && !attachment) attachment = await api.upload(token, file, nextController.signal);
      if (!isCurrent()) return;
      if (attachment) setUploaded(attachment);
      const onEvent = ({ event, data }: { event: string; data: Record<string, unknown> }) => {
        if (!isCurrent()) return;
        if (event === "session") setSessionId(data.session_id as number);
        setMessages(current => current.map(message => {
          if (message.id !== assistantId) return message;
          if (event === "delta") return { ...message, content: message.content + String(data.content ?? "") };
          if (event === "sources") return { ...message, used_notes: (data.used_notes ?? []) as Note[] };
          if (event === "thinking") return { ...message, steps: [...(message.steps ?? []), data.step as Step] };
          if (event === "form") return { ...message, message_type: "form", message_data: data.form as FormDescriptor };
          return message;
        }));
        if (event === "error") throw new Error(String(data.message ?? "模型服务不可用"));
      };
      if (file && attachment?.object_key) await api.streamFile(token, file, prompt, sessionId, attachment.object_key, onEvent, nextController.signal);
      else await api.streamChat(token, question.trim(), sessionId, onEvent, nextController.signal);
      if (!isCurrent()) return;
      setQuestion(""); setFile(null); setUploaded(null);
    } catch (error) {
      if (isCurrent() && !(error instanceof DOMException && error.name === "AbortError")) Alert.alert("发送失败", error instanceof Error ? error.message : "未知错误");
    } finally {
      if (requestVersion.current === version) { setSending(false); controller.current = null; }
    }
  };

  const newConversation = () => { stop(); setSessionId(null); setMessages([]); };
  return <View style={s.root}>
    <View style={s.toolbar}><Pressable onPress={newConversation}><Text style={s.link}>＋ 新对话</Text></Pressable><Pressable onPress={() => { void loadSessions(); setHistory(true); }}><Text style={s.link}>历史</Text></Pressable></View>
    <FlatList data={messages} keyExtractor={message => String(message.id)} contentContainerStyle={s.list} renderItem={({ item }) => <Bubble message={item} token={token!} />} ListEmptyComponent={<View style={s.empty}><Text style={s.emptyTitle}>向你的知识库提问</Text><Text style={s.muted}>回答会展示真实命中的笔记引用与执行过程</Text></View>} />
    <View style={s.composer}>{file && <Text numberOfLines={1} style={s.file}>📎 {file.name}</Text>}<TextInput multiline value={question} onChangeText={setQuestion} placeholder={file ? "补充分析要求（可选）" : "输入问题…"} style={s.input} /><View style={s.actions}><Pressable onPress={() => void pick()}><Text>附件</Text></Pressable><Pressable onPress={() => void ExpoSpeechRecognitionModule.start({ lang: "zh-CN", interimResults: true })}><Text>语音</Text></Pressable><Pressable onPress={sending ? stop : () => void send()} style={[s.send, sending && s.stop]}>{sending ? <Text style={s.white}>■ 停止</Text> : <Text style={s.white}>发送</Text>}</Pressable></View></View>
    <Modal visible={history} animationType="slide"><View style={s.modal}><Pressable onPress={() => setHistory(false)}><Text style={s.link}>关闭</Text></Pressable><FlatList data={sessions} keyExtractor={item => String(item.id)} renderItem={({ item }) => <Pressable style={s.session} onPress={() => void openSession(item.id)}><Text style={s.bold}>{item.title}</Text><Text style={s.muted}>{new Date(item.created_at).toLocaleString()}</Text></Pressable>} /></View></Modal>
  </View>;
}

function Bubble({ message, token }: { message: Message; token: string }) { const [form, setForm] = useState(message.message_type === "form"), [title, setTitle] = useState(""), [content, setContent] = useState(""); return <View style={[s.bubble, message.role === "user" ? s.user : s.assistant]}><Text style={s.role}>{message.role === "user" ? "我" : "Agent"}</Text>{message.steps?.map(step => <Text key={step.id} style={s.step}>• {step.title}：{step.description}</Text>)}{message.content ? <Markdown>{message.content}</Markdown> : <ActivityIndicator />}{message.attachment && <Text>📎 {message.attachment.name}</Text>}{message.used_notes.length > 0 && <View style={s.sources}><Text style={s.bold}>引用 {message.used_notes.length} 条笔记</Text>{message.used_notes.map(note => <Text key={note.id}>• {note.title}：{note.content.slice(0, 120)}</Text>)}</View>}{form && <View style={s.form}><TextInput value={title} onChangeText={setTitle} placeholder="笔记标题" style={s.input} /><TextInput value={content} onChangeText={setContent} placeholder="笔记内容" multiline style={s.input} /><Pressable style={s.send} onPress={async () => { if (typeof message.id === "number") { await api.submitForm(token, message.id, title, content); setForm(false); } }}><Text style={s.white}>创建笔记</Text></Pressable></View>}</View>; }

const s = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.background }, toolbar: { flexDirection: "row", justifyContent: "space-between", padding: 12 }, link: { color: colors.primary, fontWeight: "700" }, list: { padding: 14, gap: 12, flexGrow: 1 }, empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 120 }, emptyTitle: { fontSize: 22, fontWeight: "800" }, muted: { color: colors.muted }, bubble: { padding: 14, borderRadius: 16, maxWidth: "92%" }, user: { backgroundColor: colors.user, alignSelf: "flex-end" }, assistant: { backgroundColor: "white", alignSelf: "flex-start" }, role: { fontWeight: "800", color: colors.primary, marginBottom: 6 }, step: { fontSize: 12, color: colors.muted }, sources: { borderTopWidth: 1, borderColor: colors.border, paddingTop: 8, gap: 4 }, composer: { backgroundColor: "white", padding: 12, borderTopWidth: 1, borderColor: colors.border, gap: 8 }, input: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 10, maxHeight: 120 }, actions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, send: { backgroundColor: colors.primary, paddingVertical: 10, paddingHorizontal: 18, borderRadius: 10 }, stop: { backgroundColor: "#b6423e" }, white: { color: "white" }, bold: { fontWeight: "700" }, form: { gap: 8 }, file: { color: colors.primary }, modal: { flex: 1, padding: 24, paddingTop: 60, gap: 18 }, session: { padding: 16, borderBottomWidth: 1, borderColor: colors.border } });
