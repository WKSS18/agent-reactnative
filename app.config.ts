import type { ExpoConfig } from "expo/config";
const env = process.env.APP_ENV ?? "development";
const suffix = env === "production" ? "" : `.${env}`;
const config: ExpoConfig = { name: env === "production" ? "知记" : `知记 ${env}`, slug: "fieldnote-mobile", scheme: `fieldnote${suffix.replace(".", "-")}`, version: "1.0.0", orientation: "portrait", userInterfaceStyle: "automatic", plugins: ["expo-router", "expo-secure-store", "expo-document-picker", ["expo-speech-recognition", { microphonePermission: "允许知记录入语音问题", speechRecognitionPermission: "允许知记将语音转换为文字" }]], ios: { supportsTablet: true, bundleIdentifier: `com.fieldnote.mobile${suffix}` }, android: { package: `com.fieldnote.mobile${suffix}`, adaptiveIcon: { backgroundColor: "#E8F3F0" } }, extra: { appEnv: env, apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000", eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? "replace-me" } }, experiments: { typedRoutes: true } };
export default config;
