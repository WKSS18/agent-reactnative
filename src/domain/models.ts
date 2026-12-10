export type User = { id: number; email: string; created_at: string }; export type Token = { access_token: string; token_type: string };
export type Note = { id: number; title: string; content: string; owner_id: number; created_at: string; updated_at: string };
export type Session = { id: number; title: string; created_at: string };
export type Attachment = { name: string; media_type: string; size: number; object_key?: string; url?: string; extraction_method?: string };
export type Step = { id: string; title: string; description: string; status: "loading" | "success" | "error" | "abort" };
export type FormDescriptor = { kind: "note_create"; status?: string; title: string; description: string; submit_label: string; fields: unknown[]; result?: unknown };
export type Message = { id: number | string; session_id: number; role: "user" | "assistant"; content: string; message_type: "text" | "form"; message_data: FormDescriptor | Record<string, unknown> | null; used_notes: Note[]; attachment: Attachment | null; created_at: string; steps?: Step[] };
export type ImportTask = { id: number; filename: string; status: "queued" | "processing" | "completed" | "failed"; stage: string; note_id: number | null; attempts: number; last_error: string | null; created_at: string; updated_at: string };
export type FileAsset = { uri: string; name: string; mimeType: string; size?: number };
