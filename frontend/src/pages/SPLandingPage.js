import { useState, useEffect, useRef, useCallback } from "react";
import { Link } from "react-router-dom";

const P = "#14B8A6";
const P_D = "#0D9488";
const P_L = "rgba(20,184,166,0.16)";
const P_50 = "rgba(20,184,166,0.08)";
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

// --- Hooks -------------------------------------------------------------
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

function useCounter(end, duration = 1600, isVisible = true) {
  const [val, setVal] = useState(0);
  const started = useRef(false);
  useEffect(() => {
    if (!isVisible || started.current) return;
    started.current = true;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min((now - t0) / duration, 1);
      setVal(Math.round((1 - Math.pow(1 - p, 3)) * end));
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [isVisible, end, duration]);
  return val;
}

// --- GEM ACCORDION ANIMATION -------------------------------------------
function GemAccordion({ size = "hero", autoPlay = true, delay = 0, variant = "purple" }) {
  const [playing, setPlaying] = useState(false);
  const hasPlayed = useRef(false);
  const isHero = size === "hero";
  const gemSize = isHero ? 28 : 18;
  const stageSize = isHero ? 44 : 28;
  const finalColor = variant === "purple" ? P : G[950];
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
          0% { transform: rotate(45deg) scale(1); box-shadow: 0 0 0 0 transparent; }
          50% { transform: rotate(45deg) scale(${isHero ? 1.35 : 1.25}); box-shadow: 0 0 ${isHero ? "32px 10px" : "18px 6px"} ${variant === "purple" ? `${P}40` : "rgba(0,0,0,0.18)"}; }
          100% { transform: rotate(45deg) scale(1); box-shadow: 0 0 ${isHero ? "12px 3px" : "8px 2px"} ${variant === "purple" ? `${P}18` : "rgba(0,0,0,0.08)"}; }
        }
        .${id}-stage .gem-piece {
          position: absolute; border-radius: ${isHero ? 4 : 3}px; opacity: 0;
          left: ${(stageSize - gemSize) / 2}px; top: ${(stageSize - gemSize) / 2}px;
          width: ${gemSize}px; height: ${gemSize}px; transform: rotate(45deg);
        }
        ${gemColors.map((_, i) => `.${id}-playing .gem-piece.g-${i} {
          animation: ${id}-drop 0.35s cubic-bezier(0.34,1.56,0.64,1) ${i * 0.12}s forwards,
                     ${id}-compress 0.28s ease-in ${1.1 - i * 0.05}s forwards;
        }`).join("\n")}
        .${id}-playing .gem-piece.g-final {
          animation: ${id}-drop 0.35s cubic-bezier(0.34,1.56,0.64,1) 0.60s forwards,
                     ${id}-final 0.4s cubic-bezier(0.34,1.56,0.64,1) 1.2s forwards;
        }
      `}</style>
      <div onClick={replay} className={`${id}-stage ${playing ? `${id}-playing` : ""}`}
        style={{ width: stageSize, height: stageSize, position: "relative", cursor: "pointer", flexShrink: 0 }}>
        {gemColors.map((color, i) => (<div key={i} className={`gem-piece g-${i}`} style={{ background: color }} />))}
        <div className="gem-piece g-final" style={{ background: finalColor }} />
      </div>
    </>
  );
}

// --- HERO LOGO ANIMATION -----------------------------------------------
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

// --- SLOT MACHINE TEXT -------------------------------------------------
function SlotText({ isVisible }) {
  const products = ["PM", "HC", "NP", "POS"];
  const [currentIndex, setCurrentIndex] = useState(0);
  const [phase, setPhase] = useState("idle");
  const intervalRef = useRef(null);
  const totalCycles = products.length * 4;

  useEffect(() => {
    if (!isVisible || phase !== "idle") return;
    setPhase("spinning");
    let speed = 60; let tick = 0;
    const spin = () => {
      tick++; setCurrentIndex(tick % products.length);
      if (tick >= totalCycles) { setPhase("landed"); return; }
      if (totalCycles - tick < 8) speed = 60 + (8 - (totalCycles - tick)) * 35;
      intervalRef.current = setTimeout(spin, speed);
    };
    intervalRef.current = setTimeout(spin, 100);
    return () => clearTimeout(intervalRef.current);
  }, [isVisible, phase]);

  const display = phase === "landed" ? "AI" : products[currentIndex] || "PM";

  return (
    <div style={{ width: 56, height: 42, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center",
      opacity: isVisible ? 1 : 0, transform: isVisible ? "translateX(0)" : "translateX(-8px)", transition: "opacity 0.3s, transform 0.3s" }}>
      <span style={{ fontSize: 38, fontWeight: 500, letterSpacing: "0.5px", color: phase === "landed" ? G[500] : G[400],
        transition: phase === "landed" ? "color 0.3s" : "none",
        animation: phase === "landed" ? "slot-land 0.5s cubic-bezier(0.34,1.56,0.64,1)" : "none",
      }}>{display}</span>
    </div>
  );
}

// --- Demo response engine ----------------------------------------------
const DEMO_RESPONSES = {
  "availability": { channel: "Scheduling", color: BLUE, text: "You have **6 technicians available** this afternoon. Two are open now and four open after 2:00 PM.",
    data: [{ label: "Total Technicians", value: "12" }, { label: "On Jobs", value: "6" }, { label: "Available", value: "6" }, { label: "Utilization", value: "50%" }] },
  "overdue": { channel: "Bookkeeping", color: AMBER, text: "Found **3 overdue invoices** across active customers:",
    table: [{ customer: "Harrison Dental", job: "HVAC Service", amount: "$2,100", days: "5 days" }, { customer: "Maple Retail", job: "Panel Upgrade", amount: "$1,850", days: "3 days" }, { customer: "Loft 17", job: "Leak Repair", amount: "$1,400", days: "1 day" }],
    action: { label: "Send reminders to all 3?", buttons: ["Send All", "Review Each"] } },
  "revenue": { channel: "Bookkeeping", color: P, text: "Here's your service revenue summary for this month:",
    data: [{ label: "Total Revenue", value: "$47,250" }, { label: "Total Expenses", value: "$18,430" }, { label: "Net Income", value: "$28,820" }, { label: "vs Last Month", value: "+12.4%" }] },
  "jobs": { channel: "Dispatch", color: GREEN, text: "Current open jobs overview:",
    data: [{ label: "Open Jobs", value: "8" }, { label: "Dispatched", value: "4" }, { label: "Completed (MTD)", value: "23" }, { label: "Avg Resolution", value: "2.4 days" }],
    action: { label: "1 urgent job needs assignment. Dispatch now?", buttons: ["Assign", "View Details"] } },
  "send_estimate": { channel: "Estimates", color: AMBER, text: "I've drafted an estimate for **Harrison Dental**. Scope: rooftop unit service and filter replacement. Total: **$2,100**.",
    action: { label: "Ready to send?", buttons: ["Send Now", "Edit Draft", "Skip"] } },
  "follow_up": { channel: "Marketing", color: BLUE, text: "Found **4 customers due for follow-up reminders** this week:",
    table: [{ customer: "Rachel Green", service: "Seasonal HVAC Check", amount: "$190", days: "30 days" }, { customer: "Noah Lee", service: "Drain Cleaning", amount: "$165", days: "38 days" }, { customer: "Emily Park", service: "Water Heater Flush", amount: "$145", days: "45 days" }, { customer: "Tom Hardy", service: "Annual Electrical Inspection", amount: "$320", days: "58 days" }],
    action: { label: "Send reminders to all 4?", buttons: ["Send Offers", "Review Each"] } },
  "default": { channel: "Onyx SP", color: P, text: "I can help with that. Try asking about technician availability, overdue invoices, revenue summary, open jobs, sending estimates, or follow-up reminders." },
};

function matchCommand(input) {
  const lower = input.toLowerCase();
  if (lower.includes("availability") || lower.includes("available") || lower.includes("tech") || lower.includes("vacanc")) return DEMO_RESPONSES.availability;
  if (lower.includes("overdue") || lower.includes("invoice") || lower.includes("late")) return DEMO_RESPONSES.overdue;
  if (lower.includes("revenue") || lower.includes("income") || lower.includes("money") || lower.includes("summary")) return DEMO_RESPONSES.revenue;
  if (lower.includes("open job") || lower.includes("dispatch") || lower.includes("work order") || lower.includes("maintenance")) return DEMO_RESPONSES.jobs;
  if (lower.includes("estimate") || lower.includes("quote") || lower.includes("send") || lower.includes("notice")) return DEMO_RESPONSES.send_estimate;
  if (lower.includes("follow-up") || lower.includes("remind") || lower.includes("renewal")) return DEMO_RESPONSES.follow_up;
  return DEMO_RESPONSES.default;
}

// --- Sidebar -----------------------------------------------------------
function Sidebar() {
  const items = [
    { icon: "?", label: "Dashboard", active: true },
    { icon: "?", label: "Scheduling", sub: 1 },
    { icon: "??", label: "Dispatch", sub: 1 },
    { icon: "??", label: "Customers", sub: 1 },
    { icon: "??", label: "Finance", sub: 1 },
  ];
  return (
    <div style={{ width: 190, background: "#fff", borderRight: `1px solid ${G[200]}`, display: "flex", flexDirection: "column", padding: "16px 12px", flexShrink: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 22, paddingLeft: 4 }}>
        <div style={{ width: 18, height: 18, background: P, borderRadius: 4, transform: "rotate(45deg)", flexShrink: 0 }} />
        <span style={{ fontWeight: 700, fontSize: 14, color: G[900], letterSpacing: "-0.02em" }}>onyx <span style={{ fontWeight: 400, color: G[400] }}>|</span> <span style={{ fontWeight: 400, color: G[500], fontSize: 13 }}>SP</span></span>
      </div>
      {items.map((item, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 12px", borderRadius: 7, marginBottom: 1,
          background: item.active ? P_L : "transparent", color: item.active ? P : G[600], fontSize: 13, fontWeight: item.active ? 600 : 400 }}>
          <span style={{ fontSize: 13, opacity: 0.8 }}>{item.icon}</span><span>{item.label}</span>
          {item.sub && <span style={{ marginLeft: "auto", fontSize: 10, color: G[400] }}>›</span>}
        </div>
      ))}
      <div style={{ marginTop: "auto", padding: "10px", borderTop: `1px solid ${G[100]}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 26, height: 26, borderRadius: "50%", background: P_L, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700, color: P }}>D</div>
          <div><div style={{ fontWeight: 600, color: G[800], fontSize: 11 }}>Demo Services</div><div style={{ color: G[400], fontSize: 9 }}>Admin</div></div>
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

// --- INTERACTIVE COMMAND CENTER ----------------------------------------
function InteractiveCommandCenter({ isVisible }) {
  const [messages, setMessages] = useState([]);
  const [inputVal, setInputVal] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [autoPhase, setAutoPhase] = useState(0);
  const feedRef = useRef(null);
  const inputRef = useRef(null);

  const initialFeed = [
    { time: "2:14 PM", ch: "Bookkeeping", color: AMBER, msg: "Harrison Dental is 5 days overdue — send invoice reminder?", badge: "Urgent", bc: RED },
    { time: "1:48 PM", ch: "Scheduling", color: BLUE, msg: "Emergency call logged — assign first available technician?", badge: "Input Needed", bc: AMBER },
    { time: "12:30 PM", ch: "Dispatch", color: GREEN, msg: "Job #1042 completed — approve and invoice now?", badge: "Input Needed", bc: AMBER },
    { time: "11:15 AM", ch: "Reviews", color: P, msg: "3 new reviews detected — draft responses?", badge: "Review", bc: BLUE },
    { time: "10:00 AM", ch: "Marketing", color: TEAL, msg: "4 customers due for seasonal follow-up this week", badge: "Upcoming", bc: G[500] },
  ];
  const suggestions = ["Technician availability?", "Show overdue invoices", "Revenue summary", "Show open jobs", "Send estimate"];

  useEffect(() => { if (!isVisible || hasInteracted) return; const t = setTimeout(() => { if (!hasInteracted) setAutoPhase(1); }, 3500); return () => clearTimeout(t); }, [isVisible, hasInteracted]);
  useEffect(() => {
    if (autoPhase === 1 && !hasInteracted) {
      const cmd = "Technician availability?"; let i = 0;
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
      const r = { "Send All": { channel: "Bookkeeping", color: AMBER, text: "Done! Sent payment reminders to all 3 overdue invoices. I'll notify you when payments post." },
        "Send Offers": { channel: "Marketing", color: BLUE, text: "Follow-up reminders sent to all 4 customers. I'll track opens and booking conversions." },
        "Send Now": { channel: "Estimates", color: AMBER, text: "Estimate sent to Harrison Dental. Email delivered successfully and awaiting customer approval." },
        "Assign": { channel: "Dispatch", color: GREEN, text: "Assigned the urgent AC repair to Tech 04. Dispatch notified and ETA is 42 minutes." } };
      setMessages((prev) => [...prev, { type: "agent", response: r[action] || { channel: "Onyx SP", color: P, text: `Got it — "${action}" confirmed. Action completed.` } }]);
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
            {["All", "Active", "Scheduling", "Dispatch", "Estimates", "Bookkeeping"].map((tab, i) => (
              <div key={tab} style={{ padding: "5px 13px 9px", fontSize: 12, fontWeight: i === 0 ? 600 : 400, color: i === 0 ? P : G[500], borderBottom: i === 0 ? `2px solid ${P}` : "2px solid transparent" }}>{tab}</div>))}
          </div>
        </div>
        <div ref={feedRef} style={{ flex: 1, overflow: "auto", scrollBehavior: "smooth" }}>
          <div style={{ padding: "8px 22px", fontSize: 11, color: G[400] }}>? System connected. Command center is ready for input.</div>
          {initialFeed.map((t, i) => (
            <div key={`init-${i}`} style={{ display: "flex", alignItems: "center", padding: "9px 22px", gap: 12, borderBottom: `1px solid ${G[50]}`, background: i === 0 ? P_50 : "transparent",
              opacity: isVisible ? 1 : 0, transform: isVisible ? "translateX(0)" : "translateX(12px)", transition: `all 0.5s cubic-bezier(0.16,1,0.3,1) ${0.3 + i * 0.08}s` }}>
              <span style={{ fontSize: 10, color: G[400], width: 50, flexShrink: 0, fontFamily: "monospace" }}>{t.time}</span>
              <div style={{ width: 6, height: 6, borderRadius: "50%", background: t.color, flexShrink: 0 }} />
              <span style={{ fontSize: 11, fontWeight: 600, color: G[700], width: 85, flexShrink: 0 }}>{t.ch}</span>
              <span style={{ fontSize: 11, color: G[700], flex: 1 }}>{t.msg}</span>
              <span style={{ fontSize: 9, fontWeight: 600, padding: "2px 9px", borderRadius: 20, color: "#fff", background: t.bc, flexShrink: 0 }}>{t.badge}</span>
            </div>))}
          {messages.length > 0 && (<div style={{ borderTop: `1px solid ${G[200]}`, marginTop: 4 }}><div style={{ padding: "8px 22px", fontSize: 10, color: P, fontWeight: 600, letterSpacing: "0.04em", textTransform: "uppercase" }}>? Live Demo</div></div>)}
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
            <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", fontSize: 13, color: G[400], pointerEvents: "none" }}>⌘</span>
            <input ref={inputRef} type="text" value={inputVal} onChange={(e) => { setInputVal(e.target.value); setHasInteracted(true); }} onKeyDown={handleKeyDown}
              placeholder="Ask Onyx anything or give a command..." style={{ width: "100%", padding: "9px 14px 9px 30px", borderRadius: 8, border: `1px solid ${G[200]}`, fontSize: 13, color: G[800], background: G[50], outline: "none", fontFamily: "'Satoshi','DM Sans',sans-serif", transition: "border-color 0.15s" }}
              onFocus={(e) => e.target.style.borderColor = P} onBlur={(e) => e.target.style.borderColor = G[200]} />
          </div>
          <button onClick={() => handleSendCommand()} style={{ padding: "8px 20px", borderRadius: 8, background: P, color: "#fff", fontSize: 13, fontWeight: 600, border: "none", cursor: "pointer", transition: "all 0.15s", opacity: inputVal.trim() ? 1 : 0.6 }}
            onMouseEnter={(e) => e.target.style.background = P_D} onMouseLeave={(e) => e.target.style.background = P}>Send</button>
        </div>
        <div style={{ padding: "10px 22px", borderTop: `1px solid ${G[100]}`, display: "flex", gap: 10 }}>
          {[{ name: "Scheduling", count: 5, color: AMBER }, { name: "Dispatch", count: 8, color: BLUE }, { name: "Estimates", count: 4, color: GREEN }, { name: "Reviews", count: 3, color: P }, { name: "Bookkeeping", count: 6, color: TEAL }, { name: "Marketing", count: 2, color: G[500] }].map((ch, i) => (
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

// --- UNIQUE FEATURE MOCKUPS --------------------------------------------
function FeatureMini({ type }) {
  const box = { fontFamily: "'Satoshi','DM Sans',sans-serif", fontSize: 12, background: "#fff", borderRadius: 10, border: `1px solid ${G[200]}`, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" };

  if (type === "command-center") return (
    <div style={box}>
      <div style={{ padding: "8px 12px", borderBottom: `1px solid ${G[100]}`, fontWeight: 600, fontSize: 12, color: G[900], display: "flex", alignItems: "center", gap: 6 }}>
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: GREEN }} />Command Center</div>
      <div style={{ padding: "10px 12px" }}>
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 6 }}>
          <div style={{ padding: "6px 10px", borderRadius: 8, background: G[950], color: "#fff", fontSize: 11, maxWidth: "75%" }}>Show overdue invoices</div>
        </div>
        <div style={{ padding: "8px 10px", borderRadius: 8, background: G[50], border: `1px solid ${G[100]}`, fontSize: 11, color: G[700], lineHeight: 1.5 }}>
          Found <strong style={{ color: G[900] }}>3 overdue</strong> invoices. Harrison Dental owes $2,100 (5 days)...
          <div style={{ display: "flex", gap: 4, marginTop: 6 }}>
            <span style={{ padding: "3px 10px", borderRadius: 5, background: G[950], color: "#fff", fontSize: 10, fontWeight: 600 }}>Send Reminders</span>
            <span style={{ padding: "3px 10px", borderRadius: 5, background: G[100], color: G[600], fontSize: 10 }}>Review</span>
          </div>
        </div>
      </div>
    </div>);

  if (type === "scheduling") return (
    <div style={box}>
      <div style={{ padding: "8px 12px", borderBottom: `1px solid ${G[100]}`, fontWeight: 600, fontSize: 12, color: G[900] }}>Scheduling Board</div>
      <div style={{ padding: "10px 12px" }}>
        {[{ unit: "Tech 01 • HVAC PM", rent: "8:00 AM", status: "Assigned", sc: GREEN },
          { unit: "Tech 04 • Leak Repair", rent: "9:30 AM", status: "En Route", sc: BLUE },
          { unit: "Tech 02 • Electrical Check", rent: "1:00 PM", status: "Open", sc: AMBER }].map((l, i) => (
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

  if (type === "dispatch") return (
    <div style={box}>
      <div style={{ padding: "8px 12px", borderBottom: `1px solid ${G[100]}`, fontWeight: 600, fontSize: 12, color: G[900] }}>Dispatch Board</div>
      <div style={{ display: "flex", gap: 8, padding: "10px 12px" }}>
        {[{ l: "Tech 01", c: "2.4mi", color: BLUE }, { l: "Tech 02", c: "On Site", color: P }, { l: "Tech 03", c: "Idle", color: AMBER }, { l: "Tech 04", c: "1.1mi", color: GREEN }].map((s, i) => (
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

  if (type === "estimates") return (
    <div style={box}>
      <div style={{ padding: "8px 12px", borderBottom: `1px solid ${G[100]}`, fontWeight: 600, fontSize: 12, color: G[900] }}>Estimate Pipeline</div>
      {[{ id: "#2042", t: "Draft → Sent", s: "In Review", sc: BLUE },
        { id: "#2041", t: "Sent → Approved", s: "Approved", sc: P },
        { id: "#2040", t: "Approved → Converted", s: "Converted", sc: GREEN }].map((r, i) => (
        <div key={i} style={{ padding: "6px 12px", borderBottom: `1px solid ${G[50]}`, display: "flex", alignItems: "center", gap: 8, fontSize: 11 }}>
          <span style={{ color: G[400], fontFamily: "monospace", fontSize: 10 }}>{r.id}</span>
          <span style={{ color: G[700], flex: 1, fontWeight: 500 }}>{r.t}</span>
          <span style={{ fontSize: 9, fontWeight: 600, padding: "1px 7px", borderRadius: 10, color: r.sc, background: `${r.sc}12`, border: `1px solid ${r.sc}25` }}>{r.s}</span>
        </div>))}
    </div>);

  if (type === "customers") return (
    <div style={box}>
      <div style={{ padding: "8px 12px", borderBottom: `1px solid ${G[100]}`, fontWeight: 600, fontSize: 12, color: G[900] }}>Customer Management</div>
      <div style={{ padding: "10px 12px" }}>
        {[{ l: "Harrison Dental", v: "12 jobs", c: GREEN }, { l: "Maple Retail", v: "8 jobs", c: BLUE }, { l: "  Last service", v: "14 days ago", c: G[500], indent: true }, { l: "  Avg ticket", v: "$410", c: G[500], indent: true }].map((r, i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderBottom: i < 2 ? `1px solid ${G[100]}` : "none" }}>
            <span style={{ fontSize: 11, color: r.indent ? G[400] : G[700], fontWeight: r.indent ? 400 : 500 }}>{r.l}</span>
            <span style={{ fontSize: 11, fontWeight: 600, color: r.c }}>{r.v}</span>
          </div>))}
        <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0 0", borderTop: `1px solid ${G[200]}`, marginTop: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: G[900] }}>Customer Satisfaction</span>
          <span style={{ fontSize: 12, fontWeight: 700, color: P }}>4.8/5</span>
        </div>
      </div>
    </div>);

  if (type === "reports") return (
    <div style={box}>
      <div style={{ padding: "8px 12px", borderBottom: `1px solid ${G[100]}`, fontWeight: 600, fontSize: 12, color: G[900] }}>KPI Reports</div>
      <div style={{ padding: "10px 12px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 8 }}>
          {[{ l: "Jobs Done", v: "82", c: BLUE }, { l: "Avg Ticket", v: "$390", c: P }, { l: "Revenue", v: "$47.2K", c: AMBER }, { l: "CSAT", v: "4.8", c: GREEN }].map((d, i) => (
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

// --- NAV LOGO ----------------------------------------------------------
function NavLogo() {
  const [playCount, setPlayCount] = useState(0);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }} onMouseEnter={() => setPlayCount(c => c + 1)}>
      <GemAccordion key={playCount} size="nav" autoPlay={true} delay={0} variant="purple" />
      <span style={{ fontWeight: 800, fontSize: 18, color: G[900], letterSpacing: "-0.04em" }}>onyx <span style={{ fontWeight: 400, color: G[300] }}>|</span> <span style={{ fontWeight: 500, color: G[500], fontSize: 16 }}>SP</span></span>
    </div>
  );
}

// --- MAIN PAGE ---------------------------------------------------------
export default function SPLandingPage() {
  const [scrollY, setScrollY] = useState(0);
  const [heroRef, heroVis] = useInView(0.05);
  const [statsRef, statsVis] = useInView(0.3);
  const [featRef, featVis] = useInView(0.08);
  const [servicesRef, servicesVis] = useInView(0.15);
  const [priceRef, priceVis] = useInView(0.1);
  const [whyRef, whyVis] = useInView(0.1);
  const [ctaRef, ctaVis] = useInView(0.1);

  useEffect(() => { const h = () => setScrollY(window.scrollY); window.addEventListener("scroll", h, { passive: true }); return () => window.removeEventListener("scroll", h); }, []);

  const s1 = useCounter(10000, 1800, statsVis);
  const s2 = useCounter(997, 1600, statsVis);
  const s3 = useCounter(24, 1200, statsVis);

  const a = (vis, d = 0) => ({ opacity: vis ? 1 : 0, transform: vis ? "translateY(0)" : "translateY(28px)", transition: `all 0.7s cubic-bezier(0.16,1,0.3,1) ${d}s` });

  const features = [
    { icon: "AI", title: "AI Command Center", desc: "Talk to your business in plain English. Onyx surfaces what needs attention and takes action when you approve — reminders, estimates, invoicing, and reports.", mockup: "command-center" },
    { icon: "SC", title: "Scheduling", desc: "Drag-and-drop calendar with technician assignments, availability windows, and route-aware planning from one board.", mockup: "scheduling" },
    { icon: "DP", title: "Dispatch", desc: "Live dispatch board with technician GPS status, ETA tracking, and real-time job updates to keep crews moving.", mockup: "dispatch" },
    { icon: "EI", title: "Estimates & Invoicing", desc: "Move work from draft estimate to approved invoice in one guided pipeline, with no duplicate entry.", mockup: "estimates" },
    { icon: "CM", title: "Customer Management", desc: "Track every customer interaction, service history, notes, and lifecycle follow-ups in one place.", mockup: "customers" },
    { icon: "RP", title: "Reports", desc: "Monitor KPIs like completed jobs, average ticket, revenue, and customer satisfaction in real time.", mockup: "reports" },
  ];

  return (
    <div style={{ fontFamily: "'Satoshi','DM Sans',sans-serif", color: G[900], background: "#fff", backgroundImage: "url('/onyx-cascade-bg.svg')", backgroundSize: "cover", backgroundPosition: "center top", backgroundRepeat: "no-repeat", backgroundAttachment: "fixed", minHeight: "100vh", overflowX: "hidden" }}>
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
      <link href="https://api.fontshare.com/v2/css?f[]=satoshi@400,500,600,700,800,900&display=swap" rel="stylesheet" />
      <style>{`
        @keyframes blink{0%,100%{opacity:1}50%{opacity:0}}
        @keyframes ticker{0%{transform:translateX(0)}100%{transform:translateX(-50%)}}
        @keyframes typing-dot{0%,60%,100%{opacity:.3;transform:translateY(0)}30%{opacity:1;transform:translateY(-3px)}}
        @keyframes message-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        @keyframes slot-land{0%{transform:scale(1)}50%{transform:scale(1.2)}100%{transform:scale(1)}}
        *{margin:0;padding:0;box-sizing:border-box}html{scroll-behavior:smooth}
        input::placeholder{color:${G[400]};font-family:'Satoshi','DM Sans',sans-serif}
      `}</style>

      {/* NAV */}
      <nav style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 100, padding: "0 40px", height: 64, display: "flex", alignItems: "center", justifyContent: "space-between",
        background: scrollY > 20 ? "rgba(255,255,255,0.92)" : "transparent", backdropFilter: scrollY > 20 ? "blur(16px) saturate(180%)" : "none",
        borderBottom: scrollY > 20 ? `1px solid ${G[100]}` : "1px solid transparent", transition: "all 0.35s cubic-bezier(0.16,1,0.3,1)" }}>
        <NavLogo />
        <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
          <Link to="/features/listings" style={{ fontSize: 14, color: G[600], textDecoration: "none", fontWeight: 500, transition: "color 0.15s" }}
            onMouseEnter={(e) => e.target.style.color = G[900]} onMouseLeave={(e) => e.target.style.color = G[600]}>Features</Link>
          <a href="#pricing" style={{ fontSize: 14, color: G[600], textDecoration: "none", fontWeight: 500, transition: "color 0.15s" }}
            onMouseEnter={(e) => e.target.style.color = G[900]} onMouseLeave={(e) => e.target.style.color = G[600]}>Pricing</a>
          <Link to="/why-onyx" style={{ fontSize: 14, color: G[600], textDecoration: "none", fontWeight: 500, transition: "color 0.15s" }}
            onMouseEnter={(e) => e.target.style.color = G[900]} onMouseLeave={(e) => e.target.style.color = G[600]}>Why Onyx?</Link>
           <Link to="/login?vertical=sp" style={{ fontSize: 14, color: G[700], textDecoration: "none", fontWeight: 600 }}>Log In</Link>
          <Link to="/register?vertical=sp" style={{ fontSize: 14, color: "#fff", textDecoration: "none", fontWeight: 600, background: G[950], padding: "9px 22px", borderRadius: 8, boxShadow: "0 1px 3px rgba(0,0,0,0.12)", transition: "all 0.2s" }}
            onMouseEnter={(e) => { e.target.style.transform = "translateY(-1px)"; e.target.style.boxShadow = "0 4px 12px rgba(0,0,0,0.15)"; }}
            onMouseLeave={(e) => { e.target.style.transform = "translateY(0)"; e.target.style.boxShadow = "0 1px 3px rgba(0,0,0,0.12)"; }}>Get Started Free</Link>
        </div>
      </nav>

      {/* HERO */}
      <section ref={heroRef} style={{ paddingTop: 140, position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", top: -120, right: -100, width: 600, height: 600, background: `radial-gradient(ellipse at 70% 30%, ${P}06 0%, transparent 60%)`, pointerEvents: "none" }} />
        <div style={{ position: "absolute", inset: 0, opacity: 0.018, backgroundImage: `linear-gradient(${G[400]} 1px, transparent 1px), linear-gradient(90deg, ${G[400]} 1px, transparent 1px)`, backgroundSize: "64px 64px", pointerEvents: "none" }} />
        <div style={{ position: "relative", maxWidth: 720, margin: "0 auto", textAlign: "center", padding: "0 24px" }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 16px 6px 10px", borderRadius: 24, border: `1px solid ${G[200]}`, background: "#fff", fontSize: 13, color: G[600], marginBottom: 28, boxShadow: "0 1px 3px rgba(0,0,0,0.04)", ...a(heroVis, 0) }}>
            <span style={{ background: P, color: "#fff", fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 12 }}>NEW</span>
            AI-native service operations
          </div>
          <div style={{ ...a(heroVis, 0.06) }}><HeroLogoAnimation isVisible={heroVis} /></div>
          <h1 style={{ fontSize: 48, fontWeight: 800, lineHeight: 1.15, color: G[950], letterSpacing: "-0.04em", marginTop: -8, ...a(heroVis, 0.08) }}>
            The AI Command Center for<br /><span style={{ background: `linear-gradient(135deg, ${P} 0%, ${P_D} 100%)`, WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>service professionals</span>
          </h1>
          <p style={{ fontSize: 18, color: G[500], lineHeight: 1.65, maxWidth: 560, margin: "20px auto 36px", ...a(heroVis, 0.16) }}>
            Scheduling, Dispatch, Estimates, Invoicing, and Accounting from a single pane of glass.
          </p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", ...a(heroVis, 0.24) }}>
            <Link to="/register?vertical=sp" style={{ fontSize: 16, color: "#fff", textDecoration: "none", fontWeight: 700, background: G[950], padding: "14px 32px", borderRadius: 10, boxShadow: "0 4px 16px rgba(0,0,0,0.08)", transition: "all 0.2s" }}
              onMouseEnter={(e) => { e.target.style.transform = "translateY(-2px)"; e.target.style.boxShadow = "0 4px 20px rgba(0,0,0,0.15)"; }}
              onMouseLeave={(e) => { e.target.style.transform = "translateY(0)"; e.target.style.boxShadow = "0 4px 16px rgba(0,0,0,0.08)"; }}>Get Started — It's Free</Link>
            <a href="https://demo.onyx-pm.com" target="_blank" rel="noopener noreferrer" style={{ fontSize: 16, color: P, textDecoration: "none", fontWeight: 600, padding: "14px 28px", borderRadius: 10, border: `1px solid ${P}30`, background: P_50, transition: "all 0.15s", display: "flex", alignItems: "center", gap: 8 }}
              onMouseEnter={(e) => { e.currentTarget.style.background = P_L; e.currentTarget.style.borderColor = `${P}50`; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = P_50; e.currentTarget.style.borderColor = `${P}30`; }}>
              <span style={{ fontSize: 18 }}>▶</span> Try the demo</a>
          </div>
          <p style={{ fontSize: 13, color: G[400], marginTop: 14, ...a(heroVis, 0.3) }}>Free up to 10 technicians · No credit card required</p>
        </div>
        {/* Interactive demo */}
        <div style={{ maxWidth: 1060, margin: "48px auto 0", padding: "0 40px", ...a(heroVis, 0.32) }}>
          <div style={{ textAlign: "center", marginBottom: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
            <div style={{ width: 20, height: 1, background: G[300] }} />
            <span style={{ fontSize: 12, fontWeight: 600, color: G[500], letterSpacing: "0.04em", textTransform: "uppercase" }}>? Interactive demo — try typing a command below</span>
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

      {/* STATS */}
      <section ref={statsRef} style={{ padding: "56px 40px", borderTop: `1px solid ${G[100]}`, borderBottom: `1px solid ${G[100]}`, marginTop: 64 }}>
        <div style={{ maxWidth: 900, margin: "0 auto", display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 32, textAlign: "center", ...a(statsVis) }}>
          {[{ v: s1.toLocaleString() + "+", l: "Jobs completed" }, { v: (s2 / 10).toFixed(1) + "%", l: "Uptime SLA" }, { v: (s3 / 10).toFixed(1) + "s", l: "Avg dispatch response" }, { v: "$0", l: "To get started" }].map((s, i) => (
            <div key={i}><div style={{ fontSize: 36, fontWeight: 800, color: G[950], letterSpacing: "-0.04em", marginBottom: 4 }}>{s.v}</div><div style={{ fontSize: 13, color: G[500] }}>{s.l}</div></div>))}
        </div>
      </section>

      {/* FEATURES */}
      <section ref={featRef} style={{ padding: "96px 40px", maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: 60, ...a(featVis) }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: P, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 12 }}>
            <div style={{ width: 20, height: 1, background: P }} /> Platform <div style={{ width: 20, height: 1, background: P }} /></div>
          <h2 style={{ fontSize: 42, fontWeight: 800, letterSpacing: "-0.04em", marginBottom: 14, color: G[950] }}>One platform, every workflow</h2>
          <p style={{ fontSize: 17, color: G[500], maxWidth: 520, margin: "0 auto" }}>Scheduling, dispatch, estimates, invoicing, customer management, and reporting — integrated and designed to work together.</p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16, ...a(featVis, 0.12) }}>
          {features.map((f, i) => (
            <div key={i} style={{ padding: "28px 24px", borderRadius: 14, border: `1px solid ${G[200]}`, background: "#fff", transition: "all 0.25s cubic-bezier(0.16,1,0.3,1)", cursor: "default" }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = P + "30"; e.currentTarget.style.boxShadow = `0 8px 24px ${P}06`; e.currentTarget.style.transform = "translateY(-2px)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = G[200]; e.currentTarget.style.boxShadow = "none"; e.currentTarget.style.transform = "translateY(0)"; }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: P_50, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, marginBottom: 16, border: `1px solid ${P}15` }}>{f.icon}</div>
              <h3 style={{ fontSize: 17, fontWeight: 700, color: G[900], marginBottom: 8, letterSpacing: "-0.02em" }}>{f.title}</h3>
              <p style={{ fontSize: 14, color: G[500], lineHeight: 1.65, marginBottom: 16 }}>{f.desc}</p>
              <FeatureMini type={f.mockup} />
            </div>))}
        </div>
      </section>

      {/* BUILT-IN SERVICES */}
      <section ref={servicesRef} style={{ padding: "80px 40px", background: G[25], borderTop: `1px solid ${G[100]}`, borderBottom: `1px solid ${G[100]}` }}>
        <div style={{ maxWidth: 1000, margin: "0 auto", ...a(servicesVis) }}>
          <div style={{ textAlign: "center", marginBottom: 48 }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: P, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 12 }}>
              <div style={{ width: 20, height: 1, background: P }} /> Built-in Services <div style={{ width: 20, height: 1, background: P }} /></div>
            <h2 style={{ fontSize: 36, fontWeight: 800, letterSpacing: "-0.035em", color: G[950], marginBottom: 12 }}>Payments and reviews, included</h2>
            <p style={{ fontSize: 17, color: G[500], maxWidth: 520, margin: "0 auto" }}>No third-party tools to stitch together. Collect service invoices and manage reviews directly inside Onyx.</p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
            {/* Payment Processing */}
            <div style={{ padding: "32px 28px", borderRadius: 16, background: "#fff", border: `1px solid ${G[200]}`, boxShadow: "0 2px 8px rgba(0,0,0,0.03)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
                <div style={{ width: 48, height: 48, borderRadius: 12, background: `linear-gradient(135deg, ${GREEN}15, ${TEAL}15)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, border: `1px solid ${GREEN}20` }}>??</div>
                <div>
                  <h3 style={{ fontSize: 18, fontWeight: 700, color: G[900], letterSpacing: "-0.02em" }}>Payment Processing</h3>
                  <p style={{ fontSize: 13, color: G[500] }}>Powered by Stripe</p>
                </div>
              </div>
              <p style={{ fontSize: 14, color: G[600], lineHeight: 1.65, marginBottom: 20 }}>
                Customers pay service invoices online with ACH or card. Set up autopay for recurring contracts. Every payment automatically posts to your ledger as a journal entry — no manual bookkeeping.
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

            {/* Review Management */}
            <div style={{ padding: "32px 28px", borderRadius: 16, background: "#fff", border: `1px solid ${G[200]}`, boxShadow: "0 2px 8px rgba(0,0,0,0.03)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
                <div style={{ width: 48, height: 48, borderRadius: 12, background: `linear-gradient(135deg, ${BLUE}15, ${P}15)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, border: `1px solid ${BLUE}20` }}>??</div>
                <div>
                  <h3 style={{ fontSize: 18, fontWeight: 700, color: G[900], letterSpacing: "-0.02em" }}>Review Management</h3>
                  <p style={{ fontSize: 13, color: G[500] }}>Google and Yelp monitoring built in</p>
                </div>
              </div>
              <p style={{ fontSize: 14, color: G[600], lineHeight: 1.65, marginBottom: 20 }}>
                Monitor Google and Yelp reviews in one feed. Onyx auto-drafts response suggestions, flags low ratings for escalation, and tracks rating trends across locations.
              </p>
              <div style={{ padding: "16px", borderRadius: 10, background: G[50], border: `1px solid ${G[100]}`, marginBottom: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: G[800] }}>Latest Review</span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: AMBER, background: `${AMBER}12`, padding: "2px 10px", borderRadius: 8 }}>Needs Reply</span>
                </div>
                {[{ l: "Source", v: "Google Review", c: BLUE }, { l: "Rating", v: "★★★☆☆", c: AMBER }, { l: "Suggested Reply", v: "Ready", c: GREEN }].map((r, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderTop: i > 0 ? `1px solid ${G[100]}` : "none" }}>
                    <span style={{ fontSize: 12, color: G[500] }}>{r.l}</span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: r.c }}>{r.v}</span>
                  </div>))}
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {["Google + Yelp sync", "AI response drafts", "Rating trend tracking", "Escalation alerts"].map((t, i) => (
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
            <p style={{ fontSize: 17, color: G[500] }}>Start free. Upgrade when you're ready. No per-job fees.</p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16, ...a(priceVis, 0.1) }}>
            {[
              { name: "Basic", price: "Free", period: "forever", desc: "For getting started", items: ["Up to 10 technicians", "Smart scheduling", "Dispatch board", "Basic invoicing"], cta: "Get Started" },
              { name: "Pro", price: "$49", period: "/user/mo", desc: "For growing service teams", items: ["Unlimited technicians", "Estimates & pricebook", "Review management", "500K AI tokens/mo"], cta: "Start Pro Trial", pop: true },
              { name: "Enterprise", price: "$99", period: "/user/mo", desc: "For serious operators", items: ["Everything in Pro", "Full accounting suite", "Marketing campaigns", "2M AI tokens/mo"], cta: "Start Enterprise Trial" },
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
          <p style={{ textAlign: "center", fontSize: 13, color: G[400], marginTop: 20 }}>"User" counts staff logins only. Customer and subcontractor access is always free.</p>
        </div>
      </section>

      {/* WHY ONYX */}
      <section ref={whyRef} style={{ padding: "96px 40px", background: G[25], borderTop: `1px solid ${G[100]}` }}>
        <div style={{ maxWidth: 1000, margin: "0 auto", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 64, alignItems: "center", ...a(whyVis) }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: P, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ width: 20, height: 1, background: P }} /> Why Onyx</div>
            <h2 style={{ fontSize: 38, fontWeight: 800, letterSpacing: "-0.04em", color: G[950], marginBottom: 20, lineHeight: 1.15 }}>Built for how you actually work</h2>
            <p style={{ fontSize: 16, color: G[500], lineHeight: 1.7, marginBottom: 32 }}>
              We built Onyx for service businesses that want one tool to run scheduling, dispatch, customer communication, and accounting without juggling disconnected apps.
            </p>
            {[{ t: "AI that handles the busywork", d: "Agents scan your operation daily, surface what needs attention, and take action when you approve — from sending estimates to following up unpaid invoices." },
              { t: "Accounting you can trust", d: "Real double-entry books with journal entries, chart of accounts, and bank reconciliation. Your CPA will thank you." },
              { t: "Everything in one place", d: "Scheduling, dispatch, estimates, reviews, payments, and reporting — fully integrated so nothing slips through the cracks." },
            ].map((item, i) => (
              <div key={i} style={{ marginBottom: 20 }}>
                <h3 style={{ fontSize: 15, fontWeight: 700, color: G[900], marginBottom: 4 }}>{item.t}</h3>
                <p style={{ fontSize: 14, color: G[500], lineHeight: 1.6 }}>{item.d}</p>
              </div>))}
          </div>
          <div style={{ padding: "28px", borderRadius: 16, background: "#fff", border: `1px solid ${G[200]}`, boxShadow: "0 4px 16px rgba(0,0,0,0.04)" }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: G[700], marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: GREEN }} /> Agent Chat</div>
            {[{ role: "user", msg: "What's technician availability this afternoon?" },
              { role: "agent", msg: "You have 6 technicians available this afternoon. Two are open now and four become available after 2:00 PM." },
              { role: "user", msg: "Send an estimate to Harrison Dental" },
              { role: "agent", msg: "Drafted and queued an estimate for Harrison Dental. Total: $2,100.", action: true },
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
          <p style={{ fontSize: 17, color: G[500], marginBottom: 36 }}>Free for up to 10 technicians. Set up in under 5 minutes.</p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
            <Link to="/register?vertical=sp" style={{ display: "inline-block", fontSize: 16, color: "#fff", textDecoration: "none", fontWeight: 700, background: G[950], padding: "14px 36px", borderRadius: 10, boxShadow: "0 4px 16px rgba(0,0,0,0.1)", transition: "all 0.2s" }}
              onMouseEnter={(e) => e.target.style.transform = "translateY(-2px)"} onMouseLeave={(e) => e.target.style.transform = "translateY(0)"}>Get Started Free</Link>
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
              <div style={{ width: 20, height: 20, background: P, borderRadius: 4, transform: "rotate(45deg)" }} />
              <span style={{ fontWeight: 800, fontSize: 16, color: G[900] }}>onyx <span style={{ fontWeight: 400, color: G[300] }}>|</span> <span style={{ fontWeight: 500, color: G[500] }}>SP</span></span>
            </div>
            <p style={{ fontSize: 14, color: G[500], maxWidth: 260, lineHeight: 1.6 }}>AI-native software for modern service businesses.</p>
          </div>
          <div style={{ display: "flex", gap: 48 }}>
            {[{
              t: "Product", links: [
                { label: "Features", to: "/features/listings" },
                { label: "Pricing", to: "/#pricing" },
                { label: "Changelog", to: "/blog" },
                { label: "Roadmap", to: "/about" },
              ],
            }, {
              t: "Company", links: [
                { label: "About", to: "/about" },
                { label: "Blog", to: "/blog" },
                { label: "Contact", to: "/about" },
              ],
            }, {
              t: "Legal", links: [
                { label: "Terms", to: "/terms" },
                { label: "Privacy", to: "/privacy" },
                { label: "Security", to: "/privacy" },
              ],
            }].map((col, i) => (
              <div key={i}>
                <div style={{ fontSize: 12, fontWeight: 700, color: G[900], marginBottom: 14, textTransform: "uppercase", letterSpacing: "0.06em" }}>{col.t}</div>
                {col.links.map((link, j) => (
                  <Link key={j} to={link.to} style={{ display: "block", fontSize: 14, color: G[500], textDecoration: "none", marginBottom: 10, transition: "color 0.15s" }}
                    onMouseEnter={(e) => e.target.style.color = G[900]} onMouseLeave={(e) => e.target.style.color = G[500]}>{link.label}</Link>))}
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


