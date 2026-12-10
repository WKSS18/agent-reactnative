import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { useAuth } from "@/features/auth/AuthContext";
import { colors } from "@/ui/theme";

export default function Auth() {
  const [register, setRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const auth = useAuth();

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await auth.authenticate(email.trim(), password, register);
      router.replace("/(tabs)/chat");
    } catch (e) {
      setError(e instanceof Error ? e.message : "认证失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.root}>
      <View style={s.card}>
        <Text style={s.brand}>知记</Text>
        <Text style={s.title}>{register ? "创建账户" : "欢迎回来"}</Text>
        <Text style={s.subtitle}>把笔记变成可对话的知识</Text>
        <View style={s.segment}>
          <Pressable onPress={() => setRegister(false)} style={[s.seg, !register && s.active]}>
            <Text>登录</Text>
          </Pressable>
          <Pressable onPress={() => setRegister(true)} style={[s.seg, register && s.active]}>
            <Text>注册</Text>
          </Pressable>
        </View>
        <TextInput
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
          placeholder="name@example.com"
          style={s.input}
        />
        <TextInput
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          placeholder="密码（6-72 位）"
          style={s.input}
        />
        {!!error && <Text style={s.error}>{error}</Text>}
        <Pressable disabled={busy || !email || password.length < 6} onPress={() => void submit()} style={s.button}>
          {busy ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text style={s.buttonText}>{register ? "注册并进入" : "进入工作台"}</Text>
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, justifyContent: "center", padding: 24 },
  card: { backgroundColor: "white", borderRadius: 24, padding: 24, gap: 14 },
  brand: { color: colors.primary, fontWeight: "800", fontSize: 20 },
  title: { fontSize: 28, fontWeight: "800", color: colors.text },
  subtitle: { color: colors.muted },
  segment: { flexDirection: "row", backgroundColor: colors.background, borderRadius: 12, padding: 4 },
  seg: { flex: 1, padding: 10, alignItems: "center", borderRadius: 9 },
  active: { backgroundColor: colors.primarySoft },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14 },
  button: { backgroundColor: colors.primary, borderRadius: 12, padding: 15, alignItems: "center" },
  buttonText: { color: "white", fontWeight: "700" },
  error: { color: colors.danger },
});
