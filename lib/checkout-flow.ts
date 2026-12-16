import { PLANS, type PlanKey } from "./plans"

export function checkoutIntent(search: string): { plan: PlanKey; annual: boolean } | null {
  const params = new URLSearchParams(search)
  const plan = params.get("plan")
  return plan && Object.hasOwn(PLANS, plan)
    ? { plan: plan as PlanKey, annual: params.get("annual") === "true" }
    : null
}

export function billingAmount(plan: PlanKey, annual: boolean): number {
  return annual ? PLANS[plan].price * 12 * 80 : PLANS[plan].price * 100
}

export function billingReturnPath(search: string, page = "/pricing"): string {
  const intent = checkoutIntent(search)
  return intent ? `${page}?plan=${intent.plan}&annual=${intent.annual}` : page
}

export async function checkoutDestination(plan: string, annual: boolean): Promise<string> {
  const res = await fetch("/api/stripe/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ plan, annual }),
  })
  if (res.status === 401 || res.redirected) {
    return billingReturnPath(`plan=${plan}&annual=${annual}`, "/signup")
  }
  const data = await res.json().catch(() => null)
  if (!res.ok || typeof data?.url !== "string" || !data.url) {
    throw new Error(data?.error || "Could not start checkout. Please try again or email hello@titlewise.app.")
  }
  return data.url
}
