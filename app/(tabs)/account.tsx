import { Pressable, StyleSheet, Text, View } from "react-native";
import Constants from "expo-constants";
import { router } from "expo-router";
import { useAuth } from "@/features/auth/AuthContext";
import { environment } from "@/config/environment";
import { colors } from "@/ui/theme";
export default function Account() {
  const { user, logout } = useAuth();
  return (
    <View style={s.root}>
      <Text style={s.avatar}>{user?.email[0]?.toUpperCase()}</Text>
      <Text style={s.email}>{user?.email}</Text>
      <Text style={s.meta}>环境：{environment.name}</Text>
      <Text style={s.meta}>API：{environment.apiBaseUrl}</Text>
      <Text style={s.meta}>版本：{Constants.expoConfig?.version}</Text>
      <Pressable
        style={s.button}
        onPress={async () => {
          await logout();
          router.replace("/auth");
        }}
      >
        <Text style={{ color: "white" }}>退出登录</Text>
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, alignItems: "center", padding: 32, gap: 12, backgroundColor: colors.background },
  avatar: {
    marginTop: 60,
    width: 72,
    height: 72,
    borderRadius: 36,
    textAlign: "center",
    textAlignVertical: "center",
    backgroundColor: colors.primary,
    color: "white",
    fontSize: 28,
    fontWeight: "800",
  },
  email: { fontWeight: "700", fontSize: 18 },
  meta: { color: colors.muted },
  button: {
    marginTop: 20,
    backgroundColor: colors.primary,
    padding: 14,
    borderRadius: 12,
    minWidth: 180,
    alignItems: "center",
  },
});
