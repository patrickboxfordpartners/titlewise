/* eslint-disable @typescript-eslint/no-require-imports -- plain Node CommonJS test script */
const { readFileSync } = require("node:fs")
const { resolve, dirname } = require("node:path")
const assert = require("node:assert/strict")
const { test } = require("node:test")
const ts = require("typescript")
const bcrypt = require("bcryptjs")

const root = resolve(__dirname, "..")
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

// Stored the way older accounts may have been saved: mixed case.
function fixture(storedEmail) {
  const rows = []
  const lookups = []
  const sql = (strings, ...values) => ({ strings: [...strings], values })
  const db = {
    query: { users: { findFirst: async ({ where }) => {
      const needle = where.values[1]
      lookups.push(needle)
      return rows.find(r => r.email.toLowerCase() === needle)
    } } },
    insert: () => ({ values: v => ({ returning: async () => { const row = { id: "u1", ...v }; rows.push(row); return [row] } }) }),
  }
  let config
  const mocks = {
    "@/lib/db": { db },
    "@/lib/db/schema": { users: { email: "email" } },
    "drizzle-orm": { sql },
    "@/lib/postmark": { notifySignup: async () => {} },
    "next/server": { NextResponse: { json: (body, init) => ({ status: init?.status ?? 200, body }) }, after: () => {} },
    "next-auth": { __esModule: true, default: cfg => { config = cfg; return {} } },
    "next-auth/providers/credentials": { __esModule: true, default: opts => opts },
    bcryptjs: { __esModule: true, default: bcrypt },
    "@auth/drizzle-adapter": { DrizzleAdapter: () => ({}) },
  }
  load("auth.ts", mocks)
  return {
    rows, lookups,
    authorize: creds => config.providers[0].authorize(creds),
    signup: body => load("app/api/auth/signup/route.ts", mocks).POST({ json: async () => body }),
    async seed(password) { rows.push({ id: "u0", email: storedEmail, name: "Existing", passwordHash: await bcrypt.hash(password, 4) }) },
  }
}

test("login ignores capitals and surrounding spaces in the email", async () => {
  const f = fixture("Patrick@Example.com")
  await f.seed("correct-horse")
  for (const typed of ["patrick@example.com", "Patrick@Example.com", "  PATRICK@example.COM "]) {
    const user = await f.authorize({ email: typed, password: "correct-horse" })
    assert.equal(user?.id, "u0", `login as ${JSON.stringify(typed)}`)
  }
  assert.ok(f.lookups.every(e => e === "patrick@example.com"))
  assert.equal(await f.authorize({ email: "patrick@example.com", password: "wrong" }), null)
  assert.equal(await f.authorize({ email: "", password: "correct-horse" }), null)
})

test("accounts with no saved password cannot log in", async () => {
  const f = fixture("legacy@example.com")
  f.rows.push({ id: "u9", email: "legacy@example.com", passwordHash: null })
  assert.equal(await f.authorize({ email: "legacy@example.com", password: "anything" }), null)
})

test("signup stores a normalized email and blocks case-only duplicates", async () => {
  const f = fixture("Patrick@Example.com")
  await f.seed("x")
  const dup = await f.signup({ email: " patrick@EXAMPLE.com", password: "pw-123456" })
  assert.equal(dup.status, 400)
  const ok = await f.signup({ email: "  New.User@Example.COM ", password: "pw-123456" })
  assert.equal(ok.status, 200)
  assert.equal(f.rows.at(-1).email, "new.user@example.com")
  assert.equal((await f.authorize({ email: "NEW.USER@example.com", password: "pw-123456" }))?.email, "new.user@example.com")
})
