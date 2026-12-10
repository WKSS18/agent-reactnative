import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { api } from "@/data/api";
import type { FileAsset, Note } from "@/domain/models";
import { useAuth } from "@/features/auth/AuthContext";
import { colors } from "@/ui/theme";
export default function Notes() {
  const { token } = useAuth(),
    [notes, setNotes] = useState<Note[]>([]),
    [search, setSearch] = useState(""),
    [editing, setEditing] = useState<Note | null | "new">(null),
    [title, setTitle] = useState(""),
    [content, setContent] = useState(""),
    [loading, setLoading] = useState(true),
    [status, setStatus] = useState("");
  const load = async () => {
    if (!token) return;
    setLoading(true);
    try {
      setNotes(await api.notes(token, search.trim()));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    const id = setTimeout(() => void load(), 250);
    return () => clearTimeout(id);
  }, [search, token]);
  const edit = (n: Note | null | "new") => {
    setEditing(n ?? "new");
    setTitle(n && n !== "new" ? n.title : "");
    setContent(n && n !== "new" ? n.content : "");
  };
  const save = async () => {
    if (!token || !title.trim() || !content.trim()) return;
    if (editing === "new") await api.createNote(token, title.trim(), content.trim());
    else if (editing) await api.updateNote(token, editing.id, title.trim(), content.trim());
    setEditing(null);
    await load();
  };
  const remove = () =>
    Alert.alert("删除笔记", "删除后无法恢复", [
      { text: "取消" },
      {
        text: "删除",
        style: "destructive",
        onPress: async () => {
          if (token && editing && editing !== "new") {
            await api.deleteNote(token, editing.id);
            setEditing(null);
            await load();
          }
        },
      },
    ]);
  const importDoc = async () => {
    if (!token) return;
    const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (r.canceled) return;
    const a = r.assets[0];
    if (!a) return;
    const f: FileAsset = { uri: a.uri, name: a.name, mimeType: a.mimeType ?? "application/octet-stream", size: a.size };
    let task = await api.importDocument(token, f);
    for (let i = 0; i < 180 && !["completed", "failed"].includes(task.status); i++) {
      setStatus(`导入中：${task.stage}`);
      await new Promise((x) => setTimeout(x, 1000));
      task = await api.importTask(token, task.id);
    }
    setStatus(task.status === "completed" ? "导入完成" : (task.last_error ?? "导入失败"));
    await load();
  };
  return (
    <View style={s.root}>
      <View style={s.header}>
        <TextInput value={search} onChangeText={setSearch} placeholder="搜索标题或内容" style={s.search} />
        <Pressable onPress={() => void importDoc()}>
          <Text style={s.link}>导入</Text>
        </Pressable>
        <Pressable onPress={() => edit("new")}>
          <Text style={s.link}>新建</Text>
        </Pressable>
      </View>
      {!!status && <Text style={s.status}>{status}</Text>}
      {loading ? (
        <ActivityIndicator />
      ) : (
        <FlatList
          data={notes}
          keyExtractor={(n) => String(n.id)}
          contentContainerStyle={{ padding: 12, gap: 10 }}
          renderItem={({ item }) => (
            <Pressable style={s.card} onPress={() => edit(item)}>
              <Text style={s.title}>{item.title}</Text>
              <Text numberOfLines={3} style={s.muted}>
                {item.content}
              </Text>
            </Pressable>
          )}
        />
      )}
      <Modal visible={editing !== null} animationType="slide">
        <View style={s.editor}>
          <View style={s.editorHeader}>
            <Pressable onPress={() => setEditing(null)}>
              <Text style={s.link}>取消</Text>
            </Pressable>
            <Text style={s.title}>{editing === "new" ? "新建笔记" : "编辑笔记"}</Text>
            <Pressable onPress={() => void save()}>
              <Text style={s.link}>保存</Text>
            </Pressable>
          </View>
          <TextInput value={title} onChangeText={setTitle} maxLength={200} placeholder="标题" style={s.titleInput} />
          <TextInput
            value={content}
            onChangeText={setContent}
            maxLength={50000}
            multiline
            placeholder="可供 Agent 检索的内容"
            style={s.content}
          />
          {editing !== "new" && (
            <Pressable onPress={remove}>
              <Text style={{ color: colors.danger, textAlign: "center" }}>删除笔记</Text>
            </Pressable>
          )}
        </View>
      </Modal>
    </View>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12 },
  search: { flex: 1, backgroundColor: "white", borderRadius: 12, padding: 12 },
  link: { color: colors.primary, fontWeight: "700" },
  status: { paddingHorizontal: 14, color: colors.primary },
  card: { backgroundColor: "white", padding: 16, borderRadius: 14 },
  title: { fontWeight: "800", fontSize: 17, color: colors.text },
  muted: { color: colors.muted, marginTop: 6 },
  editor: { flex: 1, padding: 18, paddingTop: 60, gap: 16 },
  editorHeader: { flexDirection: "row", justifyContent: "space-between" },
  titleInput: { fontSize: 24, fontWeight: "800", borderBottomWidth: 1, borderColor: colors.border, padding: 10 },
  content: { flex: 1, textAlignVertical: "top", fontSize: 16, padding: 10 },
});
