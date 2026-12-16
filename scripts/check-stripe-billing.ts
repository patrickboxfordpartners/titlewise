#!/usr/bin/env tsx
/**
 * Read-only check of the Stripe billing configuration the checkout route depends on.
 *
 * Usage (production values pulled from Vercel, never committed):
 *   vercel env pull .env.production.local --environment=production
 *   npx tsx --env-file=.env.production.local scripts/check-stripe-billing.ts
 *
 * Prints no secrets. Exits 1 when any plan cannot be checked out.
 */
import Stripe from "stripe"
import { PLANS, type PlanKey } from "../lib/plans"
import { billingAmount } from "../lib/checkout-flow"

const ENV_NAMES: Record<PlanKey, [string, string]> = {
  solo: ["STRIPE_SOLO_PRICE_ID", "STRIPE_SOLO_ANNUAL_PRICE_ID"],
  small_firm: ["STRIPE_SMALL_FIRM_PRICE_ID", "STRIPE_SMALL_FIRM_ANNUAL_PRICE_ID"],
  pro: ["STRIPE_PRO_PRICE_ID", "STRIPE_PRO_ANNUAL_PRICE_ID"],
  enterprise: ["STRIPE_ENTERPRISE_PRICE_ID", "STRIPE_ENTERPRISE_ANNUAL_PRICE_ID"],
}

let failures = 0
let sensitive = 0
const fail = (msg: string) => { failures++; console.log(`  FAIL ${msg}`) }
const ok = (msg: string) => console.log(`  ok   ${msg}`)

async function main() {
  const key = process.env.STRIPE_SECRET_KEY?.trim() ?? ""
  if (key === "[SENSITIVE]") {
    console.log("FAIL STRIPE_SECRET_KEY is Sensitive in Vercel; export the live key in your shell before running this")
    process.exit(1)
  }
  if (!key) { console.log("FAIL STRIPE_SECRET_KEY is not set"); process.exit(1) }
  const live = key.startsWith("sk_live_") || key.startsWith("rk_live_")
  console.log(`Stripe key mode: ${live ? "live" : "test"}`)

  console.log("\nApp URL")
  const rawUrl = process.env.NEXT_PUBLIC_APP_URL?.trim()
  try {
    const url = new URL(rawUrl ?? "")
    if (!["https:", "http:"].includes(url.protocol)) throw new Error()
    ok(`NEXT_PUBLIC_APP_URL origin ${url.origin}`)
  } catch {
    fail("NEXT_PUBLIC_APP_URL is missing or not an http(s) URL; Stripe rejects the success/cancel URLs")
  }

  const stripe = new Stripe(key)

  for (const planKey of Object.keys(PLANS) as PlanKey[]) {
    console.log(`\n${PLANS[planKey].name}`)
    for (const annual of [false, true]) {
      const envName = ENV_NAMES[planKey][annual ? 1 : 0]
      const label = `${envName} (${annual ? "annual" : "monthly"})`
      const priceId = process.env[envName]?.trim() ?? ""
      if (!priceId) { fail(`${label} is not set`); continue }
      if (priceId === "[SENSITIVE]") {
        // Vercel never returns Sensitive values from `vercel env pull`; only a deployed app can read them.
        sensitive++
        console.log(`  skip ${label} is set but Sensitive, so its value can't be checked here`)
        continue
      }
      try {
        const price = await stripe.prices.retrieve(priceId, { expand: ["product"] })
        const product = price.product as Stripe.Product | Stripe.DeletedProduct
        const problems: string[] = []
        if (price.livemode !== live) problems.push(`price is ${price.livemode ? "live" : "test"} mode but key is ${live ? "live" : "test"}`)
        if (!price.active) problems.push("price is archived")
        if ("deleted" in product && product.deleted) problems.push("product is deleted")
        else if (!(product as Stripe.Product).active) problems.push("product is archived")
        if (price.currency !== "usd") problems.push(`currency ${price.currency}, expected usd`)
        const expected = billingAmount(planKey, annual)
        if (price.unit_amount !== expected) problems.push(`amount ${price.unit_amount}, expected ${expected} cents`)
        const interval = annual ? "year" : "month"
        if (price.recurring?.interval !== interval || price.recurring.interval_count !== 1) {
          problems.push(`interval ${price.recurring?.interval_count ?? "?"} ${price.recurring?.interval ?? "one-time"}, expected 1 ${interval}`)
        }
        if (problems.length) fail(`${label} ${priceId}: ${problems.join("; ")}`)
        else ok(`${label} ${priceId}`)
      } catch (err) {
        const e = err as { code?: string; type?: string; message: string }
        fail(`${label} ${priceId}: ${e.code ?? e.type ?? "error"} - ${e.message}`)
      }
    }
  }

  console.log("\nCustomer portal (used when a subscriber clicks a plan)")
  try {
    const configs = await stripe.billingPortal.configurations.list({ limit: 10, active: true })
    if (configs.data.some(c => c.is_default)) ok("default portal configuration exists")
    else fail("no default customer portal configuration; save one in Stripe Dashboard > Settings > Billing > Customer portal")
  } catch (err) {
    fail(`could not list portal configurations: ${(err as Error).message}`)
  }

  if (failures) console.log(`\n${failures} problem(s) found.`)
  else if (sensitive) console.log(`\nNo problems found. ${sensitive} Sensitive price ID(s) could not be read here; confirm those plans on the deployed site.`)
  else console.log("\nAll plans can be checked out.")
  process.exit(failures ? 1 : 0)
}

main()
