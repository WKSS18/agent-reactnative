import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useAuth } from "@/features/auth/AuthContext";
import { colors } from "@/ui/theme";
export default function Index() {
  const { token, booting } = useAuth();
  if (booting)
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  return <Redirect href={token ? "/(tabs)/chat" : "/auth"} />;
}
