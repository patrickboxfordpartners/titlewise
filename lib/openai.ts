import Anthropic from "@anthropic-ai/sdk"

const API_BASE = "https://api.openai.com/v1"
const DEFAULT_MODEL = "gpt-6.2-sol"
// max_output_tokens includes reasoning tokens, so reserve room for them on top of
// the answer length each route asks for; otherwise answers can come back empty.
const REASONING_HEADROOM_TOKENS = 8192
const DEFAULT_TIMEOUT_MS = 55_000

type CreateParams = Anthropic.MessageCreateParamsNonStreaming
type InputPart =
  | { type: "input_text" | "output_text"; text: string }
  | { type: "input_file"; filename: string; file_data: string }
  | { type: "input_image"; image_url: string }
type OpenAIResponse = {
  status?: string
  incomplete_details?: { reason?: string } | null
  output?: Array<{ type: string; content?: Array<{ type: string; text?: string }> }>
  usage?: { input_tokens?: number; output_tokens?: number }
}

/** True when the app is configured to send AI requests to OpenAI instead of Anthropic. */
export function openaiEnabled(): boolean {
  return !!process.env.OPENAI_API_KEY
}

function toParts(content: CreateParams["messages"][number]["content"], role: "user" | "assistant"): InputPart[] {
  const textType = role === "assistant" ? "output_text" : "input_text"
  if (typeof content === "string") return [{ type: textType, text: content }]
  const parts: InputPart[] = []
  for (const block of content) {
    if (block.type === "text") parts.push({ type: textType, text: block.text })
    else if (block.type === "document" && block.source.type === "base64") {
      parts.push({ type: "input_file", filename: "document.pdf", file_data: `data:${block.source.media_type};base64,${block.source.data}` })
    } else if (block.type === "document" && block.source.type === "text") {
      parts.push({ type: "input_text", text: block.source.data })
    } else if (block.type === "image" && block.source.type === "base64") {
      parts.push({ type: "input_image", image_url: `data:${block.source.media_type};base64,${block.source.data}` })
    } else {
      throw new Error(`OpenAI adapter does not support ${block.type} content blocks`)
    }
  }
  return parts
}

function buildBody(params: CreateParams, stream: boolean) {
  const instructions = typeof params.system === "string"
    ? params.system
    : params.system?.map(b => b.text).join("\n\n")
  return {
    model: process.env.OPENAI_MODEL || DEFAULT_MODEL,
    ...(instructions ? { instructions } : {}),
    input: params.messages.map(m => ({ role: m.role, content: toParts(m.content, m.role) })),
    max_output_tokens: params.max_tokens + REASONING_HEADROOM_TOKENS,
    reasoning: { effort: process.env.OPENAI_REASONING_EFFORT || "low" },
    // Disable stored Responses API state; abuse-monitoring retention still applies.
    store: false,
    stream,
  }
}

/** Build the Anthropic SDK error class with the same meaning, so existing error handling applies. */
function apiError(status: number, body: unknown, headers?: Headers): InstanceType<typeof Anthropic.APIError> {
  const err = (body as { error?: { message?: string; code?: string; type?: string } } | undefined)?.error
  const message = [status, err?.code ?? err?.type, err?.message].filter(Boolean).join(" ")
  return Anthropic.APIError.generate(status, body as object | undefined, message, headers)
}

async function post(params: CreateParams, stream: boolean): Promise<Response> {
  const timeoutMs = Number(process.env.OPENAI_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS
  let res: Response
  try {
    res = await fetch(`${process.env.OPENAI_BASE_URL || API_BASE}/responses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY ?? ""}` },
      body: JSON.stringify(buildBody(params, stream)),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new Anthropic.APIConnectionTimeoutError()
    }
    throw new Anthropic.APIConnectionError({ cause: err instanceof Error ? err : undefined })
  }
  if (!res.ok) throw apiError(res.status, await res.json().catch(() => undefined), res.headers)
  return res
}

function outputText(data: OpenAIResponse): string {
  return (data.output ?? [])
    .filter(item => item.type === "message")
    .flatMap(item => item.content ?? [])
    .filter(part => part.type === "output_text" && typeof part.text === "string")
    .map(part => part.text)
    .join("")
}

/** Run a non-streaming request on OpenAI and return it in Anthropic's Message shape. */
export async function openaiCreate(params: CreateParams): Promise<Anthropic.Message> {
  const res = await post(params, false)
  const data = await res.json() as OpenAIResponse
  return {
    id: `openai_${Date.now()}`,
    type: "message",
    role: "assistant",
    model: process.env.OPENAI_MODEL || DEFAULT_MODEL,
    content: [{ type: "text", text: outputText(data), citations: null }],
    stop_reason: data.incomplete_details?.reason === "max_output_tokens" ? "max_tokens" : "end_turn",
    stop_sequence: null,
    usage: { input_tokens: data.usage?.input_tokens ?? 0, output_tokens: data.usage?.output_tokens ?? 0 },
  } as Anthropic.Message
}

/** Stream an OpenAI response as Anthropic-style text delta events. */
export async function openaiStream(params: CreateParams): Promise<AsyncIterable<Anthropic.MessageStreamEvent>> {
  const res = await post(params, true)
  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  return {
    async *[Symbol.asyncIterator]() {
      let buffer = ""
      for (;;) {
        const { done, value } = await reader.read()
        if (value) buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split("\n")
        buffer = done ? "" : lines.pop() ?? ""
        for (const line of lines) {
          if (!line.startsWith("data:")) continue
          const payload = line.slice(5).trim()
          if (!payload || payload === "[DONE]") continue
          const event = JSON.parse(payload) as { type: string; delta?: string; message?: string; response?: { error?: unknown } }
          if (event.type === "response.output_text.delta" && event.delta) {
            yield { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: event.delta } } as Anthropic.MessageStreamEvent
          } else if (event.type === "error" || event.type === "response.failed") {
            throw apiError(500, { error: event.type === "error" ? event : event.response?.error })
          } else if (event.type === "response.completed" || event.type === "response.incomplete") {
            return
          }
        }
        if (done) return
      }
    },
  }
}
