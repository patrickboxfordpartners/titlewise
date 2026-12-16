import { requireAuth } from "@/lib/auth-helpers"
import { NextRequest } from "next/server"
import { db } from "@/lib/db"
import { chatMessages, matters } from "@/lib/db/schema"
import { eq, and, desc, gt, count } from "drizzle-orm"
import { z } from "zod"
import { getOrCreateUser, checkSubscriptionAccess } from "@/lib/db/get-user"
import { buildSystemPrompt } from "@/lib/neil/system-prompt"
import { streamChat, type AisaMessage, type AisaToolCall } from "@/lib/neil/aisa"
import { NEIL_TOOLS, executeTool, type ToolContext } from "@/lib/neil/tools"
import { logger } from "@/lib/logger"

export const dynamic = "force-dynamic"
export const maxDuration = 120

const RATE_LIMIT_WINDOW_MS = 60_000
const RATE_LIMIT_MAX = 10
const MAX_MESSAGE_LENGTH = 8_000

const bodySchema = z.object({
  matterId: z.string().uuid(),
  message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
})

function jsonError(error: string, status: number): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

/**
 * Count the user's chat messages in the last minute. The count lives in the database,
 * so the limit holds across serverless instances. Fails open like lib/rate-limit.
 */
async function isChatRateLimited(userId: string): Promise<boolean> {
  try {
    const [row] = await db.select({ n: count() }).from(chatMessages)
      .where(and(
        eq(chatMessages.userId, userId),
        eq(chatMessages.role, "user"),
        gt(chatMessages.createdAt, new Date(Date.now() - RATE_LIMIT_WINDOW_MS)),
      ))
    return (row?.n ?? 0) >= RATE_LIMIT_MAX
  } catch (err) {
    logger.warn("chat/stream", "Rate limit check failed; allowing request", { error: String(err) })
    return false
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await requireAuth()
    if (!userId) return jsonError("Unauthorized", 401)

    const user = await getOrCreateUser(userId)
    const access = await checkSubscriptionAccess(user)
    if (!access.allowed) return jsonError(access.message, 403)

    const parsed = bodySchema.safeParse(await req.json().catch(() => null))
    if (!parsed.success) return jsonError("matterId (uuid) and a non-empty message are required", 400)
    const { matterId, message } = parsed.data

    const [matter] = await db.select().from(matters)
      .where(and(eq(matters.id, matterId), eq(matters.userId, user.id)))
      .limit(1)

    if (!matter) return jsonError("Matter not found", 403)

    if (await isChatRateLimited(user.id)) {
      return jsonError("Too many requests. Try again in a minute.", 429)
    }

    const systemPrompt = await buildSystemPrompt(matterId, user.id)

    const history = await db.select().from(chatMessages)
      .where(eq(chatMessages.matterId, matterId))
      .orderBy(desc(chatMessages.createdAt))
      .limit(50)

    // Persist the user turn before streaming so concurrent requests count toward the rate limit.
    await db.insert(chatMessages).values({ matterId, userId: user.id, role: "user", content: message })

    const historyMessages: AisaMessage[] = history.reverse().flatMap(msg => {
      const base: AisaMessage = { role: msg.role as AisaMessage["role"], content: msg.content }
      if (msg.role === "assistant" && msg.toolCalls) {
        base.tool_calls = msg.toolCalls as AisaToolCall[]
      }
      return [base]
    })

    const messages: AisaMessage[] = [
      { role: "system", content: systemPrompt },
      ...historyMessages,
      { role: "user", content: message },
    ]

    const toolCtx: ToolContext = {
      matterId,
      userId: user.id,
      userName: user.name ?? "Attorney",
      userEmail: user.email,
    }

    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      async start(controller) {
        function send(event: string, data: Record<string, unknown>) {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        }

        try {
          let fullContent = ""
          let toolCallsAccumulator: Array<{ id: string; name: string; arguments: string }> = []
          let currentToolArgs: Record<string, string> = {}
          let depth = 0

          async function runStream(msgs: AisaMessage[]): Promise<void> {
            if (++depth > 10) {
              send("error", { message: "Too many tool iterations. Try a simpler request." })
              return
            }
            const chunks = streamChat(msgs, NEIL_TOOLS)

            for await (const chunk of chunks) {
              switch (chunk.type) {
                case "token":
                  fullContent += chunk.content
                  send("token", { content: chunk.content })
                  break

                case "tool_call_start":
                  currentToolArgs[chunk.id] = ""
                  toolCallsAccumulator.push({ id: chunk.id, name: chunk.name, arguments: "" })
                  send("tool_start", { name: chunk.name, id: chunk.id })
                  break

                case "tool_call_args":
                  currentToolArgs[chunk.id] = (currentToolArgs[chunk.id] || "") + chunk.args
                  break

                case "tool_call_end": {
                  const tc = toolCallsAccumulator.find(t => t.id === chunk.id)
                  if (tc) tc.arguments = currentToolArgs[chunk.id] || ""
                  break
                }

                case "done":
                  break
              }
            }

            if (toolCallsAccumulator.length > 0) {
              const toolResults: AisaMessage[] = []

              for (const tc of toolCallsAccumulator) {
                let args: Record<string, unknown> = {}
                try { args = JSON.parse(tc.arguments) } catch {}

                const result = await executeTool(tc.name, args, toolCtx)
                send("tool_result", { id: tc.id, name: tc.name, summary: result.slice(0, 200) })

                toolResults.push({
                  role: "tool",
                  content: result,
                  tool_call_id: tc.id,
                })
              }

              const assistantMsg: AisaMessage = {
                role: "assistant",
                content: fullContent || null,
                tool_calls: toolCallsAccumulator.map(tc => ({
                  id: tc.id,
                  type: "function" as const,
                  function: { name: tc.name, arguments: tc.arguments },
                })),
              }

              const continuationMessages = [...msgs, assistantMsg, ...toolResults]
              toolCallsAccumulator = []
              currentToolArgs = {}
              fullContent = ""

              await runStream(continuationMessages)
            }
          }

          await runStream(messages)

          send("done", {})

          // Tool results are not stored, so persisting tool_calls would leave an unanswered
          // tool call in the next request's history; store only the final text.
          await db.insert(chatMessages).values({
            matterId, userId: user.id, role: "assistant", content: fullContent || null, toolCalls: null,
          })
        } catch (err) {
          logger.error("chat/stream", "Stream failed", { matterId, error: String(err) })
          send("error", { message: "Something went wrong. Try again." })
        } finally {
          controller.close()
        }
      },
    })

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    })
  } catch (err) {
    logger.error("chat/stream", "Request failed", { error: String(err) })
    return jsonError("Something went wrong. Try again.", 500)
  }
}
