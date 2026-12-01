// Shared types for the VEDA core engine. No platform imports allowed in this package.

export type ProviderId = "anthropic" | "openai" | "gemini";

export type ModuleId = "core" | "tasks" | "meetings" | "baby" | "groceries" | "home" | "family" | "growth" | "career";

/** Provider-neutral chat message. Tool calls and results are kept explicit so
 *  every adapter can translate them to its own wire format. */
export type ChatMessage =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; toolCalls?: ToolCall[]; raw?: unknown }
  | { role: "tool"; results: ToolResult[] };

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ToolResult {
  callId: string;
  name: string;
  content: string; // JSON string
  isError?: boolean;
}

export interface JsonSchema {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
}

export interface ToolSpec {
  name: string;
  description: string;
  parameters: JsonSchema;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface ModelTurn {
  text: string;
  toolCalls: ToolCall[];
  usage: Usage;
  stop: "end" | "tool_use" | "max_tokens" | "other";
  /** Provider-native assistant content, echoed back on the next request when
   *  the provider needs it (Gemini thought signatures, Anthropic blocks). */
  raw?: unknown;
}

export interface GenerateRequest {
  system: string;
  messages: ChatMessage[];
  tools?: ToolSpec[];
  maxTokens?: number;
  /** Ask the provider for a JSON-only reply (used by structured jobs). */
  json?: boolean;
}

export type FetchLike = (url: string, init: {
  method: string;
  headers: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}) => Promise<{ ok: boolean; status: number; json(): Promise<any>; text(): Promise<string> }>;

export interface ProviderConfig {
  provider: ProviderId;
  apiKey: string;
  model: string;
  /** Cheaper model for parsing jobs; falls back to `model`. */
  fastModel?: string;
  fetch?: FetchLike;
}

export interface Provider {
  id: ProviderId;
  generate(req: GenerateRequest, opts?: { model?: string; signal?: AbortSignal }): Promise<ModelTurn>;
  listModels(): Promise<string[]>;
}

export class ProviderError extends Error {
  provider: ProviderId;
  status: number;
  constructor(provider: ProviderId, status: number, message: string) {
    super(message);
    this.name = "ProviderError";
    this.provider = provider;
    this.status = status;
  }
}
