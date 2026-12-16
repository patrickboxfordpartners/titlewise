import { Metadata } from "next"
import LandingNav from "@/components/landing/LandingNav"
import LandingFooter from "@/components/landing/LandingFooter"
import Breadcrumbs from "@/components/landing/Breadcrumbs"

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "Learn how TITLEwise collects, uses, and protects your personal information.",
}

/** Render the privacy policy and information about user data rights. */
export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background">
      <LandingNav />

      <div className="mx-auto max-w-3xl px-6 pt-32 pb-20 lg:px-8">
        <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Privacy Policy" }]} />
        <p className="text-xs font-normal uppercase tracking-wider text-primary mt-8">Legal</p>
        <h1 className="mt-3 text-5xl font-light tracking-[-1.4px] text-foreground">Privacy Policy</h1>
        <p className="mt-4 text-sm font-light text-muted-foreground">Last updated: December 16, 2026</p>

        <div className="mt-12 space-y-8 text-foreground font-light leading-relaxed">

          <p>Boxford Partners LLC DBA TITLEwise (&quot;TITLEwise,&quot; &quot;we,&quot; &quot;us,&quot; or &quot;our&quot;) operates titlewise.app and the associated AI-powered closing platform. This Privacy Policy explains what information we collect, how we use it, and your rights with respect to it.</p>

          <div>
            <h2 className="mb-3 text-[22px] font-light tracking-[-0.22px] text-foreground">Information We Collect</h2>
            <p className="mb-3">We collect information you provide directly to us:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Account data</strong> - name, email address, firm name, and billing information processed through Stripe.</li>
              <li><strong>Document data</strong> - title commitments, closing disclosures, HOA documents, wire instructions, and other files you upload for analysis.</li>
              <li><strong>Contact and inquiry data</strong> - name, email, and any information submitted through our contact or demo request forms.</li>
              <li><strong>Usage data</strong> - pages visited, features used, and interactions within our platform, collected via analytics tools.</li>
            </ul>
          </div>

          <div>
            <h2 className="mb-3 text-[22px] font-light tracking-[-0.22px] text-foreground">How We Use Your Information</h2>
            <ul className="list-disc pl-5 space-y-1">
              <li>To provide AI-powered document analysis and closing tools</li>
              <li>To respond to inquiries and deliver services you&apos;ve requested</li>
              <li>To operate, maintain, and improve our platform</li>
              <li>To process payments and manage subscriptions</li>
              <li>To send transactional communications related to your account</li>
              <li>To comply with legal obligations</li>
            </ul>
          </div>

          <div>
            <h2 className="mb-3 text-[22px] font-light tracking-[-0.22px] text-foreground">Document Privacy</h2>
            <p>We take the confidentiality of your legal documents seriously. Documents you upload are processed to provide analysis results to you. We do not use your documents to train AI models, share them with other users, or sell them to third parties. For requests sent to OpenAI, API data is not used to train its models by default. OpenAI may retain content in abuse-monitoring logs for up to 30 days, unless a longer period is required by law or needed to protect its services or others. Neil chat requests are routed through AISA to Anthropic models. AISA says it retains request and response content only as long as needed to process it, subject to certain exceptions, and the connected model provider may have separate retention practices. Documents are encrypted in transit and at rest.</p>
          </div>

          <div>
            <h2 className="mb-3 text-[22px] font-light tracking-[-0.22px] text-foreground">Third-Party Service Providers</h2>
            <p className="mb-3">We use trusted third-party providers to operate our services. These providers process data to provide their services, subject to their own terms and privacy policies:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Stripe</strong> - payment processing (we do not store full card numbers)</li>
              <li><strong>Postmark</strong> - transactional email delivery</li>
              <li><strong>OpenAI</strong> - AI-powered document analysis features</li>
              <li><strong>AISA and Anthropic</strong> - Neil AI chat (AISA routes requests to Anthropic models)</li>
              <li><strong>Vercel</strong> - hosting and infrastructure</li>
              <li><strong>Neon</strong> - database infrastructure</li>
            </ul>
          </div>

          <div>
            <h2 className="mb-3 text-[22px] font-light tracking-[-0.22px] text-foreground">Cookies and Tracking</h2>
            <p>We use cookies and similar technologies to maintain sessions, remember preferences, and understand how visitors use our site. You can disable cookies in your browser settings, though some features may not function correctly.</p>
          </div>

          <div>
            <h2 className="mb-3 text-[22px] font-light tracking-[-0.22px] text-foreground">Data Retention</h2>
            <p>We retain your data for as long as your account is active or as needed to provide services. Document analysis results are retained for your reference in your account history. You may request deletion of your data at any time by contacting us at the address below.</p>
          </div>

          <div>
            <h2 className="mb-3 text-[22px] font-light tracking-[-0.22px] text-foreground">Your Rights</h2>
            <p>Depending on your location, you may have the right to access, correct, delete, or restrict processing of your personal data. California residents have additional rights under the CCPA, including the right to know what data we&apos;ve collected and the right to opt out of any sale of personal information. We do not sell personal information.</p>
          </div>

          <div>
            <h2 className="mb-3 text-[22px] font-light tracking-[-0.22px] text-foreground">Children&apos;s Privacy</h2>
            <p>Our services are not directed to individuals under 18. We do not knowingly collect personal information from minors.</p>
          </div>

          <div>
            <h2 className="mb-3 text-[22px] font-light tracking-[-0.22px] text-foreground">Changes to This Policy</h2>
            <p>We may update this policy from time to time. Material changes will be noted with a new &quot;Last updated&quot; date. Continued use of our services after changes constitutes acceptance.</p>
          </div>

          <div>
            <h2 className="mb-3 text-[22px] font-light tracking-[-0.22px] text-foreground">Contact</h2>
            <p>Questions about this policy or requests related to your data:</p>
            <p className="mt-2">
              Boxford Partners LLC DBA TITLEwise<br />
              <a href="mailto:hello@titlewise.app" className="text-primary hover:underline">hello@titlewise.app</a>
            </p>
          </div>
        </div>
      </div>

      <LandingFooter />
    </div>
  )
}
