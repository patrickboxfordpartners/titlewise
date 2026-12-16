/* eslint-disable @typescript-eslint/no-require-imports -- plain Node CommonJS test script */
const { readFileSync } = require("node:fs")
const { resolve, dirname } = require("node:path")
const assert = require("node:assert/strict")
const { test } = require("node:test")
const ts = require("typescript")

const root = resolve(__dirname, "..")
const plans = ["solo", "small_firm", "pro", "enterprise"]
for (const plan of plans) {
  process.env[`STRIPE_${plan.toUpperCase()}_PRICE_ID`] = `price_${plan}`
  process.env[`STRIPE_${plan.toUpperCase()}_ANNUAL_PRICE_ID`] = `price_${plan}_annual`
}
process.env.NEXT_PUBLIC_APP_URL = " https://titlewise.test/ \n"

function load(file, mocks, cache = new Map()) {
  const path = resolve(root, file)
  if (cache.has(path)) return cache.get(path).exports
  const mod = { exports: {} }
  cache.set(path, mod)
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const localRequire = name => {
    if (Object.hasOwn(mocks, name)) return mocks[name]
    if (name.startsWith("@/")) return load(`${name.slice(2)}.ts`, mocks, cache)
    if (name.startsWith(".")) return load(`${resolve(dirname(path), name)}.ts`, mocks, cache)
    return require(name)
  }
  new Function("require", "module", "exports", code)(localRequire, mod, mod.exports)
  return mod.exports
}

function fixture() {
  const user = { id: "00000000-0000-4000-8000-000000000001", email: "qa@example.test", name: "QA", subscriptionStatus: "inactive", stripeCustomerId: null, stripeSubscriptionId: null }
  const events = new Set()
  const users = { id: "userId" }
  const processedEvents = { id: "eventId" }
  let event, checkout, priceOverride, authId = user.id
  let failCheckout = false
  const db = {
    query: { users: { findFirst: async () => user } },
    select: () => ({ from: table => ({ where: condition => ({
      limit: async () => table === processedEvents && events.has(condition.value) ? [{ id: condition.value }] : [],
    }) }) }),
    update: () => ({ set: values => ({ where: async condition => {
      assert.equal(condition.value, user.id)
      Object.assign(user, values)
    } }) }),
    insert: () => ({ values: values => {
      events.add(values.id)
      return { onConflictDoNothing: async () => {} }
    } }),
    delete: () => ({ where: async condition => { events.delete(condition.value) } }),
  }
  const stripe = {
    prices: { retrieve: async id => priceOverride || {
      active: true, currency: "usd",
      unit_amount: ({ solo: 14900, small_firm: 34900, pro: 59900, enterprise: 99900 })[id.replace("price_", "").replace("_annual", "")] * (id.endsWith("_annual") ? 9.6 : 1),
      recurring: { interval: id.endsWith("_annual") ? "year" : "month", interval_count: 1 },
    } },
    customers: {
      create: async () => ({ id: "cus_qa" }),
      retrieve: async id => {
        if (id === "cus_other_mode") throw Object.assign(new Error("No such customer"), { code: "resource_missing" })
        if (id === "cus_outage") throw Object.assign(new Error("API down"), { type: "StripeAPIError" })
        return id === "cus_deleted" ? { id, deleted: true } : { id }
      },
    },
    checkout: { sessions: { create: async data => {
      if (failCheckout) throw new Error("Provider failure")
      checkout = data
      return { url: "https://checkout.stripe.com/c/test" }
    } } },
    billingPortal: { sessions: { create: async () => ({ url: "https://billing.stripe.com/test" }) } },
    webhooks: { constructEvent: () => event },
  }
  const mocks = {
    "@/lib/auth-helpers": { requireAuth: async () => authId },
    "@/lib/db/get-user": { getOrCreateUser: async () => user },
    "@/lib/db": { db }, "@/lib/db/schema": { users, processedEvents },
    "@/lib/stripe": { stripe },
    "@/lib/logger": { logger: { info() {}, error() {} } },
    "@/lib/email/drip": { sendDripEmail: async () => {} },
    "@/lib/db/errors": { isUniqueViolation: () => false },
    "drizzle-orm": { eq: (column, value) => ({ column, value }) },
  }
  const post = load("app/api/stripe/checkout/route.ts", mocks).POST
  const webhook = load("app/api/stripe/webhook/route.ts", mocks).POST
  return {
    user, events, post,
    get checkout() { return checkout },
    set auth(value) { authId = value },
    set price(value) { priceOverride = value },
    set fail(value) { failCheckout = value },
    deliver: async (type, object, id = `evt_${events.size}`) => {
      event = { id, type, data: { object } }
      return webhook(new Request("https://titlewise.test/api/stripe/webhook", { method: "POST", body: "{}", headers: { "stripe-signature": "isolated" } }))
    },
  }
}
function request(body) {
  return new Request("https://titlewise.test/api/stripe/checkout", { method: "POST", body: JSON.stringify(body) })
}

for (const plan of plans) for (const annual of [false, true]) {
  test(`${plan} ${annual ? "annual" : "monthly"} checkout through activation and cancellation`, async () => {
    const f = fixture()
    const res = await f.post(request({ plan, annual }))
    assert.equal(res.status, 200)
    assert.match((await res.json()).url, /checkout.stripe.com/)
    assert.equal(f.checkout.line_items[0].price, `price_${plan}${annual ? "_annual" : ""}`)
    assert.deepEqual(f.checkout.metadata, { userId: f.user.id, plan })
    assert.deepEqual(f.checkout.subscription_data.metadata, f.checkout.metadata)
    assert.equal(f.user.stripeCustomerId, "cus_qa")
    assert.equal(f.checkout.success_url, "https://titlewise.test/welcome?subscribed=true")
    assert.equal(f.checkout.cancel_url, `https://titlewise.test/pricing?plan=${plan}&annual=${annual}`)
    const completed = { metadata: f.checkout.metadata, customer: "cus_qa", subscription: "sub_qa" }
    assert.equal((await f.deliver("checkout.session.completed", completed, "evt_complete")).status, 200)
    assert.equal(f.user.subscriptionStatus, "active")
    assert.equal(f.user.subscriptionTier, plan)
    const duplicate = await f.deliver("checkout.session.completed", completed, "evt_complete")
    assert.equal((await duplicate.json()).duplicate, true)
    const portal = await f.post(request({ plan, annual }))
    assert.match((await portal.json()).url, /billing.stripe.com/)
    assert.equal((await f.deliver("customer.subscription.updated", { metadata: completed.metadata, status: "past_due", items: { data: [{ price: { id: "price_updated" } }] } }, "evt_update")).status, 200)
    assert.equal(f.user.subscriptionStatus, "past_due")
    assert.equal((await f.deliver("customer.subscription.deleted", { metadata: completed.metadata }, "evt_delete")).status, 200)
    assert.equal(f.user.subscriptionStatus, "canceled")
  })
}

test("rejects invalid input, unauthenticated calls, bad prices, and provider failures", async () => {
  const f = fixture()
  assert.equal((await f.post(request({ plan: "bad" }))).status, 400)
  f.auth = null
  assert.equal((await f.post(request({ plan: "solo" }))).status, 401)
  f.auth = f.user.id
  for (const price of [
    { active: true, currency: "usd", unit_amount: 11920, recurring: { interval: "month", interval_count: 1 } },
    { active: false, currency: "usd", unit_amount: 14900, recurring: { interval: "month", interval_count: 1 } },
  ]) {
    f.price = price
    assert.equal((await f.post(request({ plan: "solo", annual: true }))).status, 503)
    assert.equal(f.checkout, undefined)
  }
  f.price = null
  f.fail = true
  assert.equal((await f.post(request({ plan: "solo" }))).status, 500)
})

for (const stale of ["cus_other_mode", "cus_deleted"]) {
  test(`replaces unusable saved customer ${stale} instead of failing checkout`, async () => {
    const f = fixture()
    f.user.stripeCustomerId = stale
    const res = await f.post(request({ plan: "solo" }))
    assert.equal(res.status, 200)
    assert.equal(f.checkout.customer, "cus_qa")
    assert.equal(f.user.stripeCustomerId, "cus_qa")
  })
}

test("reuses a valid saved customer and fails closed on other Stripe errors", async () => {
  const f = fixture()
  f.user.stripeCustomerId = "cus_existing"
  assert.equal((await f.post(request({ plan: "pro" }))).status, 200)
  assert.equal(f.checkout.customer, "cus_existing")
  const g = fixture()
  g.user.stripeCustomerId = "cus_outage"
  assert.equal((await g.post(request({ plan: "pro" }))).status, 500)
  assert.equal(g.checkout, undefined)
})

test("legacy clerkId checkout metadata still activates the current UUID account", async () => {
  const f = fixture()
  await f.deliver("checkout.session.completed", { metadata: { clerkId: f.user.id, plan: "solo" }, customer: "cus_qa", subscription: "sub_qa" })
  assert.equal(f.user.subscriptionStatus, "active")
})

test("billing intent survives login and does not accept arbitrary redirects", async () => {
  const { billingReturnPath, billingAmount } = load("lib/checkout-flow.ts", {})
  assert.equal(billingReturnPath("plan=pro&annual=true", "/login"), "/login?plan=pro&annual=true")
  assert.equal(billingReturnPath("plan=https://evil.test", "/login"), "/login")
  assert.equal(billingAmount("solo", true), 143040)
})
