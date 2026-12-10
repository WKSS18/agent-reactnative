import { Platform } from "react-native"; import *as SecureStore from "expo-secure-store"; import AsyncStorage from "@react-native-async-storage/async-storage";
const KEY = "fieldnote.token", web = Platform.OS === "web";
export const tokenStore = { get: () => web ? AsyncStorage.getItem(KEY) : SecureStore.getItemAsync(KEY), set: (value: string) => web ? AsyncStorage.setItem(KEY, value) : SecureStore.setItemAsync(KEY, value), clear: () => web ? AsyncStorage.removeItem(KEY) : SecureStore.deleteItemAsync(KEY) };
