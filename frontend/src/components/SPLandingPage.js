import { useState, useEffect, useRef, useCallback } from "react";

const P = "#14B8A6";
const P_D = "#0D9488";
const P_L = "#CCFBF1";
const P_50 = "#F0FDFA";
const G = {
  25: "#FCFCFD", 50: "#F9FAFB", 100: "#F3F4F6", 200: "#E5E7EB",
  300: "#D1D5DB", 400: "#9CA3AF", 500: "#6B7280", 600: "#4B5563",
  700: "#374151", 800: "#1F2937", 900: "#111827", 950: "#030712",
};
const GREEN = "#10B981";
const RED = "#EF4444";
const AMBER = "#F59E0B";
const BLUE = "#3B82F6";
const TEAL = "#14B8A6";

// ─── Hooks ─────────────────────────────────────────────────────────────
function useInView(threshold = 0.15) {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) setInView(true); }, { threshold });
    obs.observe(el);
    return () => obs.disconnect();
  }, [threshold]);
  return [ref, inView];
}

// ─── ONYX GEM SVG (with inner bevel) ──────────────────────────────────
function OnyxGem({ size = 20, color = G[950], bevelOpacity = 0.18, style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" fill="none" style={{ flexShrink: 0, ...style }}>
      <rect x="28" y="4" width="34" height="34" rx="5" transform="rotate(45 28 4)" fill={color} />
      <rect x="28" y="12" width="22.5" height="22.5" rx="3" transform="rotate(45 28 12)" fill="none"
        stroke={`rgba(255,255,255,${bevelOpacity})`} strokeWidth="1.8" />
    </svg>
  );
}

// ─── GEM ACCORDION ANIMATION ───────────────────────────────────────────
function GemAccordion({ size = "hero", autoPlay = true, delay = 0, variant = "purple" }) {
  const [playing, setPlaying] = useState(false);
  const hasPlayed = useRef(false);
  const isHero = size === "hero";
  const gemSize = isHero ? 28 : 18;
  const stageSize = isHero ? 44 : 28;
  const finalColor = variant === "purple" ? P : G[950];
  const glowColor = variant === "purple" ? `${P}40` : "rgba(0,0,0,0.18)";
  const restGlow = variant === "purple" ? `${P}18` : "rgba(0,0,0,0.08)";
  const gemColors = ["#E74C3C", "#2ECC71", "#3498DB", "#F39C12", "#9B59B6"];

  useEffect(() => {
    if (!autoPlay || hasPlayed.current) return;
    const timer = setTimeout(() => { hasPlayed.current = true; setPlaying(true); }, delay);
    return () => clearTimeout(timer);
  }, [autoPlay, delay]);

  const replay = () => {
    setPlaying(false);
    requestAnimationFrame(() => { requestAnimationFrame(() => setPlaying(true)); });
  };

  const id = useRef(`gem-${Math.random().toString(36).slice(2, 8)}`).current;

  return (
    <>
      <style>{`
        @keyframes ${id}-drop {
          0% { opacity: 1; transform: rotate(45deg) translateY(${isHero ? "-70px" : "-45px"}) scale(0.4); }
          100% { opacity: 1; transform: rotate(45deg) translateY(0) scale(1); }
        }
        @keyframes ${id}-compress {
          0% { opacity: 1; transform: rotate(45deg) translateY(0) scale(1); }
          50% { opacity: 0.7; transform: rotate(45deg) translateY(0) scale(0.5); }
          100% { opacity: 0; transform: rotate(45deg) translateY(0) scale(0); }
        }
        @keyframes ${id}-final {
          0% { transform: rotate(45deg) scale(1); filter: drop-shadow(0 0 0 transparent); }
          50% { transform: rotate(45deg) scale(${isHero ? 1.35 : 1.25}); filter: drop-shadow(0 0 ${isHero ? "12px" : "6px"} ${glowColor}); }
          100% { transform: rotate(45deg) scale(1); filter: drop-shadow(0 0 ${isHero ? "4px" : "3px"} ${restGlow}); }
        }
        .${id}-stage .gem-piece {
          position: absolute; border-radius: ${isHero ? 4 : 3}px; opacity: 0;
          left: ${(stageSize - gemSize) / 2}px; top: ${(stageSize - gemSize) / 2}px;
          width: ${gemSize}px; height: ${gemSize}px; transform: rotate(45deg);
        }
        .${id}-stage .gem-final-svg {
          position: absolute; opacity: 0;
          left: 0; top: 0; width: ${stageSize}px; height: ${stageSize}px; transform: rotate(45deg);
        }
        ${gemColors.map((_, i) => `.${id}-playing .gem-piece.g-${i} {
          animation: ${id}-drop 0.35s cubic-bezier(0.34,1.56,0.64,1) ${i * 0.12}s forwards,
                     ${id}-compress 0.28s ease-in ${1.1 - i * 0.05}s forwards;
        }`).join("\n")}
        .${id}-playing .gem-final-svg {
          animation: ${id}-drop 0.35s cubic-bezier(0.34,1.56,0.64,1) 0.60s forwards,
                     ${id}-final 0.4s cubic-bezier(0.34,1.56,0.64,1) 1.2s forwards;
        }
      `}</style>
      <div onClick={replay} className={`${id}-stage ${playing ? `${id}-playing` : ""}`}
        style={{ width: stageSize, height: stageSize, position: "relative", cursor: "pointer", flexShrink: 0 }}>
        {gemColors.map((color, i) => (<div key={i} className={`gem-piece g-${i}`} style={{ background: color }} />))}
        <div className="gem-final-svg">
          <OnyxGem size={stageSize} color={finalColor} bevelOpacity={variant === "purple" ? 0.22 : 0.18} style={{ transform: "rotate(-45deg)" }} />
        </div>
      </div>
    </>
  );
}

// ─── HERO LOGO ANIMATION ───────────────────────────────────────────────
function HeroLogoAnimation({ isVisible }) {
  const [textPhase, setTextPhase] = useState(0);
  useEffect(() => {
    if (!isVisible) return;
    const t1 = setTimeout(() => setTextPhase(1), 1500);
    const t2 = setTimeout(() => setTextPhase(2), 1700);
    const t3 = setTimeout(() => setTextPhase(3), 1850);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [isVisible]);

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 36, justifyContent: "center" }}>
      <GemAccordion size="hero" autoPlay={isVisible} delay={300} variant="purple" />
      <span style={{
        fontSize: 52, fontWeight: 800, color: G[950], letterSpacing: "-0.04em",
        opacity: textPhase >= 1 ? 1 : 0, transform: textPhase >= 1 ? "translateX(0)" : "translateX(-10px)",
        transition: "all 0.5s cubic-bezier(0.16,1,0.3,1)",
      }}>onyx</span>
      <div style={{
        width: 1, height: 36, background: G[300],
        opacity: textPhase >= 2 ? 1 : 0, transform: textPhase >= 2 ? "scaleY(1)" : "scaleY(0)",
        transition: "all 0.4s cubic-bezier(0.16,1,0.3,1)",
      }} />
      <SlotText isVisible={textPhase >= 3} />
    </div>
  );
}

// ─── SLOT MACHINE TEXT ─────────────────────────────────────────────────
function SlotText({ isVisible }) {
  const sequence = ["AI", "PM", "HC", "POS", "NP", "AI", "PM", "HC", "POS", "NP", "AI", "PM", "HC", "NP", "SP"];
  const containerRef = useRef(null);

  useEffect(() => {
    if (!isVisible || !containerRef.current) return;
    const el = containerRef.current;
    let cancelled = false;
    const timers = [];

    function render(text, isFinal) {
      if (cancelled) return;
      el.innerHTML = "";
      const span = document.createElement("span");
      span.textContent = text;
      span.style.cssText = `font-size:38px;font-weight:${isFinal ? 700 : 500};letter-spacing:0.5px;color:${isFinal ? P : G[400]};display:inline-block;animation:${isFinal ? "slotBounce 0.6s cubic-bezier(0.34,1.56,0.64,1) forwards" : "slotScrollIn 0.12s ease-out forwards"}`;
      el.appendChild(span);
    }

    render("AI", false);
    let i = 0;
    function tick() {
      if (cancelled) return;
      i++;
      if (i >= sequence.length) { render("SP", true); return; }
      render(sequence[i], false);
      const remaining = sequence.length - i;
      const speed = remaining > 8 ? 80 : remaining > 4 ? 140 : remaining > 2 ? 220 : 350;
      timers.push(setTimeout(tick, speed));
    }
    timers.push(setTimeout(tick, 300));

    return () => {
      cancelled = true;
      timers.forEach(t => clearTimeout(t));
    };
  }, [isVisible]);

  return (
    <>
      <style>{`
        @keyframes slotScrollIn {
          0% { transform: translateY(100%); opacity: 0; }
          40% { opacity: 1; }
          100% { transform: translateY(0); opacity: 1; }
        }
        @keyframes slotBounce {
          0% { transform: translateY(100%) scale(1); opacity: 0; }
          50% { transform: translateY(-8%) scale(1.15); opacity: 1; }
          75% { transform: translateY(3%) scale(1.05); }
          100% { transform: translateY(0) scale(1); opacity: 1; }
        }
      `}</style>
      <div ref={containerRef} style={{
        width: 72, height: 48, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center",
        opacity: isVisible ? 1 : 0, transform: isVisible ? "translateX(0)" : "translateX(-8px)",
        transition: "opacity 0.3s, transform 0.3s",
      }} />
    </>
  );
}

// ─── Demo response engine ──────────────────────────────────────────────
const DEMO_RESPONSES = {
  "vacancy": { channel: "Leasing", color: BLUE, text: "Your portfolio vacancy rate is **8.3%** — 5 of 60 units are currently vacant. That's down from 11.7% last month. Three of the vacant units have active applications in screening.",
    data: [{ label: "Total Units", value: "60" }, { label: "Occupied", value: "55" }, { label: "Vacant", value: "5" }, { label: "Vacancy Rate", value: "8.3%" }] },
  "overdue": { channel: "Collections", color: AMBER, text: "Found **3 overdue tenants** across your portfolio:",
    table: [{ tenant: "Ava Taylor", unit: "Sunset Villas 103", amount: "$2,100", days: "5 days" }, { tenant: "James Wright", unit: "Riverside 102", amount: "$1,850", days: "3 days" }, { tenant: "Lisa Wang", unit: "Harbor View 201", amount: "$1,400", days: "1 day" }],
    action: { label: "Send reminders to all 3?", buttons: ["Send All", "Review Each"] } },
  "revenue": { channel: "Bookkeeping", color: P, text: "Here's your revenue summary for this month:",
    data: [{ label: "Total Revenue", value: "$47,250" }, { label: "Total Expenses", value: "$18,430" }, { label: "Net Income", value: "$28,820" }, { label: "vs Last Month", value: "+12.4%" }] },
  "maintenance": { channel: "Maintenance", color: GREEN, text: "Current maintenance overview:",
    data: [{ label: "Open Requests", value: "8" }, { label: "In Progress", value: "4" }, { label: "Completed (MTD)", value: "23" }, { label: "Avg Resolution", value: "2.4 days" }],
    action: { label: "1 urgent request needs assignment. Assign now?", buttons: ["Assign", "View Details"] } },
  "send_notice": { channel: "Collections", color: AMBER, text: "I've drafted a late payment notice for **Ava Taylor** at Sunset Villas Unit 103. Balance overdue: **$2,100** (5 days past due). The notice includes a 5-day cure period per your lease terms.",
    action: { label: "Ready to send?", buttons: ["Send Now", "Edit Draft", "Skip"] } },
  "lease_renewals": { channel: "Leasing", color: BLUE, text: "Found **4 leases expiring in the next 60 days:**",
    table: [{ tenant: "Rachel Green", unit: "Harbor View 204", amount: "$1,900/mo", days: "30 days" }, { tenant: "Noah Lee", unit: "Maple Ridge 101", amount: "$1,650/mo", days: "38 days" }, { tenant: "Emily Park", unit: "Maple Ridge 104", amount: "$1,450/mo", days: "45 days" }, { tenant: "Tom Hardy", unit: "Pinnacle PH-1", amount: "$3,200/mo", days: "58 days" }],
    action: { label: "Send renewal offers to all 4?", buttons: ["Send Offers", "Review Each"] } },
  "default": { channel: "Onyx AI", color: P, text: "I can help with that. Try asking me about your vacancy rate, overdue tenants, revenue summary, maintenance status, or lease renewals. I can also send notices, record payments, and run reports." },
};

function matchCommand(input) {
  const lower = input.toLowerCase();
  if (lower.includes("vacanc")) return DEMO_RESPONSES.vacancy;
  if (lower.includes("overdue") || lower.includes("late") || lower.includes("delinquen")) return DEMO_RESPONSES.overdue;
  if (lower.includes("revenue") || lower.includes("income") || lower.includes("money") || lower.includes("summary")) return DEMO_RESPONSES.revenue;
  if (lower.includes("maintenance") || lower.includes("repair") || lower.includes("work order")) return DEMO_RESPONSES.maintenance;
  if (lower.includes("notice") || lower.includes("remind") || lower.includes("send")) return DEMO_RESPONSES.send_notice;
  if (lower.includes("renewal") || lower.includes("expir") || lower.includes("lease")) return DEMO_RESPONSES.lease_renewals;
  return DEMO_RESPONSES.default;
}

// ─── Sidebar ───────────────────────────────────────────────────────────
function Sidebar() {
  const DashIcon = () => (<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><rect x="1" y="1" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5"/><rect x="9" y="1" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5"/><rect x="1" y="9" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5"/><rect x="9" y="9" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5"/></svg>);
  const MegaphoneIcon = () => (<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M13 2L6 5H3a1 1 0 00-1 1v2a1 1 0 001 1h3l7 3V2z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/><path d="M6 9v3.5a1 1 0 001 1h1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>);
  const LeaseIcon = () => (<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M4 1h8a1 1 0 011 1v12a1 1 0 01-1 1H4a1 1 0 01-1-1V2a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.5"/><path d="M6 5h4M6 8h4M6 11h2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>);
  const WrenchIcon = () => (<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M10.5 2a3.5 3.5 0 00-3.08 5.15L3 11.6 4.4 13l4.45-4.42A3.5 3.5 0 0010.5 2z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/></svg>);
  const CoinIcon = () => (<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><rect x="2" y="2" width="12" height="12" rx="6" stroke="currentColor" strokeWidth="1.5"/><path d="M8 5v6M6 7.5h4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>);
  const items = [
    { icon: <DashIcon />, label: "Dashboard", active: true },
    { icon: <MegaphoneIcon />, label: "Schedule", sub: 1 },
    { icon: <LeaseIcon />, label: "Dispatch", sub: 1 },
    { icon: <WrenchIcon />, label: "Jobs", sub: 1 },
    { icon: <CoinIcon />, label: "Finance", sub: 1 },
  ];
  return (
    <div style={{ width: 190, background: "#fff", borderRight: `1px solid ${G[200]}`, display: "flex", flexDirection: "column", padding: "16px 12px", flexShrink: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 22, paddingLeft: 4 }}>
        <div style={{ width: 18, height: 18, flexShrink: 0 }}><OnyxGem size={18} color={P} bevelOpacity={0.22} /></div>
        <span style={{ fontWeight: 700, fontSize: 14, color: G[900], letterSpacing: "-0.02em" }}>onyx <span style={{ fontWeight: 400, color: G[400] }}>|</span> <span style={{ fontWeight: 400, color: G[500], fontSize: 13 }}>AI</span></span>
      </div>
      {items.map((item, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 12px", borderRadius: 7, marginBottom: 1,
          background: item.active ? P_L : "transparent", color: item.active ? P : G[600], fontSize: 13, fontWeight: item.active ? 600 : 400 }}>
          <span style={{ fontSize: 13, opacity: 0.8, display: "flex", alignItems: "center" }}>{item.icon}</span><span>{item.label}</span>
          {item.sub && <span style={{ marginLeft: "auto", fontSize: 10, color: G[400] }}>›</span>}
        </div>
      ))}
      <div style={{ marginTop: "auto", padding: "10px", borderTop: `1px solid ${G[100]}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 26, height: 26, borderRadius: "50%", background: P_L, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700, color: P }}>D</div>
          <div><div style={{ fontWeight: 600, color: G[800], fontSize: 11 }}>Demo Business</div><div style={{ color: G[400], fontSize: 9 }}>Admin</div></div>
        </div>
      </div>
    </div>
  );
}

function TypingIndicator() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "10px 14px" }}>
      <div style={{ width: 24, height: 24, borderRadius: "50%", background: P_L, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: 12, height: 12, background: P, borderRadius: 3, transform: "rotate(45deg)" }} />
      </div>
      <div style={{ display: "flex", gap: 3, marginLeft: 6 }}>
        {[0, 1, 2].map((i) => (<div key={i} style={{ width: 6, height: 6, borderRadius: "50%", background: G[400], animation: `typing-dot 1.2s ease-in-out ${i * 0.15}s infinite` }} />))}
      </div>
    </div>
  );
}

function AgentResponse({ response, onAction }) {
  const renderText = (text) => text.split("**").map((part, i) =>
    i % 2 === 1 ? <strong key={i} style={{ color: G[900], fontWeight: 600 }}>{part}</strong> : <span key={i}>{part}</span>);
  return (
    <div style={{ background: "#fff", border: `1px solid ${G[200]}`, borderRadius: 12, padding: "14px 16px", fontSize: 13, lineHeight: 1.6, color: G[700], maxWidth: "92%", boxShadow: "0 1px 3px rgba(0,0,0,0.03)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: response.color }} />
        <span style={{ fontSize: 11, fontWeight: 600, color: response.color }}>{response.channel}</span>
      </div>
      <div style={{ marginBottom: response.data || response.table || response.action ? 12 : 0 }}>{renderText(response.text)}</div>
      {response.data && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: response.action ? 12 : 0 }}>
          {response.data.map((d, i) => (
            <div key={i} style={{ padding: "8px 10px", borderRadius: 8, background: G[50], border: `1px solid ${G[100]}` }}>
              <div style={{ fontSize: 10, color: G[400], marginBottom: 2 }}>{d.label}</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: G[900], letterSpacing: "-0.02em" }}>{d.value}</div>
            </div>))}
        </div>)}
      {response.table && (
        <div style={{ borderRadius: 8, border: `1px solid ${G[200]}`, overflow: "hidden", marginBottom: response.action ? 12 : 0 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead><tr style={{ background: G[50] }}>{Object.keys(response.table[0]).map((k) => (
              <th key={k} style={{ padding: "6px 10px", textAlign: "left", fontSize: 10, fontWeight: 600, color: G[400], textTransform: "uppercase", letterSpacing: "0.04em" }}>{k.replace("_", " ")}</th>
            ))}</tr></thead>
            <tbody>{response.table.map((row, i) => (
              <tr key={i} style={{ borderTop: `1px solid ${G[100]}` }}>{Object.values(row).map((v, j) => (<td key={j} style={{ padding: "6px 10px", color: G[700], fontSize: 12 }}>{v}</td>))}</tr>
            ))}</tbody>
          </table>
        </div>)}
      {response.action && (
        <div style={{ padding: "10px 12px", background: P_50, borderRadius: 8, border: `1px solid ${P}15` }}>
          <div style={{ fontSize: 12, color: G[700], marginBottom: 8 }}>{response.action.label}</div>
          <div style={{ display: "flex", gap: 6 }}>
            {response.action.buttons.map((btn, i) => (
              <button key={i} onClick={() => onAction && onAction(btn)} style={{
                padding: "5px 14px", borderRadius: 7, fontSize: 12, fontWeight: 600,
                border: i === 0 ? "none" : `1px solid ${G[200]}`, background: i === 0 ? G[950] : "#fff", color: i === 0 ? "#fff" : G[700], cursor: "pointer", transition: "all 0.15s",
              }} onMouseEnter={(e) => { if (i === 0) e.target.style.background = G[800]; }} onMouseLeave={(e) => { if (i === 0) e.target.style.background = G[950]; }}>{btn}</button>
            ))}
          </div>
        </div>)}
    </div>
  );
}
// ─── INTERACTIVE COMMAND CENTER ────────────────────────────────────────
function InteractiveCommandCenter({ isVisible }) {
  const [messages, setMessages] = useState([]);
  const [inputVal, setInputVal] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [autoPhase, setAutoPhase] = useState(0);
  const feedRef = useRef(null);
  const inputRef = useRef(null);

  const initialFeed = [
    { time: "2:14 PM", ch: "Collections", color: AMBER, msg: "Tenant Ava Taylor is 5 days overdue — send reminder?", badge: "Urgent", bc: RED },
    { time: "1:48 PM", ch: "Leasing", color: BLUE, msg: "Lead Maya Lopez completed tour — schedule follow-up?", badge: "Input Needed", bc: AMBER },
    { time: "12:30 PM", ch: "Maintenance", color: GREEN, msg: "Work order #1042 completed — approve vendor invoice?", badge: "Input Needed", bc: AMBER },
    { time: "11:15 AM", ch: "Bookkeeping", color: P, msg: "3 imported transactions need classification review", badge: "Review", bc: BLUE },
    { time: "10:00 AM", ch: "Compliance", color: TEAL, msg: "Lease expiring in 30 days — Unit 204, Harbor View", badge: "Upcoming", bc: G[500] },
  ];
  const suggestions = ["How many jobs are booked this week?", "Show overdue tenants", "Revenue summary", "Run maintenance report", "Send lease renewals"];

  useEffect(() => { if (!isVisible || hasInteracted) return; const t = setTimeout(() => { if (!hasInteracted) setAutoPhase(1); }, 3500); return () => clearTimeout(t); }, [isVisible, hasInteracted]);
  useEffect(() => {
    if (autoPhase === 1 && !hasInteracted) {
      const cmd = "How many jobs are booked this week?"; let i = 0;
      const interval = setInterval(() => { i++; setInputVal(cmd.slice(0, i));
        if (i >= cmd.length) { clearInterval(interval); setTimeout(() => { if (!hasInteracted) { handleSendCommand(cmd); setAutoPhase(2); } }, 600); }
      }, 45); return () => clearInterval(interval);
    }
  }, [autoPhase, hasInteracted]);

  const scrollToBottom = useCallback(() => { if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight; }, []);
  useEffect(() => { scrollToBottom(); }, [messages, isTyping, scrollToBottom]);

  const handleSendCommand = useCallback((cmd) => {
    const text = cmd || inputVal.trim(); if (!text) return;
    setHasInteracted(true); setInputVal(""); setMessages((prev) => [...prev, { type: "user", text }]); setIsTyping(true);
    setTimeout(() => { setIsTyping(false); setMessages((prev) => [...prev, { type: "agent", response: matchCommand(text) }]); }, 800 + Math.random() * 1200);
  }, [inputVal]);

  const handleKeyDown = (e) => { if (e.key === "Enter") { e.preventDefault(); handleSendCommand(); } };
  const handleAction = (action) => {
    setMessages((prev) => [...prev, { type: "user", text: action }]); setIsTyping(true);
    setTimeout(() => { setIsTyping(false);
      const r = { "Send All": { channel: "Collections", color: AMBER, text: "Done! Sent late payment reminders to all 3 overdue tenants. I'll notify you when any of them make a payment." },
        "Send Offers": { channel: "Leasing", color: BLUE, text: "Renewal offers sent to all 4 tenants. Each offer includes a 3% rent increase per your default settings. I'll track responses and notify you." },
        "Send Now": { channel: "Collections", color: AMBER, text: "Late payment notice sent to Ava Taylor at Sunset Villas Unit 103. Email delivered successfully. I'll flag when payment is received." },
        "Assign": { channel: "Maintenance", color: GREEN, text: "Assigned the urgent AC repair at Unit 105 to CoolAir HVAC. They've been notified and typically respond within 2 hours." } };
      setMessages((prev) => [...prev, { type: "agent", response: r[action] || { channel: "Onyx AI", color: P, text: `Got it — "${action}" confirmed. Action completed.` } }]);
    }, 600 + Math.random() * 800);
  };

  return (
    <div style={{ display: "flex", height: 500, background: "#fff", fontFamily: "'Satoshi', 'DM Sans', sans-serif" }}>
      <Sidebar />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ padding: "12px 22px", borderBottom: `1px solid ${G[100]}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontWeight: 700, fontSize: 16, color: G[900] }}>Dashboard</span>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <span style={{ fontSize: 11, color: P, fontWeight: 600, background: P_L, padding: "3px 11px", borderRadius: 20 }}>{5 + messages.filter((m) => m.type === "agent" && m.response?.action).length} pending</span>
            <span style={{ fontSize: 11, color: G[500], cursor: "pointer" }}>Scan all agents</span>
          </div>
        </div>
        <div style={{ padding: "0 22px", borderBottom: `1px solid ${G[100]}` }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: G[900], padding: "8px 0 4px" }}>Command Center</div>
          <div style={{ display: "flex", gap: 0 }}>
            {["All", "Active", "Collections", "Leasing", "Maintenance", "Accounting"].map((tab, i) => (
              <div key={tab} style={{ padding: "5px 13px 9px", fontSize: 12, fontWeight: i === 0 ? 600 : 400, color: i === 0 ? P : G[500], borderBottom: i === 0 ? `2px solid ${P}` : "2px solid transparent" }}>{tab}</div>))}
          </div>
        </div>
        <div ref={feedRef} style={{ flex: 1, overflow: "auto", scrollBehavior: "smooth" }}>
          <div style={{ padding: "8px 22px", fontSize: 11, color: G[400] }}>☆ System connected. Command center is ready for input.</div>
          {initialFeed.map((t, i) => (
            <div key={`init-${i}`} style={{ display: "flex", alignItems: "center", padding: "9px 22px", gap: 12, borderBottom: `1px solid ${G[50]}`, background: i === 0 ? P_50 : "transparent",
              opacity: isVisible ? 1 : 0, transform: isVisible ? "translateX(0)" : "translateX(12px)", transition: `all 0.5s cubic-bezier(0.16,1,0.3,1) ${0.3 + i * 0.08}s` }}>
              <span style={{ fontSize: 10, color: G[400], width: 50, flexShrink: 0, fontFamily: "monospace" }}>{t.time}</span>
              <div style={{ width: 6, height: 6, borderRadius: "50%", background: t.color, flexShrink: 0 }} />
              <span style={{ fontSize: 11, fontWeight: 600, color: G[700], width: 85, flexShrink: 0 }}>{t.ch}</span>
              <span style={{ fontSize: 11, color: G[700], flex: 1 }}>{t.msg}</span>
              <span style={{ fontSize: 9, fontWeight: 600, padding: "2px 9px", borderRadius: 20, color: "#fff", background: t.bc, flexShrink: 0 }}>{t.badge}</span>
            </div>))}
          {messages.length > 0 && (<div style={{ borderTop: `1px solid ${G[200]}`, marginTop: 4 }}><div style={{ padding: "8px 22px", fontSize: 10, color: P, fontWeight: 600, letterSpacing: "0.04em", textTransform: "uppercase" }}>✦ Live Demo</div></div>)}
          {messages.map((msg, i) => (
            <div key={i} style={{ padding: "8px 22px", display: "flex", justifyContent: msg.type === "user" ? "flex-end" : "flex-start", animation: "message-in 0.35s cubic-bezier(0.16,1,0.3,1)" }}>
              {msg.type === "user" ? <div style={{ padding: "9px 16px", borderRadius: 12, fontSize: 13, background: G[950], color: "#fff", maxWidth: "70%" }}>{msg.text}</div>
                : <AgentResponse response={msg.response} onAction={handleAction} />}
            </div>))}
          {isTyping && <div style={{ padding: "4px 22px" }}><TypingIndicator /></div>}
        </div>
        {messages.length === 0 && (
          <div style={{ padding: "8px 22px", borderTop: `1px solid ${G[100]}`, display: "flex", gap: 6, flexWrap: "wrap", opacity: isVisible ? 1 : 0, transform: isVisible ? "translateY(0)" : "translateY(8px)", transition: "all 0.5s ease 1s" }}>
            <span style={{ fontSize: 11, color: G[400], lineHeight: "28px", marginRight: 4 }}>Try:</span>
            {suggestions.map((s, i) => (
              <button key={i} onClick={() => { setHasInteracted(true); handleSendCommand(s); }} style={{ padding: "4px 12px", borderRadius: 16, border: `1px solid ${G[200]}`, background: "#fff", fontSize: 11, color: G[600], cursor: "pointer", transition: "all 0.15s", whiteSpace: "nowrap" }}
                onMouseEnter={(e) => { e.target.style.borderColor = P; e.target.style.color = P; e.target.style.background = P_50; }}
                onMouseLeave={(e) => { e.target.style.borderColor = G[200]; e.target.style.color = G[600]; e.target.style.background = "#fff"; }}>{s}</button>))}
          </div>)}
        <div style={{ padding: "10px 22px", borderTop: `1px solid ${G[100]}`, display: "flex", gap: 8 }}>
          <div style={{ position: "relative", flex: 1 }}>
            <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", fontSize: 13, color: G[400], pointerEvents: "none" }}>☆</span>
            <input ref={inputRef} type="text" value={inputVal} onChange={(e) => { setInputVal(e.target.value); setHasInteracted(true); }} onKeyDown={handleKeyDown}
              placeholder="Ask Onyx anything or give a command..." style={{ width: "100%", padding: "9px 14px 9px 30px", borderRadius: 8, border: `1px solid ${G[200]}`, fontSize: 13, color: G[800], background: G[50], outline: "none", fontFamily: "'Satoshi','DM Sans',sans-serif", transition: "border-color 0.15s" }}
              onFocus={(e) => e.target.style.borderColor = P} onBlur={(e) => e.target.style.borderColor = G[200]} />
          </div>
          <button onClick={() => handleSendCommand()} style={{ padding: "8px 20px", borderRadius: 8, background: P, color: "#fff", fontSize: 13, fontWeight: 600, border: "none", cursor: "pointer", transition: "all 0.15s", opacity: inputVal.trim() ? 1 : 0.6 }}
            onMouseEnter={(e) => e.target.style.background = P_D} onMouseLeave={(e) => e.target.style.background = P}>Send</button>
        </div>
        <div style={{ padding: "10px 22px", borderTop: `1px solid ${G[100]}`, display: "flex", gap: 10 }}>
          {[{ name: "Collections Agent", count: 5, color: AMBER }, { name: "Leasing Agent", count: 8, color: BLUE }, { name: "Maintenance Agent", count: 4, color: GREEN }].map((ch, i) => (
            <div key={i} style={{ flex: 1, padding: "8px 12px", borderRadius: 8, border: `1px solid ${G[200]}`, background: "#fff", display: "flex", alignItems: "center", gap: 6,
              opacity: isVisible ? 1 : 0, transform: isVisible ? "translateY(0)" : "translateY(8px)", transition: `all 0.5s ease ${0.8 + i * 0.1}s` }}>
              <div style={{ width: 7, height: 7, borderRadius: "50%", background: ch.color }} />
              <span style={{ fontSize: 11, fontWeight: 600, color: G[800] }}>{ch.name}</span>
              <span style={{ fontSize: 9, color: "#fff", background: P, padding: "1px 6px", borderRadius: 10, fontWeight: 600, marginLeft: "auto" }}>{ch.count}</span>
              <div style={{ width: 28, height: 14, borderRadius: 7, background: P_L, position: "relative" }}><div style={{ width: 10, height: 10, borderRadius: "50%", background: P, position: "absolute", right: 2, top: 2 }} /></div>
            </div>))}
        </div>
      </div>
    </div>
  );
}

// ─── UNIQUE FEATURE MOCKUPS ────────────────────────────────────────────
function FeatureMini({ type }) {
  const box = { fontFamily: "'Satoshi','DM Sans',sans-serif", fontSize: 12, background: "#fff", borderRadius: 10, border: `1px solid ${G[200]}`, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" };

  if (type === "command-center") return (
    <div style={box}>
      <div style={{ padding: "8px 12px", borderBottom: `1px solid ${G[100]}`, fontWeight: 600, fontSize: 12, color: G[900], display: "flex", alignItems: "center", gap: 6 }}>
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: GREEN }} />Command Center</div>
      <div style={{ padding: "10px 12px" }}>
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 6 }}>
          <div style={{ padding: "6px 10px", borderRadius: 8, background: G[950], color: "#fff", fontSize: 11, maxWidth: "75%" }}>Show overdue tenants</div>
        </div>
        <div style={{ padding: "8px 10px", borderRadius: 8, background: G[50], border: `1px solid ${G[100]}`, fontSize: 11, color: G[700], lineHeight: 1.5 }}>
          Found <strong style={{ color: G[900] }}>3 overdue</strong> across your portfolio. Ava Taylor owes $2,100 (5 days)...
          <div style={{ display: "flex", gap: 4, marginTop: 6 }}>
            <span style={{ padding: "3px 10px", borderRadius: 5, background: G[950], color: "#fff", fontSize: 10, fontWeight: 600 }}>Send Reminders</span>
            <span style={{ padding: "3px 10px", borderRadius: 5, background: G[100], color: G[600], fontSize: 10 }}>Review</span>
          </div>
        </div>
      </div>
    </div>);

  if (type === "listing-automation") return (
    <div style={box}>
      <div style={{ padding: "8px 12px", borderBottom: `1px solid ${G[100]}`, fontWeight: 600, fontSize: 12, color: G[900] }}>Listing Manager</div>
      <div style={{ padding: "10px 12px" }}>
        {[{ unit: "Sunset Villas 103", rent: "$1,850/mo", status: "Live", sc: GREEN },
          { unit: "Riverside 205", rent: "$2,100/mo", status: "Draft", sc: G[400] },
          { unit: "Harbor View 301", rent: "$1,650/mo", status: "Live", sc: GREEN }].map((l, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0", borderBottom: i < 2 ? `1px solid ${G[50]}` : "none" }}>
            <div style={{ width: 32, height: 22, borderRadius: 4, background: G[100], flexShrink: 0 }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: G[800] }}>{l.unit}</div>
              <div style={{ fontSize: 10, color: G[400] }}>{l.rent}</div>
            </div>
            <span style={{ fontSize: 9, fontWeight: 600, padding: "1px 7px", borderRadius: 10, color: l.sc, background: `${l.sc}12`, border: `1px solid ${l.sc}25` }}>{l.status}</span>
          </div>))}
      </div>
    </div>);

  if (type === "leasing") return (
    <div style={box}>
      <div style={{ padding: "8px 12px", borderBottom: `1px solid ${G[100]}`, fontWeight: 600, fontSize: 12, color: G[900] }}>Leasing Pipeline</div>
      <div style={{ display: "flex", gap: 8, padding: "10px 12px" }}>
        {[{ l: "Applied", c: 12, color: BLUE }, { l: "Screening", c: 5, color: P }, { l: "Approved", c: 8, color: AMBER }, { l: "Signed", c: 3, color: GREEN }].map((s, i) => (
          <div key={i} style={{ flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 6 }}>
              <div style={{ width: 6, height: 6, borderRadius: "50%", background: s.color }} />
              <span style={{ fontSize: 10, fontWeight: 600, color: G[600] }}>{s.l}</span>
              <span style={{ fontSize: 9, color: G[400] }}>{s.c}</span>
            </div>
            {[1, 2].map((_, j) => (
              <div key={j} style={{ height: 28, borderRadius: 5, border: `1px solid ${G[200]}`, marginBottom: 4, background: G[25], padding: "4px 6px" }}>
                <div style={{ width: "70%", height: 4, background: G[200], borderRadius: 2, marginBottom: 3 }} />
                <div style={{ width: "40%", height: 3, background: G[100], borderRadius: 2 }} />
              </div>))}
          </div>))}
      </div>
    </div>);

  if (type === "operations") return (
    <div style={box}>
      <div style={{ padding: "8px 12px", borderBottom: `1px solid ${G[100]}`, fontWeight: 600, fontSize: 12, color: G[900] }}>Work Orders</div>
      {[{ id: "#1042", t: "Leaking faucet — Unit 201", s: "In Progress", sc: BLUE },
        { id: "#1041", t: "AC not cooling — Unit 105", s: "Assigned", sc: P },
        { id: "#1040", t: "Broken door latch — Unit 302", s: "Open", sc: AMBER }].map((r, i) => (
        <div key={i} style={{ padding: "6px 12px", borderBottom: `1px solid ${G[50]}`, display: "flex", alignItems: "center", gap: 8, fontSize: 11 }}>
          <span style={{ color: G[400], fontFamily: "monospace", fontSize: 10 }}>{r.id}</span>
          <span style={{ color: G[700], flex: 1, fontWeight: 500 }}>{r.t}</span>
          <span style={{ fontSize: 9, fontWeight: 600, padding: "1px 7px", borderRadius: 10, color: r.sc, background: `${r.sc}12`, border: `1px solid ${r.sc}25` }}>{r.s}</span>
        </div>))}
    </div>);

  if (type === "accounting") return (
    <div style={box}>
      <div style={{ padding: "8px 12px", borderBottom: `1px solid ${G[100]}`, fontWeight: 600, fontSize: 12, color: G[900] }}>Profit & Loss</div>
      <div style={{ padding: "10px 12px" }}>
        {[{ l: "Rental Income", v: "$47,250", c: GREEN }, { l: "Operating Expenses", v: "($18,430)", c: RED }, { l: "  Repairs & Maintenance", v: "$4,200", c: G[500], indent: true }, { l: "  Insurance", v: "$2,100", c: G[500], indent: true }].map((r, i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderBottom: i < 1 ? `1px solid ${G[100]}` : "none" }}>
            <span style={{ fontSize: 11, color: r.indent ? G[400] : G[700], fontWeight: r.indent ? 400 : 500 }}>{r.l}</span>
            <span style={{ fontSize: 11, fontWeight: 600, color: r.c }}>{r.v}</span>
          </div>))}
        <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0 0", borderTop: `1px solid ${G[200]}`, marginTop: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: G[900] }}>Net Income</span>
          <span style={{ fontSize: 12, fontWeight: 700, color: P }}>$28,820</span>
        </div>
      </div>
    </div>);

  if (type === "reports") return (
    <div style={box}>
      <div style={{ padding: "8px 12px", borderBottom: `1px solid ${G[100]}`, fontWeight: 600, fontSize: 12, color: G[900] }}>Reports</div>
      <div style={{ padding: "10px 12px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 8 }}>
          {[{ l: "Vacancy", v: "8.3%", c: BLUE }, { l: "Avg Rent", v: "$1,840", c: P }, { l: "Delinquency", v: "4.2%", c: AMBER }, { l: "NOI", v: "$28.8K", c: GREEN }].map((d, i) => (
            <div key={i} style={{ padding: "6px 8px", borderRadius: 6, background: G[50], border: `1px solid ${G[100]}` }}>
              <div style={{ fontSize: 9, color: G[400] }}>{d.l}</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: d.c }}>{d.v}</div>
            </div>))}
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 32 }}>
          {[35, 50, 30, 60, 45, 75, 40, 65, 55, 80, 50, 85].map((h, i) => (
            <div key={i} style={{ flex: 1, height: h * 0.38, background: i >= 10 ? P : `${P}30`, borderRadius: "2px 2px 0 0" }} />))}
        </div>
      </div>
    </div>);

  return null;
}

// ─── TRANSLUCENT CASCADE BACKGROUND ───────────────────────────────────
function CascadeBackground({ accent = "#7C3AED" }) {
  const tiles = [
    // Top-right cascade (loosely overlapping)
    { x: 92, y: 1, s: 120 }, { x: 85, y: 5, s: 90 }, { x: 90, y: 10, s: 70 },
    { x: 82, y: 8, s: 60 }, { x: 95, y: 14, s: 80 }, { x: 88, y: 18, s: 50 },
    { x: 78, y: 15, s: 55 },
    // Bottom-left cascade (loosely overlapping)
    { x: 5, y: 70, s: 110 }, { x: 12, y: 74, s: 80 }, { x: 3, y: 78, s: 65 },
    { x: 15, y: 71, s: 70 }, { x: 8, y: 82, s: 50 }, { x: 18, y: 78, s: 55 },
    // Bottom-right cluster
    { x: 84, y: 82, s: 80 }, { x: 80, y: 86, s: 60 }, { x: 88, y: 88, s: 50 },
    { x: 76, y: 84, s: 65 },
    // Right edge (mid-height)
    { x: 95, y: 36, s: 65 }, { x: 92, y: 44, s: 50 }, { x: 97, y: 52, s: 45 },
    // Left edge (mid-height)
    { x: 3, y: 45, s: 55 }, { x: 6, y: 53, s: 42 }, { x: 2, y: 60, s: 48 },
  ];
  const uid = `cb-${Math.random().toString(36).slice(2,6)}`;
  return (
    <div style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 0, overflow: "hidden" }}>
      <svg width="100%" height="100%" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" style={{ position: "absolute", inset: 0 }}>
        <defs>
          {tiles.map((t, i) => {
            const cx = t.x * 14.4;
            const cy = t.y * 9;
            return (
              <linearGradient key={`g${i}`} id={`${uid}-g${i}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={accent} stopOpacity={0.6} />
                <stop offset="50%" stopColor={accent} stopOpacity={0.3} />
                <stop offset="100%" stopColor={accent} stopOpacity={0.1} />
              </linearGradient>
            );
          })}
        </defs>
        {tiles.map((t, i) => {
          const cx = t.x * 14.4;
          const cy = t.y * 9;
          const rx = t.s > 80 ? 14 : t.s > 50 ? 10 : 6;
          const o = t.s > 90 ? 0.14 : t.s > 60 ? 0.17 : 0.20;
          return (
            <g key={i} transform={`rotate(45 ${cx} ${cy})`}>
              {/* Glass fill */}
              <rect
                x={cx - t.s / 2} y={cy - t.s / 2}
                width={t.s} height={t.s} rx={rx}
                fill={`url(#${uid}-g${i})`} opacity={o}
              />
              {/* Glass edge highlight */}
              <rect
                x={cx - t.s / 2} y={cy - t.s / 2}
                width={t.s} height={t.s} rx={rx}
                fill="none"
                stroke={accent} strokeWidth="1" opacity={o * 0.5}
              />
              {/* Inner bevel line */}
              <rect
                x={cx - t.s / 2 + t.s * 0.15} y={cy - t.s / 2 + t.s * 0.15}
                width={t.s * 0.7} height={t.s * 0.7} rx={rx * 0.7}
                fill="none"
                stroke="rgba(255,255,255,0.5)" strokeWidth="0.8" opacity={o}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ─── NAV LOGO ──────────────────────────────────────────────────────────
function NavLogo() {
  const [playCount, setPlayCount] = useState(0);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }} onMouseEnter={() => setPlayCount(c => c + 1)}>
      <GemAccordion key={playCount} size="nav" autoPlay={true} delay={0} variant="dark" />
      <span style={{ fontWeight: 800, fontSize: 18, color: G[900], letterSpacing: "-0.04em" }}>onyx <span style={{ fontWeight: 400, color: G[300] }}>|</span> <span style={{ fontWeight: 500, color: G[500], fontSize: 16 }}>AI</span></span>
    </div>
  );
}
// ─── MAIN PAGE ─────────────────────────────────────────────────────────
export default function OnyxSPLanding() {
  const [scrollY, setScrollY] = useState(0);
  const [heroRef, heroVis] = useInView(0.05);
  const [featRef, featVis] = useInView(0.08);
  const [agentsRef, agentsVis] = useInView(0.12);
  const [servicesRef, servicesVis] = useInView(0.15);
  const [priceRef, priceVis] = useInView(0.1);
  const [whyRef, whyVis] = useInView(0.1);
  const [ctaRef, ctaVis] = useInView(0.1);

  useEffect(() => { const h = () => setScrollY(window.scrollY); window.addEventListener("scroll", h, { passive: true }); return () => window.removeEventListener("scroll", h); }, []);

  const a = (vis, d = 0) => ({ opacity: vis ? 1 : 0, transform: vis ? "translateY(0)" : "translateY(28px)", transition: `all 0.7s cubic-bezier(0.16,1,0.3,1) ${d}s` });

  const FeatIconBolt = () => (<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M11 1L3 12h6l-1 7 8-11h-6l1-7z" stroke="#14B8A6" strokeWidth="1.5" strokeLinejoin="round"/></svg>);
  const FeatIconAntenna = () => (<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="6" r="2" stroke="#14B8A6" strokeWidth="1.5"/><path d="M5 3a7 7 0 0110 0M7 5a4 4 0 016 0M10 8v7M6 18h8" stroke="#14B8A6" strokeWidth="1.5" strokeLinecap="round"/></svg>);
  const FeatIconClipboard = () => (<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><rect x="4" y="3" width="12" height="14" rx="2" stroke="#14B8A6" strokeWidth="1.5"/><path d="M7 1h6v3a1 1 0 01-1 1H8a1 1 0 01-1-1V1z" stroke="#14B8A6" strokeWidth="1.3"/><path d="M8 9h4M8 12h3" stroke="#14B8A6" strokeWidth="1.2" strokeLinecap="round"/></svg>);
  const FeatIconWrench = () => (<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M13.5 3a4 4 0 00-3.5 5.85L5 14l1.5 1.5 5.15-5A4 4 0 0013.5 3z" stroke="#14B8A6" strokeWidth="1.5" strokeLinejoin="round"/></svg>);
  const FeatIconCoin = () => (<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="7" stroke="#14B8A6" strokeWidth="1.5"/><path d="M10 6v8M7.5 8.5h5M7.5 11.5h5" stroke="#14B8A6" strokeWidth="1.2" strokeLinecap="round"/></svg>);
  const FeatIconChart = () => (<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><rect x="2" y="10" width="3" height="7" rx="0.5" stroke="#14B8A6" strokeWidth="1.3"/><rect x="7" y="6" width="3" height="11" rx="0.5" stroke="#14B8A6" strokeWidth="1.3"/><rect x="12" y="3" width="3" height="14" rx="0.5" stroke="#14B8A6" strokeWidth="1.3"/></svg>);

  const features = [
    { icon: <FeatIconBolt />, title: "AI Command Center", desc: "Talk to your portfolio in plain English. Onyx surfaces what needs attention and takes action when you say go — reminders, notices, payments, reports.", mockup: "command-center" },
    { icon: <FeatIconAntenna />, title: "Scheduling", desc: "Drag-and-drop calendar for technicians and crews. Onyx optimizes routes, avoids double-booking, and sends customers automated confirmations and reminders.", mockup: "listing-automation" },
    { icon: <FeatIconClipboard />, title: "Dispatch", desc: "Assign jobs to the right technician based on skill, location, and availability. Real-time status tracking from dispatch to completion.", mockup: "leasing" },
    { icon: <FeatIconWrench />, title: "Estimates & Invoicing", desc: "Generate estimates on-site, convert to invoices on approval, and collect payment � all from one workflow. No double entry.", mockup: "operations" },
    { icon: <FeatIconCoin />, title: "Accounting", desc: "Real double-entry books. Chart of accounts, journal entries, and bank reconciliation — not a spreadsheet with a fancy skin.", mockup: "accounting" },
    { icon: <FeatIconChart />, title: "Reports", desc: "P&L, balance sheet, trial balance, rent roll, cash flow, tax summary, and owner statements. All generated from your real books.", mockup: "reports" },
  ];

  return (
    <div style={{ fontFamily: "'Satoshi','DM Sans',sans-serif", color: G[900], background: "#fff", minHeight: "100vh", overflowX: "hidden", position: "relative" }}>
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
      <link href="https://api.fontshare.com/v2/css?f[]=satoshi@400,500,600,700,800,900&display=swap" rel="stylesheet" />
      <style>{`
        @keyframes blink{0%,100%{opacity:1}50%{opacity:0}}
        @keyframes ticker{0%{transform:translateX(0)}100%{transform:translateX(-50%)}}
        @keyframes typing-dot{0%,60%,100%{opacity:.3;transform:translateY(0)}30%{opacity:1;transform:translateY(-3px)}}
        @keyframes message-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        @keyframes slot-land{0%{transform:scale(1)}50%{transform:scale(1.25)}100%{transform:scale(1)}}
        @keyframes slot-tick{0%{transform:translateY(8px);opacity:0.3}100%{transform:translateY(0);opacity:1}}
        *{margin:0;padding:0;box-sizing:border-box}html{scroll-behavior:smooth}
        input::placeholder{color:${G[400]};font-family:'Satoshi','DM Sans',sans-serif}
      `}</style>

      <CascadeBackground accent={P} />

      {/* NAV */}
      <nav style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 100, padding: "0 40px", height: 64, display: "flex", alignItems: "center", justifyContent: "space-between",
        background: scrollY > 20 ? "rgba(255,255,255,0.92)" : "transparent", backdropFilter: scrollY > 20 ? "blur(16px) saturate(180%)" : "none",
        borderBottom: scrollY > 20 ? `1px solid ${G[100]}` : "1px solid transparent", transition: "all 0.35s cubic-bezier(0.16,1,0.3,1)" }}>
        <NavLogo />
        <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
          {[
            { label: "Features", href: "#features" },
            { label: "Pricing", href: "#pricing" },
            { label: "Why Onyx?", href: "#why-onyx" },
          ].map((item) => (
            <a key={item.label} href={item.href} style={{ fontSize: 14, color: G[600], textDecoration: "none", fontWeight: 500, transition: "color 0.15s" }}
              onMouseEnter={(e) => e.target.style.color = G[900]} onMouseLeave={(e) => e.target.style.color = G[600]}>{item.label}</a>))}
          <a href="/login" style={{ fontSize: 14, color: G[700], textDecoration: "none", fontWeight: 600 }}>Log In</a>
          <a href="/register" style={{ fontSize: 14, color: "#fff", textDecoration: "none", fontWeight: 600, background: G[950], padding: "9px 22px", borderRadius: 8, boxShadow: "0 1px 3px rgba(0,0,0,0.12)", transition: "all 0.2s" }}
            onMouseEnter={(e) => { e.target.style.transform = "translateY(-1px)"; e.target.style.boxShadow = "0 4px 12px rgba(0,0,0,0.15)"; }}
            onMouseLeave={(e) => { e.target.style.transform = "translateY(0)"; e.target.style.boxShadow = "0 1px 3px rgba(0,0,0,0.12)"; }}>Get Started Free</a>
        </div>
      </nav>

      {/* HERO */}
      <section ref={heroRef} style={{ paddingTop: 140, position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", top: -120, right: -100, width: 600, height: 600, background: `radial-gradient(ellipse at 70% 30%, ${P}06 0%, transparent 60%)`, pointerEvents: "none" }} />
        <div style={{ position: "absolute", inset: 0, opacity: 0.018, backgroundImage: `linear-gradient(${G[400]} 1px, transparent 1px), linear-gradient(90deg, ${G[400]} 1px, transparent 1px)`, backgroundSize: "64px 64px", pointerEvents: "none" }} />
        <div style={{ position: "relative", maxWidth: 720, margin: "0 auto", textAlign: "center", padding: "0 24px" }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 16px 6px 10px", borderRadius: 24, border: `1px solid ${G[200]}`, background: "#fff", fontSize: 13, color: G[600], marginBottom: 28, boxShadow: "0 1px 3px rgba(0,0,0,0.04)", ...a(heroVis, 0) }}>
            <span style={{ background: P, color: "#fff", fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 12 }}>NEW</span>
            AI-native service business management
          </div>
          <div style={{ ...a(heroVis, 0.06) }}><HeroLogoAnimation isVisible={heroVis} /></div>
          <h1 style={{ fontSize: 48, fontWeight: 800, lineHeight: 1.15, color: G[950], letterSpacing: "-0.04em", marginTop: -8, ...a(heroVis, 0.08) }}>
            The AI Command Center for<br /><span style={{ background: `linear-gradient(135deg, ${P} 0%, ${P_D} 100%)`, WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>modern service professionals</span>
          </h1>
          <p style={{ fontSize: 18, color: G[500], lineHeight: 1.65, maxWidth: 560, margin: "20px auto 36px", ...a(heroVis, 0.16) }}>
            Agent orchestration, scheduling, dispatch, estimates, invoicing, and accounting from a single pane of glass.
          </p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", ...a(heroVis, 0.24) }}>
            <a href="/register" style={{ fontSize: 16, color: "#fff", textDecoration: "none", fontWeight: 700, background: G[950], padding: "14px 32px", borderRadius: 10, boxShadow: "0 4px 16px rgba(0,0,0,0.08)", transition: "all 0.2s" }}
              onMouseEnter={(e) => { e.target.style.transform = "translateY(-2px)"; e.target.style.boxShadow = "0 4px 20px rgba(0,0,0,0.15)"; }}
              onMouseLeave={(e) => { e.target.style.transform = "translateY(0)"; e.target.style.boxShadow = "0 4px 16px rgba(0,0,0,0.08)"; }}>Get Started — It's Free</a>
            <a href="https://demo.onyx-pm.com" target="_blank" rel="noopener noreferrer" style={{ fontSize: 16, color: P, textDecoration: "none", fontWeight: 600, padding: "14px 28px", borderRadius: 10, border: `1px solid ${P}30`, background: P_50, transition: "all 0.15s", display: "flex", alignItems: "center", gap: 8 }}
              onMouseEnter={(e) => { e.currentTarget.style.background = P_L; e.currentTarget.style.borderColor = `${P}50`; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = P_50; e.currentTarget.style.borderColor = `${P}30`; }}>
              <span style={{ fontSize: 18 }}>▶</span> Try the demo</a>
          </div>
          <p style={{ fontSize: 13, color: G[400], marginTop: 14, ...a(heroVis, 0.3) }}>Free up to 5 technicians · No credit card required</p>
        </div>
        {/* Interactive demo */}
        <div style={{ maxWidth: 1060, margin: "48px auto 0", padding: "0 40px", ...a(heroVis, 0.32) }}>
          <div style={{ textAlign: "center", marginBottom: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
            <div style={{ width: 20, height: 1, background: G[300] }} />
            <span style={{ fontSize: 12, fontWeight: 600, color: G[500], letterSpacing: "0.04em", textTransform: "uppercase" }}>↓ Interactive demo — try typing a command below</span>
            <div style={{ width: 20, height: 1, background: G[300] }} />
          </div>
          <div style={{ borderRadius: 16, overflow: "hidden", border: `1px solid ${G[200]}`, boxShadow: "0 20px 80px rgba(0,0,0,0.08), 0 4px 16px rgba(0,0,0,0.04), 0 0 0 1px rgba(0,0,0,0.02)" }}>
            <div style={{ padding: "10px 16px", background: G[50], borderBottom: `1px solid ${G[200]}`, display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ display: "flex", gap: 6 }}>
                <div style={{ width: 10, height: 10, borderRadius: "50%", background: "#FF5F57" }} />
                <div style={{ width: 10, height: 10, borderRadius: "50%", background: "#FEBC2E" }} />
                <div style={{ width: 10, height: 10, borderRadius: "50%", background: "#28C840" }} />
              </div>
              <div style={{ flex: 1, maxWidth: 340, margin: "0 auto", padding: "4px 14px", borderRadius: 6, background: "#fff", border: `1px solid ${G[200]}`, fontSize: 11, color: G[400], textAlign: "center", fontFamily: "'JetBrains Mono',monospace" }}>app.onyx-sp.com</div>
              <div style={{ fontSize: 11, color: P, fontWeight: 600, padding: "2px 10px", borderRadius: 6, background: P_50, border: `1px solid ${P}20` }}>LIVE DEMO</div>
            </div>
            <InteractiveCommandCenter isVisible={heroVis} />
          </div>
        </div>
      </section>

      {/* SPACER */}
      <div style={{ height: 64 }} />

      {/* FEATURES */}
      <section id="features" ref={featRef} style={{ padding: "96px 40px", maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: 60, ...a(featVis) }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: P, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 12 }}>
            <div style={{ width: 20, height: 1, background: P }} /> Platform <div style={{ width: 20, height: 1, background: P }} /></div>
          <h2 style={{ fontSize: 42, fontWeight: 800, letterSpacing: "-0.04em", marginBottom: 14, color: G[950] }}>One platform, every workflow</h2>
          <p style={{ fontSize: 17, color: G[500], maxWidth: 520, margin: "0 auto" }}>Scheduling, dispatch, estimates, invoicing, accounting, and reporting — integrated and designed to work together.</p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16, ...a(featVis, 0.12) }}>
          {features.map((f, i) => (
            <div key={i} style={{ padding: "28px 24px", borderRadius: 14, border: `1px solid ${G[200]}`, background: "#fff", transition: "all 0.25s cubic-bezier(0.16,1,0.3,1)", cursor: "default" }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = P + "30"; e.currentTarget.style.boxShadow = `0 8px 24px ${P}06`; e.currentTarget.style.transform = "translateY(-2px)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = G[200]; e.currentTarget.style.boxShadow = "none"; e.currentTarget.style.transform = "translateY(0)"; }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: P_50, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 16, border: `1px solid ${P}15` }}>{f.icon}</div>
              <h3 style={{ fontSize: 17, fontWeight: 700, color: G[900], marginBottom: 8, letterSpacing: "-0.02em" }}>{f.title}</h3>
              <p style={{ fontSize: 14, color: G[500], lineHeight: 1.65, marginBottom: 16 }}>{f.desc}</p>
              <FeatureMini type={f.mockup} />
            </div>))}
        </div>
      </section>

      {/* AGENT CHANNELS */}
      <section ref={agentsRef} style={{ padding: "80px 40px", background: "#fff" }}>
        <div style={{ maxWidth: 1000, margin: "0 auto", ...a(agentsVis) }}>
          <div style={{ textAlign: "center", marginBottom: 48 }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: P, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 12 }}>
              <div style={{ width: 20, height: 1, background: P }} /> Agent Channels <div style={{ width: 20, height: 1, background: P }} /></div>
            <h2 style={{ fontSize: 36, fontWeight: 800, letterSpacing: "-0.035em", color: G[950], marginBottom: 12 }}>Your AI workforce, configured your way</h2>
            <p style={{ fontSize: 17, color: G[500], maxWidth: 580, margin: "0 auto" }}>Each agent runs independently — scanning your portfolio, surfacing tasks, and waiting for your approval before acting. Add new agents or customize existing ones with skills.</p>
          </div>

          {/* Agent grid mockup */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 40 }}>
            {[
              { name: "Collections Agent", icon: "⚡", desc: "Review late payment follow-ups and collection flow.", tasks: 8, active: true },
              { name: "Leasing Agent", icon: "📋", desc: "Review lease changes and tenant onboarding tasks.", tasks: 14, active: true },
              { name: "Maintenance Agent", icon: "🔧", desc: "Prioritize maintenance requests and repairs.", tasks: 4, active: true },
              { name: "Bookkeeping Agent", icon: "💰", desc: "Review bookkeeping and ledger completion tasks.", tasks: 1, active: true },
              { name: "Compliance Agent", icon: "🛡️", desc: "Monitor compliance checks and required updates.", tasks: 24, active: false },
              { name: "Marketing Agent", icon: "📡", desc: "Track outreach, campaign and promotion tasks.", tasks: 7, active: true },
            ].map((agent, i) => (
              <div key={i} style={{ padding: "20px 20px 18px", borderRadius: 14, border: `1px solid ${G[200]}`, background: "#fff", boxShadow: "0 1px 4px rgba(0,0,0,0.03)", position: "relative" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 15 }}>{agent.icon}</span>
                    <span style={{ fontSize: 14, fontWeight: 700, color: G[900] }}>{agent.name}</span>
                    <span style={{ fontSize: 10, fontWeight: 700, color: "#fff", background: "linear-gradient(135deg, #14B8A6, #0D9488)", borderRadius: 4, padding: "2px 6px", letterSpacing: "0.02em" }}>AI</span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: "#fff", background: P, borderRadius: 10, padding: "1px 7px", minWidth: 20, textAlign: "center" }}>{agent.tasks}</span>
                  </div>
                  {/* Toggle */}
                  <div style={{ width: 36, height: 20, borderRadius: 10, background: agent.active ? P : G[200], position: "relative", transition: "background 0.2s", flexShrink: 0 }}>
                    <div style={{ width: 16, height: 16, borderRadius: 8, background: "#fff", position: "absolute", top: 2, left: agent.active ? 18 : 2, boxShadow: "0 1px 3px rgba(0,0,0,0.15)", transition: "left 0.2s" }} />
                  </div>
                </div>
                <p style={{ fontSize: 13, color: G[500], margin: "0 0 10px", lineHeight: 1.5 }}>{agent.desc}</p>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div style={{ width: 6, height: 6, borderRadius: 3, background: "#10b981" }} />
                  <span style={{ fontSize: 11, color: G[400] }}>Last scan: 7 mins ago</span>
                </div>
              </div>
            ))}
          </div>

          {/* Add new agent card + skills callout */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
            {/* Create new agent */}
            <div style={{ padding: "32px 28px", borderRadius: 16, border: `2px dashed ${G[200]}`, background: G[25], display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", minHeight: 160 }}>
              <div style={{ width: 44, height: 44, borderRadius: 12, background: `${P}10`, border: `1px solid ${P}20`, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 14 }}>
                <svg width="22" height="22" viewBox="0 0 22 22" fill="none"><path d="M11 5v12M5 11h12" stroke={P} strokeWidth="2" strokeLinecap="round"/></svg>
              </div>
              <span style={{ fontSize: 16, fontWeight: 700, color: G[900], marginBottom: 6 }}>Create Custom Agents</span>
              <p style={{ fontSize: 13, color: G[500], maxWidth: 280, margin: 0, lineHeight: 1.5 }}>Build agents tailored to your workflow. Define what they scan, how they report, and what actions they can take.</p>
            </div>

            {/* Skills */}
            <div style={{ padding: "32px 28px", borderRadius: 16, background: "#fff", border: `1px solid ${G[200]}`, boxShadow: "0 2px 8px rgba(0,0,0,0.03)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: `${P}10`, border: `1px solid ${P}20`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M9 1l2 4.5L16 6l-3.5 3.5L13.5 15 9 12.5 4.5 15l1-5.5L2 6l5-0.5L9 1z" stroke={P} strokeWidth="1.4" strokeLinejoin="round"/></svg>
                </div>
                <span style={{ fontSize: 16, fontWeight: 700, color: G[900] }}>Agent Skills</span>
              </div>
              <p style={{ fontSize: 13, color: G[500], margin: "0 0 16px", lineHeight: 1.5 }}>Each agent can be equipped with skills that define its capabilities. Stack skills to create agents that match exactly how you operate.</p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {[
                  "Overdue Invoice Detection",
                  "Payment Reminders",
                  "Job Completion Alerts",
                  "Schedule Optimization",
                  "Customer Follow-up",
                  "Route Planning",
                  "Technician Matching",
                  "Bank Reconciliation",
                  "Month-End Close",
                  "License Tracking",
                  "Parts Inventory Alerts",
                  "Review Request Campaigns",
                ].map((skill) => (
                  <span key={skill} style={{ fontSize: 12, fontWeight: 500, color: P, background: `${P}08`, border: `1px solid ${P}18`, borderRadius: 8, padding: "5px 12px" }}>{skill}</span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* BUILT-IN SERVICES */}
      <section ref={servicesRef} style={{ padding: "80px 40px", background: G[25], borderTop: `1px solid ${G[100]}`, borderBottom: `1px solid ${G[100]}` }}>
        <div style={{ maxWidth: 1000, margin: "0 auto", ...a(servicesVis) }}>
          <div style={{ textAlign: "center", marginBottom: 48 }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: P, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 12 }}>
              <div style={{ width: 20, height: 1, background: P }} /> Built-in Services <div style={{ width: 20, height: 1, background: P }} /></div>
            <h2 style={{ fontSize: 36, fontWeight: 800, letterSpacing: "-0.035em", color: G[950], marginBottom: 12 }}>Payments and reviews, included</h2>
            <p style={{ fontSize: 17, color: G[500], maxWidth: 520, margin: "0 auto" }}>No third-party accounts to set up. Collect payments and manage your online reputation directly inside Onyx.</p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
            {/* Payment Processing */}
            <div style={{ padding: "32px 28px", borderRadius: 16, background: "#fff", border: `1px solid ${G[200]}`, boxShadow: "0 2px 8px rgba(0,0,0,0.03)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
                <div style={{ width: 48, height: 48, borderRadius: 12, background: `linear-gradient(135deg, ${GREEN}15, ${TEAL}15)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, border: `1px solid ${GREEN}20` }}>💳</div>
                <div>
                  <h3 style={{ fontSize: 18, fontWeight: 700, color: G[900], letterSpacing: "-0.02em" }}>Payment Processing</h3>
                  <p style={{ fontSize: 13, color: G[500] }}>Powered by Stripe</p>
                </div>
              </div>
              <p style={{ fontSize: 14, color: G[600], lineHeight: 1.65, marginBottom: 20 }}>
                Customers pay invoices online with ACH or card. Set up autopay for hands-off collection. Every payment automatically posts to your ledger as a journal entry — no manual bookkeeping.
              </p>
              <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
                {[{ l: "ACH Transfer", v: "0.8%", sub: "capped at $5" }, { l: "Card Payment", v: "2.9% + 30¢", sub: "per transaction" }].map((p, i) => (
                  <div key={i} style={{ flex: 1, padding: "12px 14px", borderRadius: 10, background: G[50], border: `1px solid ${G[100]}` }}>
                    <div style={{ fontSize: 10, color: G[400], marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.04em", fontWeight: 600 }}>{p.l}</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: G[900] }}>{p.v}</div>
                    <div style={{ fontSize: 11, color: G[400] }}>{p.sub}</div>
                  </div>))}
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {["AutoPay", "ACH & Card", "Auto-posts to ledger", "Customer portal"].map((t, i) => (
                  <span key={i} style={{ fontSize: 11, fontWeight: 500, padding: "4px 10px", borderRadius: 6, background: `${GREEN}10`, color: GREEN, border: `1px solid ${GREEN}20` }}>{t}</span>))}
              </div>
            </div>

            {/* Tenant Screening */}
            <div style={{ padding: "32px 28px", borderRadius: 16, background: "#fff", border: `1px solid ${G[200]}`, boxShadow: "0 2px 8px rgba(0,0,0,0.03)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
                <div style={{ width: 48, height: 48, borderRadius: 12, background: `linear-gradient(135deg, ${BLUE}15, ${P}15)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, border: `1px solid ${BLUE}20` }}>🔍</div>
                <div>
                  <h3 style={{ fontSize: 18, fontWeight: 700, color: G[900], letterSpacing: "-0.02em" }}>Tenant Screening</h3>
                  <p style={{ fontSize: 13, color: G[500] }}>Built into the job completion flow</p>
                </div>
              </div>
              <p style={{ fontSize: 14, color: G[600], lineHeight: 1.65, marginBottom: 20 }}>
                Run credit, criminal, and eviction checks without leaving Onyx. Tenants receive a secure consent link, complete the form, and results flow directly into the application — ready for your review.
              </p>
              <div style={{ padding: "16px", borderRadius: 10, background: G[50], border: `1px solid ${G[100]}`, marginBottom: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: G[800] }}>Screening Report</span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: GREEN, background: `${GREEN}12`, padding: "2px 10px", borderRadius: 8 }}>Active</span>
                </div>
                {[{ l: "Average Score", v: "4.8", c: GREEN }, { l: "Reviews This Week", v: "14", c: GREEN }, { l: "Pending Follow-ups", v: "3", c: AMBER }].map((r, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderTop: i > 0 ? `1px solid ${G[100]}` : "none" }}>
                    <span style={{ fontSize: 12, color: G[500] }}>{r.l}</span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: r.c }}>{r.v}</span>
                  </div>))}
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {["Auto request", "Google review", "Yelp review", "Sentiment alerts"].map((t, i) => (
                  <span key={i} style={{ fontSize: 11, fontWeight: 500, padding: "4px 10px", borderRadius: 6, background: `${BLUE}10`, color: BLUE, border: `1px solid ${BLUE}20` }}>{t}</span>))}
              </div>
            </div>
          </div>
        </div>
      </section>
      {/* PRICING */}
      <section id="pricing" ref={priceRef} style={{ padding: "96px 40px" }}>
        <div style={{ maxWidth: 1000, margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: 48, ...a(priceVis) }}>
            <h2 style={{ fontSize: 42, fontWeight: 800, letterSpacing: "-0.04em", color: G[950], marginBottom: 12 }}>Pricing that scales with you</h2>
            <p style={{ fontSize: 17, color: G[500] }}>Start free. Upgrade when you're ready. No per-unit fees.</p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16, ...a(priceVis, 0.1) }}>
            {[
              { name: "Basic", price: "Free", period: "forever", desc: "For getting started", items: ["Up to 5 technicians", "3 staff users", "Unlimited AI tokens", "Payment processing", "Customer reviews"], cta: "Get Started" },
              { name: "Pro", price: "$49", period: "/user/mo", desc: "For growing businesses", items: ["Unlimited technicians", "Unlimited staff users", "500K AI tokens/mo", "Everything in Basic", "Priority support"], cta: "Start Pro Trial", pop: true },
              { name: "Enterprise", price: "$99", period: "/user/mo", desc: "For serious operators", items: ["Everything in Pro", "2M AI tokens/mo", "Full accounting suite", "Bank reconciliation", "Owner statements & reports"], cta: "Start Enterprise Trial" },
            ].map((plan, i) => (
              <div key={i} style={{ padding: "36px 28px", borderRadius: 16, border: plan.pop ? `2px solid ${G[950]}` : `1px solid ${G[200]}`, background: plan.pop ? G[950] : "#fff",
                color: plan.pop ? "#fff" : G[900], position: "relative", boxShadow: plan.pop ? "0 8px 32px rgba(0,0,0,0.12)" : "0 1px 3px rgba(0,0,0,0.04)", transition: "all 0.25s" }}
                onMouseEnter={(e) => { if (!plan.pop) { e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.boxShadow = "0 8px 24px rgba(0,0,0,0.06)"; }}}
                onMouseLeave={(e) => { if (!plan.pop) { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.boxShadow = "0 1px 3px rgba(0,0,0,0.04)"; }}}>
                {plan.pop && <div style={{ position: "absolute", top: -12, left: "50%", transform: "translateX(-50%)", background: P, color: "#fff", fontSize: 11, fontWeight: 700, padding: "4px 16px", borderRadius: 20 }}>Most Popular</div>}
                <div style={{ fontSize: 13, fontWeight: 600, color: plan.pop ? G[400] : G[500], marginBottom: 4 }}>{plan.name}</div>
                <div style={{ fontSize: 12, color: plan.pop ? G[500] : G[400], marginBottom: 16 }}>{plan.desc}</div>
                <div style={{ display: "flex", alignItems: "baseline", gap: 3, marginBottom: 28 }}>
                  <span style={{ fontSize: 48, fontWeight: 800, letterSpacing: "-0.04em" }}>{plan.price}</span>
                  <span style={{ fontSize: 15, color: G[500] }}>{plan.period}</span>
                </div>
                {plan.items.map((item, j) => (
                  <div key={j} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", fontSize: 14, color: plan.pop ? G[300] : G[600] }}>
                    <span style={{ color: plan.pop ? P_L : P, fontSize: 13, fontWeight: 700 }}>✓</span> {item}
                  </div>))}
                <button style={{ width: "100%", marginTop: 28, padding: "12px", borderRadius: 10, border: plan.pop ? "none" : `1px solid ${G[200]}`,
                  background: plan.pop ? "#fff" : "transparent", color: plan.pop ? G[950] : G[700], fontSize: 15, fontWeight: 700, cursor: "pointer", transition: "all 0.2s" }}>{plan.cta}</button>
              </div>))}
          </div>
          <p style={{ textAlign: "center", fontSize: 13, color: G[400], marginTop: 20 }}>"User" counts staff logins only. Technician and customer access is always free.</p>
        </div>
      </section>

      {/* WHY ONYX */}
      <section id="why-onyx" ref={whyRef} style={{ padding: "96px 40px", background: G[25], borderTop: `1px solid ${G[100]}` }}>
        <div style={{ maxWidth: 1000, margin: "0 auto", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 64, alignItems: "center", ...a(whyVis) }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: P, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ width: 20, height: 1, background: P }} /> Why Onyx</div>
            <h2 style={{ fontSize: 38, fontWeight: 800, letterSpacing: "-0.04em", color: G[950], marginBottom: 20, lineHeight: 1.15 }}>Built for how you actually work</h2>
            <p style={{ fontSize: 16, color: G[500], lineHeight: 1.7, marginBottom: 32 }}>
              We built Onyx for service businesses who want one tool that handles everything — without the complexity of enterprise software or the limitations of a spreadsheet.
            </p>
            {[{ t: "AI that handles the busywork", d: "Agents scan your business daily, surface what needs attention, and take action when you approve — from sending invoices to optimizing routes." },
              { t: "Accounting you can trust", d: "Real double-entry books with journal entries, chart of accounts, and bank reconciliation. Your CPA will thank you." },
              { t: "Everything in one place", d: "Scheduling, dispatch, invoicing, payments, and reporting — all integrated so nothing slips through the cracks." },
            ].map((item, i) => (
              <div key={i} style={{ marginBottom: 20 }}>
                <h3 style={{ fontSize: 15, fontWeight: 700, color: G[900], marginBottom: 4 }}>{item.t}</h3>
                <p style={{ fontSize: 14, color: G[500], lineHeight: 1.6 }}>{item.d}</p>
              </div>))}
          </div>
          <div style={{ padding: "28px", borderRadius: 16, background: "#fff", border: `1px solid ${G[200]}`, boxShadow: "0 4px 16px rgba(0,0,0,0.04)" }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: G[700], marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: GREEN }} /> Agent Chat</div>
            {[{ role: "user", msg: "How many jobs are booked this week?" },
              { role: "agent", msg: "Your vacancy rate is 8.3% — 5 of 60 units vacant. Down from 11.7% last month. Three vacants have active applications in screening." },
              { role: "user", msg: "Send invoice to Riverside Dental" },
              { role: "agent", msg: "Drafted an invoice for Riverside Dental � Job #1087 (HVAC Install). Total: $4,200.", action: true },
            ].map((msg, i) => (
              <div key={i} style={{ display: "flex", justifyContent: msg.role === "user" ? "flex-end" : "flex-start", marginBottom: 10 }}>
                <div style={{ maxWidth: "85%", padding: "10px 14px", borderRadius: 12, background: msg.role === "user" ? G[950] : G[50], color: msg.role === "user" ? "#fff" : G[700],
                  fontSize: 13, lineHeight: 1.55, border: msg.role === "agent" ? `1px solid ${G[200]}` : "none" }}>
                  {msg.msg}
                  {msg.action && (<div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                    <span style={{ padding: "5px 14px", borderRadius: 7, background: G[950], color: "#fff", fontSize: 12, fontWeight: 600 }}>Send Now</span>
                    <span style={{ padding: "5px 14px", borderRadius: 7, background: G[100], color: G[600], fontSize: 12 }}>Edit First</span>
                  </div>)}
                </div>
              </div>))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section ref={ctaRef} style={{ padding: "96px 40px", textAlign: "center", position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", top: -60, left: "50%", transform: "translateX(-50%)", width: 600, height: 400, background: `radial-gradient(ellipse at center, ${P}06 0%, transparent 65%)`, pointerEvents: "none" }} />
        <div style={{ position: "relative", maxWidth: 560, margin: "0 auto", ...a(ctaVis) }}>
          <h2 style={{ fontSize: 42, fontWeight: 800, letterSpacing: "-0.04em", color: G[950], marginBottom: 14 }}>Ready to try it?</h2>
          <p style={{ fontSize: 17, color: G[500], marginBottom: 36 }}>Free for up to 10 units. Set up in under 5 minutes.</p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
            <a href="/register" style={{ display: "inline-block", fontSize: 16, color: "#fff", textDecoration: "none", fontWeight: 700, background: G[950], padding: "14px 36px", borderRadius: 10, boxShadow: "0 4px 16px rgba(0,0,0,0.1)", transition: "all 0.2s" }}
              onMouseEnter={(e) => e.target.style.transform = "translateY(-2px)"} onMouseLeave={(e) => e.target.style.transform = "translateY(0)"}>Get Started Free</a>
            <a href="https://demo.onyx-pm.com" target="_blank" rel="noopener noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 16, color: P, textDecoration: "none", fontWeight: 600, padding: "14px 28px", borderRadius: 10, border: `1px solid ${P}30`, background: P_50 }}>
              <span style={{ fontSize: 18 }}>▶</span> Try the demo</a>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer style={{ padding: "56px 40px 36px", borderTop: `1px solid ${G[100]}`, maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 36 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <OnyxGem size={20} color={G[950]} bevelOpacity={0.18} />
              <span style={{ fontWeight: 800, fontSize: 16, color: G[900] }}>onyx <span style={{ fontWeight: 400, color: G[300] }}>|</span> <span style={{ fontWeight: 500, color: G[500] }}>AI</span></span>
            </div>
            <p style={{ fontSize: 14, color: G[500], maxWidth: 260, lineHeight: 1.6 }}>AI-native service business management for modern landlords.</p>
          </div>
          <div style={{ display: "flex", gap: 48 }}>
            {[{ t: "Product", links: [{ label: "Features", href: "#features" }, { label: "Pricing", href: "#pricing" }, { label: "Changelog", href: "#" }, { label: "Roadmap", href: "#" }] },
              { t: "Company", links: [{ label: "About", href: "#" }, { label: "Blog", href: "#" }, { label: "Contact", href: "#" }] },
              { t: "Legal", links: [{ label: "Terms", href: "/terms" }, { label: "Privacy", href: "/privacy" }, { label: "Security", href: "#" }] }].map((col, i) => (
              <div key={i}>
                <div style={{ fontSize: 12, fontWeight: 700, color: G[900], marginBottom: 14, textTransform: "uppercase", letterSpacing: "0.06em" }}>{col.t}</div>
                {col.links.map((link, j) => (
                  <a key={j} href={link.href} style={{ display: "block", fontSize: 14, color: G[500], textDecoration: "none", marginBottom: 10, transition: "color 0.15s" }}
                    onMouseEnter={(e) => e.target.style.color = G[900]} onMouseLeave={(e) => e.target.style.color = G[500]}>{link.label}</a>))}
              </div>))}
          </div>
        </div>
        <div style={{ borderTop: `1px solid ${G[100]}`, paddingTop: 24, display: "flex", justifyContent: "space-between", fontSize: 13, color: G[400] }}>
          <span>© 2026 Onyx Systems LLC</span>
          <span>Built in Knoxville, TN</span>
        </div>
      </footer>
    </div>
  );
}


