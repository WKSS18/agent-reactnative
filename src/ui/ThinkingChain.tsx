import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { Step } from "@/domain/models";
import { colors } from "@/ui/theme";

/** 对齐 ant-design-x Think / ThoughtChain 的交互：可折叠头部 + 带连接线的步骤链。 */
export function ThinkingChain({ steps }: { steps: Step[] }) {
  const [open, setOpen] = useState(true);
  if (steps.length === 0) return null;
  const active = steps.some((step) => step.status === "loading");
  const done = steps.filter((step) => step.status !== "loading").length;
  return (
    <View style={s.card}>
      <Pressable onPress={() => setOpen((value) => !value)} style={s.header} hitSlop={6}>
        {active ? <ActivityIndicator size="small" color={colors.primary} /> : <View style={s.headerDot} />}
        <Text style={s.headerTitle}>{active ? "正在思考" : "已完成思考"}</Text>
        <Text style={s.headerMeta}>
          {done}/{steps.length} 步
        </Text>
        <Text style={s.chevron}>{open ? "▾" : "▸"}</Text>
      </Pressable>
      {open && (
        <View style={s.body}>
          {steps.map((step, index) => (
            <View key={step.id} style={s.row}>
              <View style={s.rail}>
                {step.status === "loading" ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <View style={[s.node, step.status === "error" && s.nodeError]}>
                    <Text style={s.nodeText}>{step.status === "error" ? "!" : "✓"}</Text>
                  </View>
                )}
                {index < steps.length - 1 && <View style={[s.line, step.status === "error" && s.lineError]} />}
              </View>
              <View style={s.content}>
                <Text style={s.title}>{step.title}</Text>
                {!!step.description && <Text style={s.desc}>{step.description}</Text>}
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: "#f3f7f6", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 10 },
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  headerTitle: { fontSize: 13, fontWeight: "700", color: colors.text, flexShrink: 1 },
  headerMeta: { fontSize: 11, color: colors.muted, marginLeft: "auto" },
  chevron: { fontSize: 11, color: colors.muted, width: 12, textAlign: "center" },
  body: { marginTop: 10, gap: 2 },
  row: { flexDirection: "row", gap: 10 },
  rail: { width: 18, alignItems: "center" },
  node: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  nodeError: { backgroundColor: colors.danger },
  nodeText: { color: "white", fontSize: 10, fontWeight: "800" },
  line: { width: 2, flex: 1, minHeight: 10, backgroundColor: colors.border, marginVertical: 2 },
  lineError: { backgroundColor: "#f0c2bd" },
  content: { flex: 1, paddingBottom: 8 },
  title: { fontSize: 13, fontWeight: "600", color: colors.text },
  desc: { fontSize: 12, lineHeight: 18, color: colors.muted, marginTop: 2 },
});
