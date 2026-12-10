import Constants from "expo-constants";
type Env = "development" | "test" | "production";
const extra = Constants.expoConfig?.extra as { appEnv?: Env; apiBaseUrl?: string } | undefined;
export const environment = { name: extra?.appEnv ?? "development", apiBaseUrl: (extra?.apiBaseUrl ?? "http://127.0.0.1:8000").replace(/\/$/, "") };
