import { NextResponse, after } from "next/server"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { sql } from "drizzle-orm"
import { normalizeEmail } from "@/lib/normalize-email"
import bcrypt from "bcryptjs"
import { notifySignup } from "@/lib/postmark"

export async function POST(req: Request) {
  try {
    const { email: rawEmail, password, name, firmName } = await req.json()
    const email = normalizeEmail(rawEmail)

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      )
    }

    // Check if user exists
    const existingUser = await db.query.users.findFirst({
      where: sql`lower(${users.email}) = ${email}`
    })

    if (existingUser) {
      return NextResponse.json(
        { error: "Email already registered" },
        { status: 400 }
      )
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 10)

    // Create user
    const [newUser] = await db.insert(users).values({
      email,
      passwordHash,
      name: name || null,
      firmName: firmName || null,
      subscriptionStatus: "inactive",
    }).returning()

    after(() => notifySignup({
      kind: "signup",
      email: newUser.email,
      name: newUser.name,
      details: { Firm: newUser.firmName, Source: "/api/auth/signup" },
    }))

    return NextResponse.json({
      success: true,
      user: {
        id: newUser.id,
        email: newUser.email,
        name: newUser.name,
      }
    })
  } catch (error) {
    console.error("Signup error:", error)
    return NextResponse.json(
      { error: "Failed to create account" },
      { status: 500 }
    )
  }
}
