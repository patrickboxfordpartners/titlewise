import Anthropic from "@anthropic-ai/sdk"

export type AiFailure = { status: number; message: string; reason: string }

/** Turn an AI provider error into a safe, user-facing message plus a short reason code for logs. */
export function describeAiError(err: unknown): AiFailure {
  if (err instanceof Anthropic.APIConnectionTimeoutError) {
    return { status: 504, reason: "timeout", message: "The AI service took too long to respond. Please try again." }
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return { status: 502, reason: "connection", message: "Couldn't reach the AI service. Please try again in a moment." }
  }
  if (err instanceof Anthropic.APIError) {
    const detail = err.message.toLowerCase()
    if (err.status === 401 || err.status === 403) {
      return { status: 502, reason: `auth_${err.status}`, message: "The AI service rejected TITLEwise's API key. Please contact support." }
    }
    // Anthropic reports this as a 400 "credit balance" error; OpenAI as a 429 with a billing code.
    if (/credit balance|credit_balance_exhausted|insufficient_quota|billing_hard_limit/.test(detail)) {
      return { status: 502, reason: "no_credits", message: "The AI service account is out of credits. Please contact support." }
    }
    if (err.status === 429) {
      return { status: 503, reason: "rate_limited", message: "The AI service is handling too many requests. Please try again in a minute." }
    }
    if (err.status === 529 || (err.status !== undefined && err.status >= 500)) {
      return { status: 503, reason: `provider_${err.status}`, message: "The AI service is temporarily overloaded. Please try again in a minute." }
    }
    return { status: 502, reason: `provider_${err.status ?? "unknown"}`, message: "The AI service returned an error. Please try again or contact support." }
  }
  return { status: 502, reason: "unknown", message: "Agent analysis failed. Please try again." }
}
