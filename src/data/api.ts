import { environment } from "@/config/environment";
import type { Attachment, FileAsset, ImportTask, Message, Note, Session, Token, User } from "@/domain/models";
import { streamWithXhr, type SseEvent } from "./sse";

type Envelope<T> = { data: T | null; code: number; message: string };

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

async function call<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && typeof init.body === "string" && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(environment.apiBaseUrl + path, { ...init, headers });
  let payload: Envelope<T>;
  try { payload = await response.json() as Envelope<T>; }
  catch { throw new ApiError(`服务返回格式错误（HTTP ${response.status}）`, response.status); }
  if (!response.ok || payload.code !== 200) throw new ApiError(payload.message || "请求失败", payload.code || response.status);
  return payload.data as T;
}

const formFile = (asset: FileAsset) => ({ uri: asset.uri, name: asset.name, type: asset.mimeType } as unknown as Blob);

export const api = {
  register: (email: string, password: string) => call<User>("/auth/register", { method: "POST", body: JSON.stringify({ email, password }) }),
  login: (email: string, password: string) => call<Token>("/auth/login", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ username: email, password }).toString() }),
  me: (token: string) => call<User>("/users/me", {}, token),
  notes: (token: string, query = "") => call<Note[]>(`/notes${query ? `?keyword=${encodeURIComponent(query)}` : ""}`, {}, token),
  createNote: (token: string, title: string, content: string) => call<Note>("/notes", { method: "POST", body: JSON.stringify({ title, content }) }, token),
  updateNote: (token: string, id: number, title: string, content: string) => call<Note>(`/notes/${id}`, { method: "PUT", body: JSON.stringify({ title, content }) }, token),
  deleteNote: (token: string, id: number) => call<void>(`/notes/${id}`, { method: "DELETE" }, token),
  sessions: (token: string) => call<Session[]>("/agent/sessions", {}, token),
  messages: (token: string, id: number, signal?: AbortSignal) => call<Message[]>(`/agent/sessions/${id}/messages`, { signal }, token),
  submitForm: (token: string, messageId: number, title: string, content: string) => call<Note>("/agent/forms/note", { method: "POST", body: JSON.stringify({ message_id: messageId, title, content }) }, token),
  upload: async (token: string, file: FileAsset, signal?: AbortSignal) => { const form = new FormData(); form.append("file", formFile(file)); return call<Attachment>("/uploads", { method: "POST", body: form, signal }, token); },
  removeUpload: (token: string, key: string) => call<void>("/uploads", { method: "DELETE", body: JSON.stringify({ object_key: key }) }, token),
  importDocument: async (token: string, file: FileAsset) => { const form = new FormData(); form.append("file", formFile(file)); return call<ImportTask>("/notes/import", { method: "POST", body: form }, token); },
  importTask: (token: string, id: number) => call<ImportTask>(`/notes/import/tasks/${id}`, {}, token),
  streamChat: (token: string, question: string, sessionId: number | null, onEvent: (event: SseEvent) => void, signal?: AbortSignal) => streamWithXhr(environment.apiBaseUrl + "/agent/chat/stream", token, JSON.stringify({ question, session_id: sessionId }), "application/json", onEvent, signal),
  streamFile: (token: string, file: FileAsset, prompt: string, sessionId: number | null, key: string, onEvent: (event: SseEvent) => void, signal?: AbortSignal) => { const form = new FormData(); form.append("file", formFile(file)); form.append("prompt", prompt); if (sessionId !== null) form.append("session_id", String(sessionId)); form.append("object_key", key); return streamWithXhr(environment.apiBaseUrl + "/agent/files/analyze", token, form, undefined, onEvent, signal); },
};
