import { requireAuth } from "@/lib/auth-helpers"
import { NextRequest, NextResponse } from "next/server"
import { z } from "zod/v4"
import { stripe } from "@/lib/stripe"
import { PLANS, type PlanKey } from "@/lib/plans"
import { getOrCreateUser } from "@/lib/db/get-user"
import { logger } from "@/lib/logger"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { eq } from "drizzle-orm"
import { billingAmount } from "@/lib/checkout-flow"

const requestSchema = z.object({
  plan: z.enum(["solo", "small_firm", "pro", "enterprise"] as const),
  annual: z.boolean().optional().default(false),
})

export async function POST(req: NextRequest) {
  const userId = await requireAuth()
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 })
  }

  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid plan selected" }, { status: 400 })
  }

  const planKey = parsed.data.plan as PlanKey
  const plan = PLANS[planKey]
  const priceId = (parsed.data.annual ? plan.annualPriceId : plan.monthlyPriceId).trim()
  if (!priceId) {
    return NextResponse.json({ error: "This billing option is not configured. Please contact hello@titlewise.app." }, { status: 503 })
  }

  try {
    const user = await getOrCreateUser(userId)
    const rawUrl = process.env.NEXT_PUBLIC_APP_URL?.trim()
    if (!rawUrl) throw new Error("NEXT_PUBLIC_APP_URL is required")
    const appUrl = new URL(rawUrl)
    if (!["https:", "http:"].includes(appUrl.protocol)) throw new Error("Invalid app URL")
    const origin = appUrl.origin

    if (user.stripeSubscriptionId && user.subscriptionStatus !== "canceled") {
      const portal = await stripe.billingPortal.sessions.create({
        customer: user.stripeCustomerId!,
        return_url: `${origin}/settings`,
      })
      return NextResponse.json({ url: portal.url })
    }

    const price = await stripe.prices.retrieve(priceId)
    if (!price.active || price.currency !== "usd" ||
        price.unit_amount !== billingAmount(planKey, parsed.data.annual) ||
        price.recurring?.interval !== (parsed.data.annual ? "year" : "month") ||
        price.recurring.interval_count !== 1) {
      return NextResponse.json({ error: "This plan's billing configuration does not match the advertised price. Please contact hello@titlewise.app." }, { status: 503 })
    }

    let customerId = user.stripeCustomerId
    if (customerId) {
      // A customer ID saved under the other Stripe mode (test vs live) or deleted in the
      // dashboard makes Checkout fail with resource_missing, so drop it and create a new one.
      try {
        const existing = await stripe.customers.retrieve(customerId)
        if (existing.deleted) customerId = null
      } catch (err) {
        if ((err as { code?: string }).code !== "resource_missing") throw err
        customerId = null
      }
    }
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: user.name ?? undefined,
        metadata: { userId: user.id },
      }, { idempotencyKey: `titlewise-customer-${user.id}-${user.stripeCustomerId ?? "new"}` })
      customerId = customer.id
      await db.update(users).set({ stripeCustomerId: customerId, updatedAt: new Date() })
        .where(eq(users.id, user.id))
    }

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/welcome?subscribed=true`,
      cancel_url: `${origin}/pricing?plan=${planKey}&annual=${parsed.data.annual}`,
      allow_promotion_codes: true,
      subscription_data: {
        metadata: { plan: planKey, userId: user.id },
        description: `TITLEwise ${plan.name} - ${plan.description}`,
      },
      metadata: { userId: user.id, plan: planKey },
      client_reference_id: user.id,
      billing_address_collection: "auto",
      customer_update: {
        address: "auto",
        name: "auto",
      },
      phone_number_collection: {
        enabled: true,
      },
      custom_text: {
        submit: {
          message: "Start your TITLEwise subscription today. Cancel anytime.",
        },
      },
    })

    if (!session.url) throw new Error("Checkout returned no hosted URL")
    return NextResponse.json({ url: session.url })
  } catch (err) {
    const stripeErr = err as { type?: string; code?: string; param?: string; requestId?: string }
    logger.error("stripe/checkout", "Checkout session error", {
      error: String(err),
      plan: parsed.data.plan,
      annual: parsed.data.annual,
      stripeType: stripeErr.type,
      stripeCode: stripeErr.code,
      stripeParam: stripeErr.param,
      stripeRequestId: stripeErr.requestId,
    })
    return NextResponse.json({ error: "Failed to create checkout session" }, { status: 500 })
  }
}
