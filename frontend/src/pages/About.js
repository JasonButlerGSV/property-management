import React, { useEffect } from "react";
import { Link } from "react-router-dom";

const P = "#7C3AED";
const P_50 = "#F5F3FF";
const G = {
  100: "#F3F4F6",
  200: "#E5E7EB",
  300: "#D1D5DB",
  400: "#9CA3AF",
  500: "#6B7280",
  900: "#111827",
  950: "#030712",
};

const footerColumns = [
  {
    title: "Product",
    links: [
      { label: "Features", to: "/features/listings" },
      { label: "Pricing", to: "/#pricing" },
      { label: "Changelog", to: "/blog" },
      { label: "Roadmap", to: "/about" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About", to: "/about" },
      { label: "Blog", to: "/blog" },
      { label: "Contact", to: "/about" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Terms", to: "/terms" },
      { label: "Privacy", to: "/privacy" },
      { label: "Security", to: "/privacy" },
    ],
  },
];

const roadmap = [
  "Plaid bank integration - connect accounts and auto-import transactions",
  "AI maintenance triage - auto-categorize, prioritize, and route requests",
  "Listing syndication - push vacancies to Zillow, Apartments.com, and more",
  "Mobile app - manage your portfolio from anywhere",
];

function ensureFontLink(id, href) {
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
}

export default function About() {
  useEffect(() => {
    window.scrollTo(0, 0);
    ensureFontLink(
      "about-dm-sans-font",
      "https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700;800&display=swap"
    );
    ensureFontLink(
      "about-satoshi-font",
      "https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,800,900&display=swap"
    );
  }, []);

  return (
    <div style={{ background: "#FFFFFF", minHeight: "100vh", color: G[900], fontFamily: "'Satoshi', 'DM Sans', sans-serif" }}>
      <nav
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 100,
          height: 64,
          padding: "0 40px",
          background: "#FFFFFF",
          borderBottom: `1px solid ${G[200]}`,
          backdropFilter: "blur(12px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Link to="/" style={{ display: "flex", alignItems: "center", gap: 8, textDecoration: "none" }}>
          <div style={{ width: 20, height: 20, background: P, borderRadius: 4, transform: "rotate(45deg)" }} />
          <span style={{ fontWeight: 800, fontSize: 16, color: G[900] }}>
            onyx <span style={{ fontWeight: 400, color: G[300] }}>|</span>{" "}
            <span style={{ fontWeight: 500, color: G[500] }}>AI</span>
          </span>
        </Link>

        <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
          <Link to="/features/listings" style={{ fontSize: 14, color: G[500], textDecoration: "none", fontWeight: 500 }}>
            Features
          </Link>
          <Link to="/#pricing" style={{ fontSize: 14, color: G[500], textDecoration: "none", fontWeight: 500 }}>
            Pricing
          </Link>
          <Link to="/why-onyx" style={{ fontSize: 14, color: G[500], textDecoration: "none", fontWeight: 500 }}>
            Why Onyx?
          </Link>
          <Link to="/login" style={{ fontSize: 14, color: G[900], textDecoration: "none", fontWeight: 600 }}>
            Log In
          </Link>
          <Link
            to="/register"
            style={{
              fontSize: 14,
              color: "#FFFFFF",
              textDecoration: "none",
              fontWeight: 600,
              background: G[950],
              padding: "9px 22px",
              borderRadius: 8,
              boxShadow: "0 1px 3px rgba(0,0,0,0.12)",
            }}
          >
            Get Started Free
          </Link>
        </div>
      </nav>

      <main style={{ paddingTop: 112 }}>
        <section style={{ maxWidth: 1100, margin: "0 auto", padding: "40px 40px 24px", textAlign: "center" }}>
          <h1 style={{ fontSize: 52, lineHeight: 1.05, letterSpacing: "-0.04em", fontWeight: 800, color: G[900], marginBottom: 18 }}>
            Built Different. Built to Win.
          </h1>
          <p style={{ fontSize: 18, color: G[500], maxWidth: 760, margin: "0 auto", lineHeight: 1.7 }}>
            Built from scratch with modern technology, AI-native intelligence, and a pricing model that puts landlords first.
          </p>
        </section>

        <section style={{ maxWidth: 1100, margin: "0 auto", padding: "42px 40px" }}>
          <div style={{ padding: 32, background: "#FFFFFF", border: `1px solid ${G[200]}`, borderRadius: 16 }}>
            <span
              style={{
                display: "inline-flex",
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: "0.05em",
                textTransform: "uppercase",
                color: P,
                background: P_50,
                borderRadius: 999,
                padding: "6px 12px",
                marginBottom: 14,
              }}
            >
              Our Mission
            </span>
            <h2 style={{ fontSize: 34, letterSpacing: "-0.03em", fontWeight: 800, color: G[900], marginBottom: 14 }}>
              Professional Tools Should Be Accessible
            </h2>
            <p style={{ fontSize: 16, lineHeight: 1.75, color: G[500], marginBottom: 14 }}>
              Property management software has traditionally been expensive - especially for small and mid-size landlords who need the same core functionality as large operators. We built Onyx PM to change that equation.
            </p>
            <p style={{ fontSize: 16, lineHeight: 1.75, color: G[500] }}>
              Our core platform is free. Not freemium with feature gates - genuinely free. Unlimited properties, unlimited units, full functionality. We offer optional premium services like advanced accounting and payment processing for landlords who need them, priced fairly and transparently.
            </p>
          </div>
        </section>

        <section style={{ maxWidth: 1100, margin: "0 auto", padding: "8px 40px 42px" }}>
          <div style={{ padding: 32, background: "#FFFFFF", border: `1px solid ${G[200]}`, borderRadius: 16, textAlign: "center" }}>
            <span
              style={{
                display: "inline-flex",
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: "0.05em",
                textTransform: "uppercase",
                color: P,
                background: P_50,
                borderRadius: 999,
                padding: "6px 12px",
                marginBottom: 14,
              }}
            >
              Our Story
            </span>
            <h2 style={{ fontSize: 34, letterSpacing: "-0.03em", fontWeight: 800, color: G[900], marginBottom: 14 }}>
              Made in Tennessee
            </h2>
            <p style={{ fontSize: 16, lineHeight: 1.75, color: G[500], margin: "0 auto 12px", maxWidth: 760 }}>
              We&apos;re a fast growing team based in Tennessee, applying modern technology and AI to an industry that hasn&apos;t seen real innovation in years.
            </p>
            <p style={{ fontSize: 16, lineHeight: 1.75, color: G[500], margin: "0 auto", maxWidth: 760 }}>
              We&apos;re building in public, shipping fast, and just getting started.
            </p>
          </div>
        </section>

        <section style={{ maxWidth: 1100, margin: "0 auto", padding: "0 40px 42px" }}>
          <div style={{ padding: 32, background: "#FFFFFF", border: `1px solid ${G[200]}`, borderRadius: 16 }}>
            <div style={{ textAlign: "center", marginBottom: 24 }}>
              <h2 style={{ fontSize: 34, letterSpacing: "-0.03em", fontWeight: 800, color: G[900], marginBottom: 8 }}>
                What&apos;s Next
              </h2>
              <p style={{ fontSize: 15, color: G[400] }}>Roadmap highlights we&apos;re actively building toward.</p>
            </div>

            <div style={{ maxWidth: 820, margin: "0 auto" }}>
              {roadmap.map((item, index) => (
                <div key={item} style={{ display: "flex", gap: 14, marginBottom: index === roadmap.length - 1 ? 0 : 18 }}>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 4 }}>
                    <div style={{ width: 10, height: 10, borderRadius: "50%", background: P }} />
                    {index !== roadmap.length - 1 && <div style={{ width: 2, flex: 1, marginTop: 6, background: "#DDD6FE" }} />}
                  </div>
                  <div style={{ flex: 1, padding: "12px 14px", borderRadius: 14, border: `1px solid ${G[200]}`, background: "#FFFFFF" }}>
                    <p style={{ margin: 0, color: G[500], fontSize: 15, lineHeight: 1.7 }}>{item}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section style={{ maxWidth: 1100, margin: "0 auto", padding: "8px 40px 72px" }}>
          <div
            style={{
              padding: "44px 32px",
              textAlign: "center",
              borderRadius: 16,
              border: `1px solid ${G[200]}`,
              background: "linear-gradient(180deg, #FFFFFF 0%, #FCFCFD 100%)",
            }}
          >
            <h2 style={{ fontSize: 38, letterSpacing: "-0.035em", fontWeight: 800, color: G[900], marginBottom: 12 }}>
              Ready to try the future of property management?
            </h2>
            <p style={{ fontSize: 16, color: G[500], maxWidth: 620, margin: "0 auto 26px", lineHeight: 1.7 }}>
              Start free and scale at your pace. Core platform access is free, with premium services when you need them.
            </p>
            <div style={{ display: "flex", justifyContent: "center", gap: 12, flexWrap: "wrap" }}>
              <Link
                to="/register"
                style={{
                  display: "inline-block",
                  padding: "13px 28px",
                  borderRadius: 10,
                  textDecoration: "none",
                  fontWeight: 700,
                  background: G[950],
                  color: "#FFFFFF",
                }}
              >
                Get Started Free
              </Link>
              <a
                href="https://demo.onyx-pm.com"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: "inline-block",
                  padding: "13px 28px",
                  borderRadius: 10,
                  textDecoration: "none",
                  fontWeight: 700,
                  border: `1px solid ${P}`,
                  color: P,
                  background: "#FFFFFF",
                }}
              >
                Try the demo
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer style={{ padding: "56px 40px 36px", borderTop: `1px solid ${G[200]}`, maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 36, gap: 24, flexWrap: "wrap" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <div style={{ width: 20, height: 20, background: P, borderRadius: 4, transform: "rotate(45deg)" }} />
              <span style={{ fontWeight: 800, fontSize: 16, color: G[900] }}>
                onyx <span style={{ fontWeight: 400, color: G[300] }}>|</span> <span style={{ fontWeight: 500, color: G[500] }}>AI</span>
              </span>
            </div>
            <p style={{ fontSize: 14, color: G[500], maxWidth: 260, lineHeight: 1.6, margin: 0 }}>
              AI-native property management for modern landlords.
            </p>
          </div>

          <div style={{ display: "flex", gap: 48, flexWrap: "wrap" }}>
            {footerColumns.map((column) => (
              <div key={column.title}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: G[900],
                    marginBottom: 14,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                  }}
                >
                  {column.title}
                </div>
                {column.links.map((link) => (
                  <Link key={link.label} to={link.to} style={{ display: "block", fontSize: 14, color: G[500], textDecoration: "none", marginBottom: 10 }}>
                    {link.label}
                  </Link>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div style={{ borderTop: `1px solid ${G[200]}`, paddingTop: 24, display: "flex", justifyContent: "space-between", fontSize: 13, color: G[400] }}>
          <span>(c) 2026 Onyx Systems LLC</span>
          <span>Built in Knoxville, TN</span>
        </div>
      </footer>
    </div>
  );
}
