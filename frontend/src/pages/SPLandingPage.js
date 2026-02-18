import { useState } from "react";
import { Link } from "react-router-dom";

const colors = {
  primary: "#14B8A6",
  primaryDark: "#0D9488",
  background: "#0B0F14",
  surface: "#141B24",
  card: "#1C2530",
  text: "#E2E8F0",
  muted: "#8896A6",
};

const tradePills = [
  { name: "Plumbing", icon: "??" },
  { name: "HVAC", icon: "?" },
  { name: "Electrical", icon: "?" },
  { name: "Landscaping", icon: "??" },
  { name: "General Contracting", icon: "??" },
  { name: "Cleaning", icon: "??" },
  { name: "Roofing", icon: "??" },
  { name: "Painting", icon: "??" },
];

const featureCards = [
  {
    title: "Smart Scheduling",
    description: "Drag-and-drop calendar with technician availability and route optimization",
    Icon: (props) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
        <rect x="3" y="4" width="18" height="17" rx="2" />
        <path d="M16 2v4M8 2v4M3 9h18M8 13h2M12 13h6M8 17h8" />
      </svg>
    ),
  },
  {
    title: "Dispatch Board",
    description: "Real-time dispatch with GPS tracking and automated job notifications",
    Icon: (props) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
        <path d="M4 17l4 3h12a3 3 0 0 0 3-3V8a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v8z" />
        <path d="M8 6V4" />
        <path d="M16 6V4" />
        <path d="M4 10h16" />
        <circle cx="9" cy="14.5" r="1.3" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    title: "Estimates & Invoicing",
    description: "Create professional estimates on-site, convert to invoices with one click",
    Icon: (props) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 7h8M8 11h6M8 15h4" />
        <path d="M16 3v4H8V3" />
      </svg>
    ),
  },
  {
    title: "Customer Management",
    description: "Complete customer history, service records, and communication in one place",
    Icon: (props) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
        <circle cx="9" cy="9" r="3.5" />
        <path d="M15 7h4M17 5v4" />
        <path d="M4 20c1.8-3 5.2-5 8-5 2.8 0 6.2 2 8 5" />
      </svg>
    ),
  },
  {
    title: "Reviews & Reputation",
    description: "Monitor Google, Yelp, and Facebook reviews. Respond and request reviews automatically",
    Icon: (props) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
        <polygon points="12 4 14.2 9.2 20 9.8 15.8 13.7 17.2 19.4 12 16.4 6.8 19.4 8.2 13.7 4 9.8 9.8 9.2" />
        <circle cx="12" cy="12" r="10" />
      </svg>
    ),
  },
  {
    title: "Marketing Campaigns",
    description: "Email and SMS campaigns to win repeat business and referrals",
    Icon: (props) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
        <path d="M4 6h16v12H4z" />
        <path d="M4 7l8 6 8-6" />
        <path d="M8 18h8" />
      </svg>
    ),
  },
];

const pricingCards = [
  {
    label: "Starter",
    title: "For solo operators",
    price: "$49/mo",
    features: [
      "1 user",
      "Scheduling",
      "Dispatch",
      "Invoicing",
      "Customer management",
    ],
    button: "Get Started",
    buttonVariant: "outline",
  },
  {
    label: "Professional",
    title: "For growing teams",
    price: "$99/mo",
    features: [
      "Up to 5 users",
      "Everything in Starter",
      "Estimates",
      "Reviews",
      "Campaigns",
      "Reports",
    ],
    button: "Get Started",
    buttonVariant: "solid",
    badge: "Most Popular",
  },
  {
    label: "Enterprise",
    title: "For large operations",
    price: "Custom",
    features: [
      "Unlimited users",
      "Everything in Pro",
      "API access",
      "Dedicated support",
      "Custom integrations",
    ],
    button: "Talk to Sales",
    buttonVariant: "outline",
  },
];

const quickStats = [
  { value: "500+", label: "Businesses" },
  { value: "50,000+", label: "Jobs Managed" },
  { value: "4.9?", label: "Rating" },
];

function PageStyles() {
  return (
    <style>{`
      .sp-page {
        --primary: ${colors.primary};
        --primary-dark: ${colors.primaryDark};
        --background: ${colors.background};
        --surface: ${colors.surface};
        --card: ${colors.card};
        --text: ${colors.text};
        --muted: ${colors.muted};
        color: var(--text);
        background: radial-gradient(circle at 20% 0%, #111a24 0%, var(--background) 45%, #090d13 100%);
        min-height: 100vh;
        overflow-x: hidden;
        font-family: Inter, "Segoe UI", Arial, sans-serif;
        position: relative;
      }
      .sp-page * { box-sizing: border-box; }
      .sp-container {
        width: min(1120px, calc(100% - 3rem));
        margin: 0 auto;
      }
      .sp-nav {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        z-index: 20;
        border-bottom: 1px solid rgba(226,232,240,0.1);
        backdrop-filter: blur(14px);
        background-color: rgba(11, 15, 20, 0.85);
      }
      .sp-nav-inner {
        height: 72px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 1rem;
      }
      .sp-brand {
        display: inline-flex;
        align-items: center;
        gap: 0.55rem;
        text-decoration: none;
        color: var(--text);
        font-weight: 700;
        letter-spacing: 0.02em;
      }
      .sp-brand-badge {
        border: 1px solid rgba(20,184,166,0.28);
        color: var(--primary);
        background-color: rgba(20,184,166,0.14);
        padding: 0.2rem 0.6rem;
        border-radius: 999px;
        font-size: 0.72rem;
        letter-spacing: 0.08em;
      }
      .sp-onyx {
        font-size: 1.45rem;
      }
      .sp-nav-links {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .sp-nav-link,
      .sp-nav-button {
        color: var(--muted);
        text-decoration: none;
        font-size: 0.93rem;
        padding: 0.52rem 0.7rem;
        border-radius: 0.6rem;
      }
      .sp-nav-link:hover {
        color: var(--text);
      }
      .sp-nav-button {
        color: var(--text);
        background: linear-gradient(180deg, var(--primary), var(--primary-dark));
        font-weight: 600;
        border: none;
        cursor: pointer;
      }
      .sp-menu-toggle {
        border: 1px solid rgba(226,232,240,0.2);
        color: var(--text);
        width: 40px;
        height: 40px;
        border-radius: 10px;
        background: transparent;
        display: none;
        cursor: pointer;
      }
      .sp-hero {
        padding-top: 110px;
        position: relative;
        overflow: hidden;
      }
      .sp-hero::before,
      .sp-hero::after {
        content: "";
        position: absolute;
        inset: 0;
        pointer-events: none;
      }
      .sp-hero::before {
        background:
          radial-gradient(70px 90px at 10% 10%, rgba(20,184,166,0.24), transparent 60%),
          radial-gradient(160px 160px at 90% 60%, rgba(20,184,166,0.18), transparent 64%);
        opacity: 0.8;
      }
      .sp-hero::after {
        background:
          linear-gradient(130deg, rgba(11,15,20,0.02), rgba(11,15,20,0.7) 55%, rgba(11,15,20,0.9));
      }
      .sp-hero-inner {
        position: relative;
        z-index: 2;
        padding-bottom: 5rem;
      }
      .sp-hero-grid {
        position: relative;
        display: grid;
        align-items: center;
        grid-template-columns: 1.05fr 0.95fr;
        gap: 3rem;
      }
      .sp-kicker {
        color: var(--primary);
        font-weight: 600;
        margin-bottom: 0.9rem;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        font-size: 0.85rem;
      }
      .sp-hero h1 {
        margin: 0;
        color: white;
        font-size: clamp(2.4rem, 6vw, 3.2rem);
        line-height: 1.05;
        letter-spacing: -0.02em;
        max-width: 680px;
        font-weight: 800;
      }
      .sp-hero p {
        margin-top: 1rem;
        color: var(--muted);
        max-width: 640px;
        line-height: 1.65;
        font-size: 1.15rem;
      }
      .sp-hero-ctas {
        margin-top: 1.8rem;
        display: flex;
        gap: 0.75rem;
        flex-wrap: wrap;
      }
      .sp-btn {
        border: 0;
        border-radius: 12px;
        text-decoration: none;
        padding: 0.9rem 1.45rem;
        font-size: 0.94rem;
        font-weight: 700;
      }
      .sp-btn-primary {
        background: linear-gradient(120deg, var(--primary), var(--primary-dark));
        color: #04211b;
      }
      .sp-btn-primary:hover {
        background: linear-gradient(120deg, var(--primary-dark), #0b766a);
      }
      .sp-btn-outline {
        color: var(--text);
        border: 1px solid rgba(226,232,240,0.28);
        background: transparent;
      }
      .sp-btn-outline:hover {
        border-color: var(--primary);
        color: var(--primary);
      }
      .sp-mockup {
        background-color: rgba(20, 27, 36, 0.75);
        border: 1px solid rgba(226, 232, 240, 0.14);
        border-radius: 18px;
        padding: 1rem;
        position: relative;
        box-shadow: 0 22px 45px rgba(0,0,0,0.35);
        backdrop-filter: blur(8px);
      }
      .sp-mockup::after {
        content: "";
        position: absolute;
        left: 12px;
        right: 12px;
        bottom: 10px;
        height: 1px;
        background: linear-gradient(90deg, transparent, rgba(20,184,166,0.4), transparent);
      }
      .sp-mockup-topbar {
        display: grid;
        grid-template-columns: auto 1fr auto;
        align-items: center;
        gap: 0.75rem;
        margin-bottom: 0.75rem;
      }
      .sp-mockup-badge {
        padding: 0.2rem 0.6rem;
        border-radius: 999px;
        background-color: rgba(20,184,166,0.18);
        color: #7fffe0;
        font-size: 0.7rem;
        font-weight: 700;
      }
      .sp-mockup-chips {
        display: flex;
        gap: 0.55rem;
        justify-content: flex-end;
      }
      .sp-chip {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #7fffe0;
      }
      .sp-mockup-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 0.7rem;
        margin-bottom: 0.8rem;
      }
      .sp-mockup-card {
        border-radius: 11px;
        border: 1px solid rgba(226,232,240,0.15);
        padding: 0.75rem;
        background: #182231;
      }
      .sp-mockup-card-title {
        color: #d5ddeb;
        font-size: 0.68rem;
        letter-spacing: 0.03em;
        text-transform: uppercase;
        margin-bottom: 0.45rem;
      }
      .sp-mockup-number {
        color: var(--text);
        font-size: 1.25rem;
        font-weight: 700;
      }
      .sp-mockup-number-sub {
        color: var(--muted);
        margin-top: 0.35rem;
        font-size: 0.77rem;
      }
      .sp-mockup-board {
        border-radius: 12px;
        border: 1px solid rgba(226,232,240,0.14);
        background: #171f29;
        padding: 0.75rem;
      }
      .sp-mockup-board h3 {
        margin: 0;
        font-size: 0.8rem;
        color: #d5ddeb;
      }
      .sp-mockup-row {
        margin-top: 0.6rem;
        display: grid;
        gap: 0.45rem;
      }
      .sp-mockup-task {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.6rem;
        border: 1px solid rgba(226,232,240,0.08);
        background: #1d2733;
        border-radius: 8px;
        padding: 0.45rem 0.6rem;
      }
      .sp-mockup-task-name {
        font-size: 0.82rem;
        color: var(--text);
      }
      .sp-mockup-task-meta {
        color: var(--primary);
        font-size: 0.72rem;
        font-weight: 700;
      }
      .sp-section {
        position: relative;
        z-index: 1;
        padding: 5rem 0;
      }
      .sp-section-title-wrap {
        display: flex;
        justify-content: space-between;
        align-items: flex-end;
        gap: 1rem;
        margin-bottom: 1.3rem;
      }
      h2 {
        margin: 0;
        font-size: clamp(1.7rem, 4vw, 2.2rem);
      }
      .sp-subtext {
        color: var(--muted);
        margin-top: 0.55rem;
        max-width: 720px;
      }
      .sp-trade-strip {
        background-color: rgba(20, 27, 36, 0.7);
        border: 1px solid rgba(226,232,240,0.12);
        border-radius: 18px;
        padding: 1.4rem;
      }
      .sp-trades {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
        gap: 0.7rem;
        margin-top: 1.1rem;
      }
      .sp-trade-chip {
        border: 1px solid rgba(226,232,240,0.15);
        border-radius: 999px;
        padding: 0.6rem 0.7rem;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 0.5rem;
        color: #d5ddeb;
        font-size: 0.92rem;
        font-weight: 600;
        background-color: rgba(20, 184, 166, 0.05);
        transition: transform 0.25s ease, background-color 0.25s ease;
      }
      .sp-trade-chip:hover {
        transform: translateY(-2px);
        background-color: rgba(20, 184, 166, 0.15);
      }
      .sp-icon {
        width: 24px;
        height: 24px;
        color: var(--primary);
      }
      .sp-feature-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(220px, 1fr));
        gap: 1rem;
      }
      .sp-feature-card {
        border: 1px solid rgba(226, 232, 240, 0.14);
        border-radius: 14px;
        padding: 1.15rem;
        background: var(--card);
        min-height: 190px;
        transition: transform 0.25s ease, border-color 0.25s ease;
      }
      .sp-feature-card:hover {
        transform: translateY(-3px);
        border-color: rgba(20, 184, 166, 0.5);
      }
      .sp-feature-icon-wrap {
        width: 46px;
        height: 46px;
        border-radius: 12px;
        border: 1px solid rgba(20,184,166,0.34);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        margin-bottom: 0.85rem;
        background: rgba(20,184,166,0.08);
      }
      .sp-feature-card h3 {
        margin: 0;
        color: var(--text);
        font-size: 1rem;
      }
      .sp-feature-card p {
        margin: 0.55rem 0 0;
        color: var(--muted);
        line-height: 1.5;
        font-size: 0.92rem;
      }
      .sp-stats {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 1rem;
        margin: 1.3rem 0;
      }
      .sp-stat {
        border: 1px solid rgba(226,232,240,0.14);
        border-radius: 14px;
        padding: 1rem;
        background: linear-gradient(155deg, rgba(20,184,166,0.12), rgba(11,15,20,0.7));
      }
      .sp-stat-value {
        font-size: clamp(1.8rem, 4vw, 2.4rem);
        font-weight: 800;
        color: #f0fbf8;
      }
      .sp-stat-label {
        margin-top: 0.28rem;
        color: var(--muted);
      }
      .sp-testimonial {
        margin-top: 1.5rem;
        border: 1px solid rgba(226,232,240,0.14);
        border-radius: 14px;
        padding: 1.25rem;
        background: var(--card);
      }
      .sp-testimonial p {
        margin: 0;
        color: #d8e1f0;
        line-height: 1.7;
        font-size: 0.98rem;
      }
      .sp-testimonial-author {
        margin-top: 0.8rem;
        color: var(--muted);
        font-size: 0.88rem;
      }
      .sp-pricing-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(220px, 1fr));
        gap: 1rem;
      }
      .sp-price-card {
        border: 1px solid rgba(226,232,240,0.14);
        border-radius: 14px;
        background: var(--card);
        padding: 1.4rem 1.2rem;
        position: relative;
        display: flex;
        flex-direction: column;
        min-height: 100%;
      }
      .sp-price-badge {
        position: absolute;
        top: -12px;
        left: 16px;
        right: 16px;
        text-align: center;
        font-size: 0.74rem;
        border-radius: 999px;
        background-color: rgba(20,184,166,0.17);
        color: #7fffe0;
        font-weight: 700;
        padding: 0.25rem;
        text-transform: uppercase;
        letter-spacing: 0.06em;
      }
      .sp-price-label {
        text-transform: uppercase;
        letter-spacing: 0.06em;
        font-size: 0.78rem;
        color: var(--muted);
        margin-bottom: 0.35rem;
      }
      .sp-price-title {
        font-size: 1.2rem;
        font-weight: 700;
      }
      .sp-price {
        font-size: 2.15rem;
        font-weight: 800;
        margin: 0.55rem 0;
      }
      .sp-price-sub {
        color: var(--muted);
        margin-bottom: 1rem;
      }
      .sp-price-list {
        display: grid;
        gap: 0.55rem;
        margin-bottom: 1.4rem;
      }
      .sp-price-list li {
        list-style: none;
        display: flex;
        align-items: center;
        gap: 0.45rem;
        color: #dbe5f4;
        font-size: 0.9rem;
      }
      .sp-check {
        color: var(--primary);
        font-size: 0.95rem;
      }
      .sp-cta-final {
        border-radius: 18px;
        border: 1px solid rgba(226,232,240,0.16);
        padding: 2.4rem 2rem;
        background: linear-gradient(130deg, rgba(20,184,166,0.18), rgba(20,27,36,0.85));
        text-align: center;
      }
      .sp-cta-final h2 {
        color: #ffffff;
      }
      .sp-footer {
        padding: 2.8rem 0 3.5rem;
      }
      .sp-footer-inner {
        display: flex;
        justify-content: space-between;
        gap: 2rem;
        flex-wrap: wrap;
      }
      .sp-footer-copy {
        color: var(--muted);
        margin: 0.4rem 0 0;
        font-size: 0.9rem;
      }
      .sp-footer-links,
      .sp-footer-social {
        display: flex;
        gap: 0.65rem;
        flex-wrap: wrap;
      }
      .sp-footer-links a,
      .sp-footer-social a {
        color: var(--muted);
        text-decoration: none;
        font-size: 0.9rem;
      }
      .sp-footer-links a:hover,
      .sp-footer-social a:hover {
        color: var(--text);
      }
      .sp-social-dot {
        width: 33px;
        height: 33px;
        border-radius: 50%;
        border: 1px solid rgba(226,232,240,0.16);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--muted);
      }
      .sp-mobile-menu {
        display: none;
      }
      @media (max-width: 1024px) {
        .sp-container { width: min(1120px, calc(100% - 2rem)); }
        .sp-hero-grid { grid-template-columns: 1fr; }
        .sp-feature-grid,
        .sp-pricing-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
      @media (max-width: 768px) {
        .sp-nav-links {
          display: none;
        }
        .sp-menu-toggle {
          display: inline-flex;
          justify-content: center;
          align-items: center;
        }
        .sp-mobile-menu {
          display: flex;
          position: fixed;
          right: 1rem;
          top: 72px;
          left: 1rem;
          padding: 0.65rem;
          border-radius: 12px;
          border: 1px solid rgba(226,232,240,0.16);
          background: rgba(20,27,36,0.96);
          box-shadow: 0 8px 28px rgba(0,0,0,0.35);
          flex-direction: column;
          gap: 0.35rem;
          z-index: 21;
        }
        .sp-mobile-menu.open {
          display: flex;
        }
        .sp-nav-link,
        .sp-nav-button {
          width: 100%;
          display: block;
          text-align: left;
        }
        .sp-hero {
          padding-top: 96px;
        }
        .sp-feature-grid,
        .sp-pricing-grid,
        .sp-stats,
        .sp-trades {
          grid-template-columns: 1fr;
        }
        .sp-cta-final {
          padding: 1.5rem 1.2rem;
        }
        .sp-footer-inner { flex-direction: column; }
      }
    `}</style>
  );
}

function Logo() {
  return (
    <a href="/" className="sp-brand" onClick={(event) => event.preventDefault()}>
      <span className="sp-onyx">ONYX</span>
      <span className="sp-brand-badge">SP</span>
    </a>
  );
}

function Mockup() {
  return (
    <div className="sp-mockup" aria-label="Onyx SP dashboard preview">
      <div className="sp-mockup-topbar">
        <span className="sp-mockup-badge">Live Dashboard</span>
        <div style={{ height: 8 }} />
        <div className="sp-mockup-chips">
          <span className="sp-chip" />
          <span className="sp-chip" />
          <span className="sp-chip" />
        </div>
      </div>
      <div className="sp-mockup-grid">
        <div className="sp-mockup-card">
          <div className="sp-mockup-card-title">Today's Jobs</div>
          <div className="sp-mockup-number">42</div>
          <div className="sp-mockup-number-sub">+6 from yesterday</div>
        </div>
        <div className="sp-mockup-card">
          <div className="sp-mockup-card-title">Avg Response</div>
          <div className="sp-mockup-number">12m</div>
          <div className="sp-mockup-number-sub">dispatch time</div>
        </div>
        <div className="sp-mockup-card">
          <div className="sp-mockup-card-title">Open Quotes</div>
          <div className="sp-mockup-number">18</div>
          <div className="sp-mockup-number-sub">2 approved</div>
        </div>
      </div>
      <div className="sp-mockup-board">
        <h3>Route + Dispatch</h3>
        <div className="sp-mockup-row">
          <div className="sp-mockup-task">
            <span className="sp-mockup-task-name">Downtown Plumbing Emergency</span>
            <span className="sp-mockup-task-meta">ETA 11:12</span>
          </div>
          <div className="sp-mockup-task">
            <span className="sp-mockup-task-name">HVAC PM - Cedar Ridge</span>
            <span className="sp-mockup-task-meta">On Route</span>
          </div>
          <div className="sp-mockup-task">
            <span className="sp-mockup-task-name">Estimate Sent - Oak Ave</span>
            <span className="sp-mockup-task-meta">Signed</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SPLandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);

  const handleSectionScroll = (event, target) => {
    event.preventDefault();
    const section = document.getElementById(target);
    if (!section) {
      return;
    }
    const headerOffset = 88;
    const y = section.getBoundingClientRect().top + window.scrollY - headerOffset;
    window.scrollTo({ top: y, behavior: "smooth" });
    setMenuOpen(false);
  };

  return (
    <div className="sp-page">
      <PageStyles />
      <header className="sp-nav">
        <nav className="sp-container sp-nav-inner">
          <Logo />
          <ul className="sp-nav-links">
            <li>
              <a href="#features" className="sp-nav-link" onClick={(event) => handleSectionScroll(event, "features")}>
                Features
              </a>
            </li>
            <li>
              <a href="#pricing" className="sp-nav-link" onClick={(event) => handleSectionScroll(event, "pricing")}>
                Pricing
              </a>
            </li>
            <li>
              <Link to="/login" className="sp-nav-link">
                Login
              </Link>
            </li>
            <li>
              <Link to="/register" className="sp-btn sp-btn-primary sp-nav-button">
                Start Free Trial
              </Link>
            </li>
          </ul>
          <button
            type="button"
            className="sp-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="sp-mobile-links"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? "?" : "?"}
          </button>
        </nav>
        <div id="sp-mobile-links" className={`sp-mobile-menu${menuOpen ? " open" : ""}`}>
          <a href="#features" className="sp-nav-link" onClick={(event) => handleSectionScroll(event, "features")}>
            Features
          </a>
          <a href="#pricing" className="sp-nav-link" onClick={(event) => handleSectionScroll(event, "pricing")}>
            Pricing
          </a>
          <Link to="/login" className="sp-nav-link" onClick={() => setMenuOpen(false)}>
            Login
          </Link>
          <Link to="/register" className="sp-btn sp-btn-primary sp-nav-button" onClick={() => setMenuOpen(false)}>
            Start Free Trial
          </Link>
        </div>
      </header>

      <main>
        <section className="sp-hero">
          <div className="sp-container sp-hero-inner">
            <div className="sp-hero-grid">
              <div>
                <div className="sp-kicker">Premium Service Technology</div>
                <h1>Run Your Service Business Like a Pro</h1>
                <p>
                  The all-in-one platform for plumbing, HVAC, electrical, and field service businesses. Schedule,
                  dispatch, invoice, and grow — from one dashboard.
                </p>
                <div className="sp-hero-ctas">
                  <Link to="/register" className="sp-btn sp-btn-primary">
                    Start Free Trial
                  </Link>
                  <a href="#features" className="sp-btn sp-btn-outline" onClick={(event) => handleSectionScroll(event, "features")}>
                    Watch Demo
                  </a>
                </div>
              </div>
              <Mockup />
            </div>
          </div>
        </section>

        <section className="sp-section">
          <div className="sp-container">
            <div className="sp-trade-strip">
              <h2>Built for every trade</h2>
              <div className="sp-trades">
                {tradePills.map((trade) => (
                  <div className="sp-trade-chip" key={trade.name}>
                    <span role="img" aria-label={trade.name}>
                      {trade.icon}
                    </span>
                    <span>{trade.name}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="sp-section">
          <div className="sp-container">
            <h2>Everything you need to run your business</h2>
            <p className="sp-subtext">
              From daily operations to repeat revenue, Onyx SP keeps dispatch, scheduling, billing, and customer care
              coordinated in one place.
            </p>
            <div className="sp-feature-grid">
              {featureCards.map((feature) => {
                const Icon = feature.Icon;
                return (
                  <article className="sp-feature-card" key={feature.title}>
                    <div className="sp-feature-icon-wrap">
                      <Icon className="sp-icon" />
                    </div>
                    <h3>{feature.title}</h3>
                    <p>{feature.description}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="sp-section">
          <div className="sp-container">
            <h2>Trusted by service professionals</h2>
            <p className="sp-subtext">Teams across the country use Onyx SP to standardize field operations and grow faster.</p>
            <div className="sp-stats">
              {quickStats.map((stat) => (
                <div className="sp-stat" key={stat.label}>
                  <div className="sp-stat-value">{stat.value}</div>
                  <div className="sp-stat-label">{stat.label}</div>
                </div>
              ))}
            </div>
            <div className="sp-testimonial">
              <p>
                &ldquo;Onyx SP transformed how we run our plumbing business. We went from paper schedules to a
                fully digital operation in one week.&rdquo;
              </p>
              <div className="sp-testimonial-author">— Placeholder Name, Placeholder Company</div>
            </div>
          </div>
        </section>

        <section id="pricing" className="sp-section">
          <div className="sp-container">
            <h2>Simple, transparent pricing</h2>
            <p className="sp-subtext">Choose the plan that fits your team size today and scale as you grow.</p>
            <div className="sp-pricing-grid">
              {pricingCards.map((plan) => (
                <article className="sp-price-card" key={plan.label}>
                  {plan.badge ? <div className="sp-price-badge">{plan.badge}</div> : null}
                  <div className="sp-price-label">{plan.label}</div>
                  <div className="sp-price-title">{plan.title}</div>
                  <div className="sp-price">{plan.price}</div>
                  <div className="sp-price-sub">per month</div>
                  <ul className="sp-price-list">
                    {plan.features.map((item) => (
                      <li key={item}>
                        <span className="sp-check">?</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <div style={{ marginTop: "auto" }}>
                    {plan.buttonVariant === "solid" ? (
                      <Link to="/register" className="sp-btn sp-btn-primary">
                        {plan.button}
                      </Link>
                    ) : (
                      <Link to="/register" className="sp-btn sp-btn-outline">
                        {plan.button}
                      </Link>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="sp-section">
          <div className="sp-container">
            <div className="sp-cta-final">
              <h2>Ready to streamline your service business?</h2>
              <p className="sp-subtext" style={{ margin: "0.7rem auto 1.4rem", maxWidth: 740 }}>
                Start your free 14-day trial
              </p>
              <Link to="/register" className="sp-btn sp-btn-primary">
                Get Started
              </Link>
              <p style={{ color: colors.muted, marginTop: "0.85rem", marginBottom: 0, fontSize: "0.9rem" }}>
                No credit card required
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="sp-section sp-footer">
        <div className="sp-container sp-footer-inner">
          <div>
            <Logo />
            <p className="sp-footer-copy">Copyright © {new Date().getFullYear()} Onyx SP</p>
          </div>
          <div className="sp-footer-links">
            <a href="#features" onClick={(event) => handleSectionScroll(event, "features")}>
              Features
            </a>
            <a href="#pricing" onClick={(event) => handleSectionScroll(event, "pricing")}>
              Pricing
            </a>
            <Link to="/login">Login</Link>
            <a href="/privacy-policy">Privacy Policy</a>
            <a href="/terms-of-service">Terms of Service</a>
          </div>
          <div className="sp-footer-social" aria-label="social links">
            <a href="/" className="sp-social-dot" aria-label="Follow on X">
              x
            </a>
            <a href="/" className="sp-social-dot" aria-label="Follow on LinkedIn">
              in
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
