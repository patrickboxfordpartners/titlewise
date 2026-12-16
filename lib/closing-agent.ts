import { z } from "zod"

export const closingReportSchema = z.object({
  overall_status: z.enum(["on_track", "needs_attention", "at_risk", "critical"]),
  status_summary: z.string(),
  immediate_actions: z.array(z.object({
    action: z.string(),
    assigned_to: z.string().default(""),
    urgency: z.string().default(""),
    reason: z.string().default(""),
  })).default([]),
  blockers: z.array(z.object({
    item: z.string(),
    impact: z.string().default(""),
    resolution: z.string().default(""),
  })).default([]),
  checklist_updates: z.array(z.object({
    item_title: z.string(),
    suggested_status: z.enum(["in_progress", "complete"]),
    reason: z.string().default(""),
  })).default([]),
  draft_status_email: z.object({
    subject: z.string(),
    body: z.string(),
  }).optional(),
  risk_flags: z.array(z.string()).default([]),
})

export type ClosingReport = z.infer<typeof closingReportSchema>
export type ChecklistUpdate = ClosingReport["checklist_updates"][number]

/** Parse model output into a validated report, or null when it is not valid JSON matching the schema. */
export function parseClosingReport(raw: string): ClosingReport | null {
  const start = raw.indexOf("{")
  const end = raw.lastIndexOf("}")
  if (start === -1 || end <= start) return null
  let json: unknown
  try {
    json = JSON.parse(raw.slice(start, end + 1))
  } catch {
    return null
  }
  const parsed = closingReportSchema.safeParse(json)
  return parsed.success ? parsed.data : null
}

type ChecklistItemLike = { id: string; title: string; status: string | null }

export type PlannedChecklistChange = {
  itemId: string
  status: "in_progress" | "complete"
  update: ChecklistUpdate
}

const ALLOWED_TRANSITIONS: Record<string, ReadonlyArray<ChecklistUpdate["suggested_status"]>> = {
  pending: ["in_progress", "complete"],
  in_progress: ["complete"],
}

function normalizeTitle(title: string): string {
  return title.replace(/\s+/g, " ").trim().toLowerCase()
}

/**
 * Match model-suggested updates to checklist items. Only exact (whitespace- and
 * case-insensitive) title matches are applied, items never move backwards, and a
 * title shared by several items is skipped because the target is ambiguous.
 */
export function planChecklistChanges(
  items: ReadonlyArray<ChecklistItemLike>,
  updates: ReadonlyArray<ChecklistUpdate>,
): PlannedChecklistChange[] {
  const byTitle = new Map<string, ChecklistItemLike[]>()
  for (const item of items) {
    const key = normalizeTitle(item.title)
    byTitle.set(key, [...(byTitle.get(key) ?? []), item])
  }

  const changes: PlannedChecklistChange[] = []
  const touched = new Set<string>()
  for (const update of updates) {
    const matches = byTitle.get(normalizeTitle(update.item_title)) ?? []
    if (matches.length !== 1) continue
    const item = matches[0]
    if (touched.has(item.id)) continue
    const allowed = ALLOWED_TRANSITIONS[item.status ?? "pending"] ?? []
    if (!allowed.includes(update.suggested_status)) continue
    touched.add(item.id)
    changes.push({ itemId: item.id, status: update.suggested_status, update })
  }
  return changes
}
