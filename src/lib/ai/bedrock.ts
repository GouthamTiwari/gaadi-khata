// Optional AI mode: Amazon Bedrock Converse API called with plain fetch and a
// Bedrock API key (bearer token). No AWS SDK (TECH_NOTES §8). Server only.
//
// Safety rules kept here:
// - AI is "on" only when AI_PROVIDER is "bedrock" AND the token is a non-empty
//   string. Docker Compose turns declared-but-empty vars into "", so "" = unset.
// - The token is only ever placed in the Authorization header. It never goes
//   into an error message, a log line or a response body.

export const DEFAULT_REGION = "ap-south-1";
export const DEFAULT_MODEL_ID = "apac.amazon.nova-lite-v1:0";
export const AI_TIMEOUT_MS = 5000;

export interface BedrockConfig {
  token: string;
  region: string;
  modelId: string;
}

type Env = Record<string, string | undefined>;

/** Trimmed value, or null when the variable is missing or blank. */
function envValue(env: Env, name: string): string | null {
  const raw = env[name];
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  return value ? value : null;
}

/** Bedrock settings from the environment, or null when AI mode is off. */
export function readBedrockConfig(env: Env = process.env): BedrockConfig | null {
  if (envValue(env, "AI_PROVIDER")?.toLowerCase() !== "bedrock") return null;
  const token = envValue(env, "AWS_BEARER_TOKEN_BEDROCK");
  if (!token) return null;
  return {
    token,
    region: envValue(env, "AWS_REGION") ?? DEFAULT_REGION,
    modelId: envValue(env, "AI_MODEL_ID") ?? DEFAULT_MODEL_ID,
  };
}

/** Why a call failed, in words that are safe to show on screen (no token, no reply body). */
export type AiFailure = "timeout" | "http" | "network" | "bad_reply";

export class AiError extends Error {
  constructor(
    readonly kind: AiFailure,
    message: string,
  ) {
    super(message);
    this.name = "AiError";
  }
}

export function converseUrl(config: Pick<BedrockConfig, "region" | "modelId">): string {
  return `https://bedrock-runtime.${config.region}.amazonaws.com/model/${encodeURIComponent(config.modelId)}/converse`;
}

/**
 * One Converse call: system text + one user message in, the reply text out.
 * Throws AiError on timeout, HTTP error, network error or a reply with no text.
 */
export async function converseText(
  config: BedrockConfig,
  system: string,
  user: string,
  timeoutMs = AI_TIMEOUT_MS,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let res: Response;
    try {
      res = await fetch(converseUrl(config), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.token}` },
        body: JSON.stringify({
          system: [{ text: system }],
          messages: [{ role: "user", content: [{ text: user }] }],
          inferenceConfig: { maxTokens: 400, temperature: 0 },
        }),
        signal: controller.signal,
      });
    } catch {
      // The error object may carry request details; only its kind leaves this function.
      throw controller.signal.aborted
        ? new AiError("timeout", "AI took longer than 5 s")
        : new AiError("network", "AI service could not be reached");
    }
    // Only the status code is kept; the body is never read on errors.
    if (!res.ok) throw new AiError("http", `AI service replied HTTP ${res.status}`);

    let data: unknown;
    try {
      data = await res.json();
    } catch {
      throw controller.signal.aborted
        ? new AiError("timeout", "AI took longer than 5 s")
        : new AiError("bad_reply", "AI reply was not JSON");
    }
    const text = replyText(data);
    if (text === null) throw new AiError("bad_reply", "AI reply had no text");
    return text;
  } finally {
    clearTimeout(timer);
  }
}

/** Converse puts the answer at output.message.content[0].text. */
function replyText(data: unknown): string | null {
  const content = (data as { output?: { message?: { content?: unknown } } } | null)?.output?.message?.content;
  if (!Array.isArray(content)) return null;
  const first = content.find((c) => typeof (c as { text?: unknown })?.text === "string") as { text: string } | undefined;
  return first ? first.text : null;
}
