/* eslint-disable @typescript-eslint/no-require-imports -- plain Node CommonJS test script */
const assert = require("node:assert/strict")
const { chromium } = require("playwright-core")
const { encode } = require("next-auth/jwt")

// Protected pages are gated server-side by the JWT session cookie, so the fixture
// login mints a real one signed with the same AUTH_SECRET as the server under test.
async function sessionCookie(origin) {
  const secret = process.env.AUTH_SECRET
  if (!secret) throw new Error("AUTH_SECRET must match the server under test")
  const name = "authjs.session-token"
  const value = await encode({ secret, salt: name, token: { sub: "00000000-0000-4000-8000-000000000001", id: "00000000-0000-4000-8000-000000000001", email: "qa@example.test", name: "QA" } })
  return { name, value, url: origin, httpOnly: true, sameSite: "Lax" }
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] })
  const origin = process.env.TEST_APP_URL || "http://localhost:3000"
  try {
    for (const [index, plan] of ["solo", "small_firm", "pro", "enterprise"].entries()) {
      for (const annual of [false, true]) {
        const context = await browser.newContext()
        const page = await context.newPage()
        let signedIn = false, checkoutCalls = [], activated = false
        await page.route("**/api/**", async route => {
          const path = new URL(route.request().url()).pathname
          let body = {}
          let status = 200
          if (path === "/api/stripe/checkout") {
            if (!signedIn) status = 401
            else {
              checkoutCalls.push(route.request().postDataJSON())
              activated = true
              body = { url: `${origin}/welcome?subscribed=true` }
            }
          } else if (path === "/api/auth/csrf") body = { csrfToken: "local-fixture" }
          else if (path === "/api/auth/providers") body = { credentials: { id: "credentials", name: "credentials", type: "credentials", signinUrl: `${origin}/api/auth/signin/credentials`, callbackUrl: `${origin}/api/auth/callback/credentials` } }
          else if (path === "/api/auth/callback/credentials") {
            signedIn = true
            await context.addCookies([await sessionCookie(origin)])
            body = { url: `${origin}/dashboard` }
          } else if (path === "/api/auth/session") body = signedIn ? { user: { name: "QA", email: "qa@example.test" }, expires: "2099-01-01" } : {}
          else if (path === "/api/settings") body = { user: { name: "QA", subscriptionStatus: activated ? "active" : "inactive" } }
          else if (path === "/api/unsplash/random") body = { url: "/logo.svg" }
          await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })
        })
        await page.goto(`${origin}/pricing`)
        const toggle = page.getByRole("switch", { name: "Toggle annual billing" })
        if (annual) await toggle.click()
        await page.getByRole("button", { name: "Get Started", exact: true }).nth(index + 1).click()
        await page.waitForURL(`**/signup?plan=${plan}&annual=${annual}`)
        // Alternate account creation and existing-user login across all plans.
        if (annual) {
          await page.getByRole("link", { name: "Log in", exact: true }).click()
          await page.waitForURL(`**/login?plan=${plan}&annual=true`)
        }
        await page.getByPlaceholder("Email address").fill("qa@example.test")
        await page.getByPlaceholder(annual ? "Password" : "Password (at least 8 characters)", { exact: true }).fill("fixture-only-password")
        await page.getByRole("button", { name: annual ? "Log in" : "Create account", exact: true }).click()
        await page.getByText("Your subscription is active. Let's get started.", { exact: true }).waitFor()
        assert.equal(new URL(page.url()).pathname, "/welcome")
        assert.deepEqual(checkoutCalls, [{ plan, annual }])
        console.log(`PASS ${plan} ${annual ? "annual/login" : "monthly/signup"}: pricing -> auth -> checkout -> verified welcome`)
        if (plan === "solo" && !annual) await page.screenshot({ path: `${require("node:path").resolve(__dirname, "../../..")}/shots/titlewise-pricing-welcome.png` })
        await context.close()
      }
    }
    {
      // Simulates returning from Stripe via the back button: the page comes back from the
      // back/forward cache still showing "Redirecting..." (headless Chrome skips that cache).
      const page = await browser.newPage()
      await page.route("**/api/stripe/checkout", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ url: "https://checkout.stripe.test/c" }) }))
      // A 204 cancels the navigation and leaves the page in its "Redirecting..." state.
      await page.route("https://checkout.stripe.test/**", route => route.fulfill({ status: 204 }))
      await page.goto(`${origin}/pricing`)
      await page.getByRole("button", { name: "Get Started", exact: true }).nth(2).click()
      await page.getByRole("button", { name: "Redirecting...", exact: true }).waitFor()
      assert.equal(await page.getByRole("switch").isDisabled(), true)
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })))
      await page.getByRole("switch").click({ timeout: 3000 })
      assert.equal(await page.getByRole("switch").getAttribute("aria-checked"), "true")
      assert.equal(await page.getByRole("button", { name: "Get Started", exact: true }).nth(2).isEnabled(), true)
      console.log("PASS back from checkout: buttons and toggle usable again")
      await page.close()
    }
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await page.route("**/api/stripe/checkout", route => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Plan configuration unavailable" }) }))
    await page.goto(`${origin}/pricing?plan=solo&annual=true&resume=1`)
    await page.getByRole("alert").filter({ hasText: "Plan configuration unavailable" }).waitFor()
    assert.equal(await page.getByRole("switch").getAttribute("aria-checked"), "true")
    assert.equal(await page.getByRole("button", { name: "Get Started", exact: true }).nth(1).isEnabled(), true)
    await page.screenshot({ path: `${require("node:path").resolve(__dirname, "../../..")}/shots/titlewise-pricing-mobile.png`, fullPage: true })
    console.log("PASS checkout failure: annual selection retained, error visible, retry enabled (390px)")
  } finally {
    await browser.close()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
