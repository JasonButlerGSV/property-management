import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

/* Reveal */
function useReveal(t = 0.12) {
  const ref = useRef(null);
  const [v, setV] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const o = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        setV(true);
        o.disconnect();
      }
    }, { threshold: t });
    o.observe(el);
    return () => o.disconnect();
  }, [t]);
  return [ref, v];
}

const Rv = ({ children, delay = 0, style = {} }) => {
  const [ref, v] = useReveal();
  return (
    <div
      ref={ref}
      style={{
        opacity: v ? 1 : 0,
        transform: v ? "none" : "translateY(20px)",
        transition: `opacity 0.55s ease ${delay}s, transform 0.55s ease ${delay}s`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/* Agent feed data hook */
function useAgentChannel(pool, interval) {
  const [events, setEvents] = useState([]);
  const counter = useRef(0);
  const poolRef = useRef(pool);
  useEffect(() => {
    const add = () => {
      const items = poolRef.current;
      const item = items[counter.current % items.length];
      counter.current++;
      setEvents((prev) => [
        {
          ...item,
          id: `${Date.now()}-${counter.current}`,
          ts: new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }),
        },
        ...prev,
      ].slice(0, 2));
    };
    add();
    setTimeout(add, 500);
    const id = setInterval(add, interval);
    return () => clearInterval(id);
  }, [interval]);
  return events;
}

/* Single feed card */
function FeedCard({ title, color, badge, events, style: posStyle }) {
  return (
    <div
      style={{
        position: "absolute",
        ...posStyle,
        width: 260,
        background: "rgba(12,12,14,0.88)",
        borderRadius: 10,
        border: `1px solid ${color}18`,
        backdropFilter: "blur(8px)",
        overflow: "hidden",
        zIndex: 2,
        boxShadow: `0 0 30px ${color}08, 0 4px 20px rgba(0,0,0,0.35)`,
      }}
    >
      <div
        style={{
          padding: "8px 12px",
          borderBottom: `1px solid ${color}12`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div
            style={{
              width: 5,
              height: 5,
              borderRadius: "50%",
              background: color,
              animation: "pulse 2s infinite",
            }}
          />
          <span
            style={{
              fontFamily: "system-ui",
              fontSize: 9.5,
              fontWeight: 700,
              color: "rgba(255,255,255,0.5)",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
            }}
          >
            {title}
          </span>
        </div>
        <span
          style={{
            fontFamily: "monospace",
            fontSize: 8,
            color: color,
            background: `${color}15`,
            padding: "2px 6px",
            borderRadius: 3,
            fontWeight: 600,
          }}
        >
          {badge}
        </span>
      </div>
      <div>
        {events.map((ev, i) => (
          <div
            key={ev.id}
            style={{
              padding: "7px 12px",
              display: "flex",
              alignItems: "flex-start",
              gap: 7,
              borderBottom: i < events.length - 1 ? "1px solid rgba(255,255,255,0.02)" : "none",
              animation: i === 0 ? "fadeInEvent 0.3s ease" : "none",
              opacity: 1 - i * 0.25,
            }}
          >
            <div
              style={{
                width: 3,
                height: 3,
                borderRadius: 1,
                background: color,
                transform: "rotate(45deg)",
                marginTop: 5,
                flexShrink: 0,
              }}
            />
            <div style={{ minWidth: 0, flex: 1 }}>
              <span
                style={{
                  fontFamily: "system-ui",
                  fontSize: 9.5,
                  fontWeight: 600,
                  color: "rgba(255,255,255,0.55)",
                  display: "block",
                  marginBottom: 1,
                }}
              >
                {ev.agent}
              </span>
              <span
                style={{
                  fontFamily: "system-ui",
                  fontSize: 9,
                  color: "rgba(255,255,255,0.22)",
                  lineHeight: 1.3,
                  display: "block",
                }}
              >
                {ev.action}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* Operations Hub card */
function OpsHubCard({ events, style: posStyle }) {
  const color = "#6366F1";
  return (
    <div
      style={{
        position: "absolute",
        ...posStyle,
        width: 275,
        background: "rgba(12,12,14,0.92)",
        borderRadius: 12,
        border: `1px solid ${color}25`,
        backdropFilter: "blur(8px)",
        overflow: "hidden",
        zIndex: 3,
        boxShadow: `0 0 50px ${color}08, 0 0 100px ${color}03, 0 4px 20px rgba(0,0,0,0.35)`,
      }}
    >
      <div style={{ height: 2, background: `linear-gradient(90deg, transparent, ${color}40, transparent)` }} />
      <div
        style={{
          padding: "10px 14px",
          borderBottom: `1px solid ${color}12`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <div
            style={{
              width: 7,
              height: 7,
              borderRadius: 1.5,
              background: color,
              transform: "rotate(45deg)",
            }}
          />
          <span
            style={{
              fontFamily: "system-ui",
              fontSize: 10.5,
              fontWeight: 700,
              color: "rgba(255,255,255,0.65)",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
            }}
          >
            Operations Hub
          </span>
        </div>
        <span
          style={{
            fontFamily: "monospace",
            fontSize: 8,
            color: color,
            background: `${color}18`,
            padding: "2px 7px",
            borderRadius: 3,
            fontWeight: 700,
          }}
        >
          CORE
        </span>
      </div>
      <div>
        {events.map((ev, i) => (
          <div
            key={ev.id}
            style={{
              padding: "8px 14px",
              display: "flex",
              alignItems: "flex-start",
              gap: 7,
              borderBottom: i < events.length - 1 ? "1px solid rgba(255,255,255,0.02)" : "none",
              animation: i === 0 ? "fadeInEvent 0.3s ease" : "none",
              opacity: 1 - i * 0.25,
            }}
          >
            <div
              style={{
                width: 3,
                height: 3,
                borderRadius: 1,
                background: color,
                transform: "rotate(45deg)",
                marginTop: 5,
                flexShrink: 0,
              }}
            />
            <div style={{ minWidth: 0, flex: 1 }}>
              <span
                style={{
                  fontFamily: "system-ui",
                  fontSize: 9.5,
                  fontWeight: 600,
                  color: "rgba(255,255,255,0.55)",
                  display: "block",
                  marginBottom: 1,
                }}
              >
                {ev.agent}
              </span>
              <span
                style={{
                  fontFamily: "system-ui",
                  fontSize: 9,
                  color: "rgba(255,255,255,0.22)",
                  lineHeight: 1.3,
                  display: "block",
                }}
              >
                {ev.action}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* Wire connections SVG */
function Wires({ connections, tierLabels }) {
  return (
    <svg
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: 1,
      }}
    >
      <defs>
        {connections.map((c, i) => (
          <linearGradient
            key={`g-${i}`}
            id={`wire-${i}`}
            x1={c.fx < c.tx ? "0%" : "100%"}
            y1={c.fy < c.ty ? "0%" : "100%"}
            x2={c.fx < c.tx ? "100%" : "0%"}
            y2={c.fy < c.ty ? "100%" : "0%"}
          >
            <stop offset="0%" stopColor={c.color} stopOpacity="0.45" />
            <stop offset="100%" stopColor={c.color} stopOpacity="0.25" />
          </linearGradient>
        ))}
      </defs>

      {tierLabels.map((t) => (
        <g key={t.label}>
          <line x1={t.x1} y1={t.y} x2={t.x2} y2={t.y} stroke="rgba(255,255,255,0.025)" strokeWidth="1" strokeDasharray="4 4" />
          <text
            x={t.labelX}
            y={t.y + 3}
            style={{
              fontFamily: "system-ui",
              fontSize: 7.5,
              fontWeight: 700,
              fill: "rgba(255,255,255,0.055)",
              letterSpacing: "0.15em",
              textTransform: "uppercase",
            }}
          >
            {t.label}
          </text>
        </g>
      ))}

      {connections.map((c, i) => {
        const midY = c.fy + (c.ty - c.fy) * (c.vertFirst ? 0.7 : 0.3);
        const path = c.straight
          ? `M${c.fx},${c.fy} L${c.tx},${c.ty}`
          : `M${c.fx},${c.fy} L${c.fx},${midY} L${c.tx},${midY} L${c.tx},${c.ty}`;

        return (
          <g key={i}>
            <path d={path} fill="none" stroke={c.color} strokeWidth="5" strokeOpacity="0.025" />
            <path d={path} fill="none" stroke={`url(#wire-${i})`} strokeWidth="1.2" />
            <circle r="2" fill={c.color} opacity="0.45">
              <animateMotion dur={`${2.5 + i * 0.35}s`} repeatCount="indefinite" path={path} />
            </circle>
            <circle r="1" fill={c.color} opacity="0.2">
              <animateMotion dur={`${3.5 + i * 0.25}s`} repeatCount="indefinite" path={path} begin="1s" />
            </circle>
          </g>
        );
      })}
    </svg>
  );
}

/* Pannable agent topology canvas */
function AgentTopology({
  pan = { x: 0, y: 0 },
  dragging = false,
  handleMouseMove = () => {},
  handleMouseUp = () => {},
}) {
  const pm = useAgentChannel([
    { agent: "Leasing Agent", action: "Qualified lead from Zillow #4821" },
    { agent: "Screening Agent", action: "Background check cleared: M. Torres" },
    { agent: "Maintenance Agent", action: "Escalated HVAC ticket #892 - no heat" },
    { agent: "Scheduling Agent", action: "Optimized tomorrow: 6 jobs, 14% less drive" },
    { agent: "Rent Agent", action: "Late fee applied: lease #402, 8 days" },
  ], 3100);
  const sp = useAgentChannel([
    { agent: "Dispatch Agent", action: "Rerouted tech #7 to Zone B emergency" },
    { agent: "Scheduling Agent", action: "Optimized tomorrow: 6 jobs, 14% less drive" },
    { agent: "Estimates Agent", action: "Converted estimate #1204 to invoice - $3,847" },
    { agent: "Reviews Agent", action: "New 5-star Google review from Johnson" },
    { agent: "Reviews Agent", action: "Drafted response to 3-star Yelp review" },
  ], 3400);

  const sales = useAgentChannel([
    { agent: "Lead Agent", action: "New inbound lead scored 87/100 from web form" },
    { agent: "Pipeline Agent", action: "Moved deal #342 to proposal stage" },
    { agent: "Follow-up Agent", action: "3-day follow-up sent to prospect R. Chen" },
    { agent: "Estimates Agent", action: "Converted estimate #1204 to invoice - $3,847" },
    { agent: "Lead Agent", action: "Assigned lead to territory rep: Southeast" },
  ], 3300);
  const operations = useAgentChannel([
    { agent: "Workflow Agent", action: "Auto-assigned ticket #903" },
    { agent: "Compliance Agent", action: "License renewal due in 14 days" },
    { agent: "QA Agent", action: "Job #881 complete, pending inspection" },
    { agent: "SLA Agent", action: "Ticket #899 approaching 24hr limit" },
  ], 3600);
  const marketing = useAgentChannel([
    { agent: "Campaign Agent", action: "Seasonal campaign: 12% open rate, 3 bookings" },
    { agent: "Reviews Agent", action: "New 5-star Google review from Johnson" },
    { agent: "Content Agent", action: "Published 3 new listings to syndication feed" },
    { agent: "Campaign Agent", action: "Re-engagement email to 48 dormant contacts" },
    { agent: "Reviews Agent", action: "Drafted response to 3-star Yelp review" },
  ], 4000);

  const hr = useAgentChannel([
    { agent: "Onboarding Agent", action: "Welcome sequence sent to new hire K. Lee" },
    { agent: "Timesheet Agent", action: "Flagged 3 incomplete timesheets for this week" },
    { agent: "Scheduling Agent", action: "PTO conflict detected: 2 techs out Thursday" },
    { agent: "Compliance Agent", action: "Safety cert expiring for tech #12 in 30 days" },
    { agent: "Onboarding Agent", action: "Equipment checklist completed for new hire" },
  ], 4400);
  const financials = useAgentChannel([
    { agent: "Reconciler", action: "Matched 23 txns against Chase ending 4821" },
    { agent: "Ledger Agent", action: "Posted JE #1847: rent payment $2,400" },
    { agent: "Late Fee Agent", action: "Applied $75 late fee: lease #402, 8 days" },
    { agent: "Tax Agent", action: "Categorized 12 expenses for Schedule E" },
    { agent: "Reconciler", action: "Flagged unmatched deposit: $1,200 on 02/18" },
    { agent: "AP Agent", action: "Vendor invoice #2847 approved, payment queued" },
  ], 3800);
  const itsm = useAgentChannel([
    { agent: "Ticket Agent", action: "New P2 incident: email outage" },
    { agent: "Change Agent", action: "CR #447 approved, deploy scheduled" },
    { agent: "Asset Agent", action: "Laptop #312 assigned to new hire" },
  ], 4100);

  useEffect(() => {
    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("mousemove", handleMouseMove);
    return () => {
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("mousemove", handleMouseMove);
    };
  }, [handleMouseUp, handleMouseMove]);

  const canvasW = 1200;
  const canvasH = 820;
  const cardW = 250;
  const opsW = 275;

  const midY = 340;
  const midGap = 30;
  const midTotalW = cardW + midGap + opsW + midGap + cardW;
  const midStartX = (canvasW - midTotalW) / 2;
  const salesX = midStartX;
  const opsX = salesX + cardW + midGap;
  const marketingX = opsX + opsW + midGap;
  const opsCx = opsX + opsW / 2;
  const opsCy = midY + 45;
  const salesCx = salesX + cardW / 2;
  const marketingCx = marketingX + cardW / 2;

  const topY = 55;
  const pmCx = (salesCx + opsCx) / 2;
  const pmX = pmCx - cardW / 2;
  const spCx = (opsCx + marketingCx) / 2;
  const spX = spCx - cardW / 2;

  const botY = 630;
  const botGap = 30;
  const botTotalW = cardW * 3 + botGap * 2;
  const botStartX = (canvasW - botTotalW) / 2;
  const hrX = botStartX;
  const finX = botStartX + cardW + botGap;
  const itsmX = botStartX + (cardW + botGap) * 2;

  const cc = (x, y, w = cardW) => ({ x: x + w / 2, y: y + 40 });

  const connections = [
    { fx: cc(pmX, topY).x, fy: cc(pmX, topY).y + 18, tx: opsCx, ty: opsCy - 10, color: "#7C5CFC", vertFirst: true },
    { fx: cc(spX, topY).x, fy: cc(spX, topY).y + 18, tx: opsCx, ty: opsCy - 10, color: "#14B8A6", vertFirst: true },
    { fx: salesCx + 65, fy: midY + 45, tx: opsCx - 70, ty: midY + 45, color: "#10B981", straight: true },
    { fx: marketingCx - 65, fy: midY + 45, tx: opsCx + 70, ty: midY + 45, color: "#8B5CF6", straight: true },
    { fx: opsCx, fy: opsCy + 18, tx: cc(hrX, botY).x, ty: cc(hrX, botY).y - 5, color: "#EC4899", vertFirst: false },
    { fx: opsCx, fy: opsCy + 18, tx: cc(finX, botY).x, ty: cc(finX, botY).y - 5, color: "#F59E0B", straight: true },
    { fx: opsCx, fy: opsCy + 18, tx: cc(itsmX, botY).x, ty: cc(itsmX, botY).y - 5, color: "#3B82F6", vertFirst: false },
  ];

  const tierLabels = [
    { label: "Industry Clouds", x1: 80, x2: 1120, y: 40, labelX: 90 },
    { label: "Core Business", x1: 80, x2: 1120, y: midY - 15, labelX: 90 },
    { label: "Back Office", x1: 80, x2: 1120, y: botY - 15, labelX: 90 },
  ];

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        position: "relative",
        cursor: dragging ? "grabbing" : "grab",
        overflow: "hidden",
        userSelect: "none",
        background: "rgba(255,255,255,0.008)",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: -200,
          opacity: 0.06,
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.3) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.3) 1px, transparent 1px)",
          backgroundSize: "60px 60px",
          transform: `translate(${pan.x * 0.3}px, ${pan.y * 0.3}px)`,
          transition: dragging ? "none" : "transform 0.1s ease-out",
        }}
      />

      <div
        style={{
          position: "absolute",
          left: `calc(50% - ${canvasW / 2}px + 120px + ${pan.x}px)`,
          top: `calc(50% - ${canvasH / 2}px + ${pan.y}px)`,
          width: canvasW,
          height: canvasH,
          transition: dragging ? "none" : "left 0.1s ease-out, top 0.1s ease-out",
        }}
      >
        <Wires connections={connections} tierLabels={tierLabels} />
        <FeedCard title="Property Management" color="#7C5CFC" badge="PM" events={pm} style={{ left: pmX, top: topY }} />
        <FeedCard title="Service Professionals" color="#14B8A6" badge="SP" events={sp} style={{ left: spX, top: topY }} />
        <FeedCard title="Sales" color="#10B981" badge="SALES" events={sales} style={{ left: salesX, top: midY }} />
        <OpsHubCard events={operations} style={{ left: opsX, top: midY }} />
        <FeedCard title="Marketing" color="#8B5CF6" badge="MKTG" events={marketing} style={{ left: marketingX, top: midY }} />
        <FeedCard title="HR & People" color="#EC4899" badge="HR" events={hr} style={{ left: hrX, top: botY }} />
        <FeedCard title="Financials" color="#F59E0B" badge="FINANCE" events={financials} style={{ left: finX, top: botY }} />
        <FeedCard title="IT Service Mgmt" color="#3B82F6" badge="ITSM" events={itsm} style={{ left: itsmX, top: botY }} />
      </div>
    </div>
  );
}

function CorporateNavBar() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [openMenu, setOpenMenu] = useState(null);
  const navRef = useRef(null);

  const closeMenus = useCallback(() => setOpenMenu(null), []);
  const toggleMenu = useCallback((name) => {
    setOpenMenu((prev) => (prev === name ? null : name));
  }, []);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 20);
    const onDocMouseDown = (e) => {
      if (!navRef.current) return;
      if (!navRef.current.contains(e.target)) {
        closeMenus();
      }
    };

    onScroll();
    window.addEventListener("scroll", onScroll);
    document.addEventListener("mousedown", onDocMouseDown);
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("mousedown", onDocMouseDown);
    };
  }, [closeMenus]);

  const baseNavLink = {
    textDecoration: "none",
    fontFamily: "system-ui",
    fontSize: 13,
    fontWeight: 500,
    color: "rgba(255,255,255,0.4)",
    transition: "color 0.2s",
    cursor: "pointer",
  };

  const menuButtonStyle = {
    ...baseNavLink,
    background: "transparent",
    border: "none",
    padding: 0,
  };

  const dropdownStyle = {
    position: "absolute",
    top: "calc(100% + 12px)",
    right: 0,
    width: 300,
    background: "rgba(16,16,20,0.97)",
    backdropFilter: "blur(20px)",
    borderRadius: 12,
    border: "1px solid rgba(255,255,255,0.06)",
    boxShadow: "0 20px 60px rgba(0,0,0,0.4)",
    padding: 8,
    zIndex: 10001,
  };

  const entryStyle = {
    borderRadius: 8,
    padding: 12,
    marginBottom: 6,
    background: "rgba(255,255,255,0.025)",
    border: "1px solid rgba(255,255,255,0.05)",
    display: "block",
    textDecoration: "none",
    transition: "border-color 0.2s",
  };

  const entryTitle = {
    fontFamily: "system-ui",
    fontSize: 13,
    fontWeight: 600,
    color: "#fff",
    marginBottom: 2,
  };

  const entryDesc = {
    fontFamily: "system-ui",
    fontSize: 11.5,
    color: "rgba(255,255,255,0.45)",
    lineHeight: 1.4,
  };

  return (
    <nav
      ref={navRef}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 9999,
        height: 68,
        background: isScrolled ? "rgba(8,8,10,0.95)" : "transparent",
        backdropFilter: isScrolled ? "blur(20px)" : "none",
        borderBottom: isScrolled ? "1px solid rgba(255,255,255,0.04)" : "none",
        transition: "all 0.3s",
        display: "flex",
        alignItems: "center",
      }}
    >
      <div
        style={{
          maxWidth: 1400,
          width: "100%",
          margin: "0 auto",
          padding: "0 48px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 24,
        }}
      >
        <Link
          to="/"
          style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 8 }}
        >
          <span
            style={{
              width: 9,
              height: 9,
              background: "#fff",
              borderRadius: 1,
              transform: "rotate(45deg)",
              display: "inline-block",
            }}
          />
          <span
            style={{
              fontFamily: "system-ui",
              fontSize: 16,
              fontWeight: 700,
              color: "#fff",
              letterSpacing: "-0.01em",
            }}
          >
            onyx
          </span>
          <span style={{ fontFamily: "system-ui", fontSize: 13, color: "rgba(255,255,255,0.15)" }}>|</span>
          <span style={{ fontFamily: "system-ui", fontSize: 13, color: "rgba(255,255,255,0.35)" }}>AI</span>
        </Link>

        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          <div style={{ position: "relative" }}>
            <button
              type="button"
              style={{
                ...menuButtonStyle,
                color: openMenu === "products" ? "#fff" : baseNavLink.color,
              }}
              onClick={() => toggleMenu("products")}
              onMouseEnter={(e) => (e.currentTarget.style.color = "#fff")}
              onMouseLeave={(e) => (e.currentTarget.style.color = openMenu === "products" ? "#fff" : baseNavLink.color)}
            >
              Products
            </button>
            {openMenu === "products" && (
              <div style={{ ...dropdownStyle, left: 0 }}>
                <Link
                  to="/features/listings"
                  style={entryStyle}
                  onMouseEnter={(e) => (e.currentTarget.style.borderColor = "rgba(124,92,252,0.35)")}
                  onMouseLeave={(e) => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.05)")}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 1.5,
                        transform: "rotate(45deg)",
                        background: "#7C5CFC",
                        display: "inline-block",
                      }}
                    />
                    <div>
                      <div style={entryTitle}>Onyx PM</div>
                      <div style={entryDesc}>Property management operating system</div>
                    </div>
                  </div>
                </Link>
                <Link
                  to="/register"
                  style={entryStyle}
                  onMouseEnter={(e) => (e.currentTarget.style.borderColor = "rgba(20,184,166,0.35)")}
                  onMouseLeave={(e) => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.05)")}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 1.5,
                        transform: "rotate(45deg)",
                        background: "#14B8A6",
                        display: "inline-block",
                      }}
                    />
                    <div>
                      <div style={entryTitle}>Onyx SP</div>
                      <div style={entryDesc}>Field service operating system</div>
                    </div>
                  </div>
                </Link>
              </div>
            )}
          </div>

          <div style={{ position: "relative" }}>
            <button
              type="button"
              style={{
                ...menuButtonStyle,
                color: openMenu === "services" ? "#fff" : baseNavLink.color,
              }}
              onClick={() => toggleMenu("services")}
              onMouseEnter={(e) => (e.currentTarget.style.color = "#fff")}
              onMouseLeave={(e) => (e.currentTarget.style.color = openMenu === "services" ? "#fff" : baseNavLink.color)}
            >
              Services
            </button>
            {openMenu === "services" && (
              <div style={{ ...dropdownStyle, left: 0 }}>
                {[
                  {
                    title: "Consulting",
                    desc: "End-to-end implementation and onboarding",
                  },
                  {
                    title: "Custom Projects",
                    desc: "Custom integrations, workflows, and agents",
                  },
                  {
                    title: "Managed Services",
                    desc: "Ongoing support and optimization",
                  },
                ].map((s) => (
                  <Link
                    key={s.title}
                    to="/"
                    style={entryStyle}
                    onMouseEnter={(e) => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.15)")}
                    onMouseLeave={(e) => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.05)")}
                  >
                    <div style={entryTitle}>{s.title}</div>
                    <div style={entryDesc}>{s.desc}</div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <Link
            to="/about"
            style={baseNavLink}
            onMouseEnter={(e) => (e.currentTarget.style.color = "#fff")}
            onMouseLeave={(e) => (e.currentTarget.style.color = baseNavLink.color)}
          >
            Company
          </Link>
          <Link
            to="/careers"
            style={baseNavLink}
            onMouseEnter={(e) => (e.currentTarget.style.color = "#fff")}
            onMouseLeave={(e) => (e.currentTarget.style.color = baseNavLink.color)}
          >
            Careers
          </Link>
          <Link
            to="/contact"
            style={{
              textDecoration: "none",
              background: "#fff",
              color: "#050506",
              border: "none",
              borderRadius: 5,
              padding: "7px 18px",
              fontFamily: "system-ui",
              fontSize: 12.5,
              fontWeight: 600,
            }}
          >
            Contact Sales
          </Link>
        </div>
      </div>
    </nav>
  );
}

/* Hero */
function Hero() {
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [watchDemoHovered, setWatchDemoHovered] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, px: 0, py: 0 });

  const handleMouseDown = useCallback((e) => {
    if (e.button !== 0) return;

    const target = e.target;
    if (target instanceof HTMLElement && target.closest("a,button")) return;

    e.preventDefault();
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      px: pan.x,
      py: pan.y,
    };
  }, [pan]);

  const handleMouseMove = useCallback((e) => {
    if (!dragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: dragStartRef.current.px + dx,
      y: dragStartRef.current.py + dy,
    });
  }, [dragging]);

  const handleMouseUp = useCallback(() => {
    setDragging(false);
  }, []);

  return (
    <section
      onMouseDown={handleMouseDown}
      style={{
        minHeight: "100vh",
        background: "#08080a",
        position: "relative",
        overflow: "hidden",
        cursor: dragging ? "grabbing" : "grab",
      }}
    >
      <style>
        {`@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } } @keyframes fadeInEvent { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }`}
      </style>
      <div style={{ position: "absolute", inset: 0, zIndex: 1 }}>
        <AgentTopology pan={pan} dragging={dragging} handleMouseMove={handleMouseMove} handleMouseUp={handleMouseUp} />
      </div>
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "60%",
          height: "100%",
          background:
            "radial-gradient(circle at 0% 0%, rgba(8,8,10,0.85) 0%, rgba(8,8,10,0.55) 38%, transparent 70%)",
          zIndex: 1,
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "relative",
          zIndex: 2,
          maxWidth: 1400,
          margin: "0 auto",
          padding: "160px 48px 80px",
          pointerEvents: "none",
        }}
      >
        <div style={{ maxWidth: 560, marginBottom: 48 }}>
          <Rv>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "5px 14px 5px 8px",
                borderRadius: 100,
                border: "1px solid rgba(255,255,255,0.06)",
                background: "rgba(255,255,255,0.02)",
                marginBottom: 32,
              }}
            >
              <div
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: 4,
                  background: "rgba(52,211,153,0.12)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <div style={{ width: 5, height: 5, borderRadius: "50%", background: "#34d399" }} />
              </div>
              <span style={{ fontFamily: "system-ui", fontSize: 11.5, color: "rgba(255,255,255,0.45)", fontWeight: 500 }}>
                10 agents active across 2 verticals
              </span>
            </div>
          </Rv>
          <Rv delay={0.06}>
            <h1
              style={{
                fontFamily: "system-ui, -apple-system, sans-serif",
                fontSize: 58,
                fontWeight: 800,
                color: "#fff",
                lineHeight: 1.08,
                letterSpacing: "-0.04em",
                margin: "0 0 20px",
              }}
            >
              Are your agents
              <br />
              <span style={{ color: "rgba(255,255,255,0.25)" }}>running?</span>
            </h1>
          </Rv>
          <Rv delay={0.1}>
            <p
              style={{
                fontFamily: "system-ui",
                fontSize: 17,
                color: "rgba(255,255,255,0.38)",
                lineHeight: 1.65,
                margin: "0 0 32px",
              }}
            >
              Onyx deploys purpose-built AI agents across every channel of your operation. They handle the work. You handle the growth.
            </p>
          </Rv>
          <Rv delay={0.14}>
            <div style={{ display: "flex", gap: 12, pointerEvents: "auto" }}>
              <Link
                to="/features/listings"
                style={{
                  fontFamily: "system-ui",
                  background: "#fff",
                  color: "#000",
                  border: "none",
                  borderRadius: 6,
                  padding: "13px 28px",
                  fontSize: 13.5,
                  fontWeight: 600,
                  cursor: "pointer",
                  textDecoration: "none",
                }}
              >
                Explore Products
              </Link>
              <Link
                to="/register"
                style={{
                  fontFamily: "system-ui",
                  background: watchDemoHovered ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.06)",
                  color: watchDemoHovered ? "#fff" : "rgba(255,255,255,0.7)",
                  border: watchDemoHovered ? "1px solid rgba(255,255,255,0.35)" : "1px solid rgba(255,255,255,0.2)",
                  borderRadius: 6,
                  padding: "13px 28px",
                  fontSize: 13.5,
                  fontWeight: 500,
                  cursor: "pointer",
                  textDecoration: "none",
                  transition: "all 0.2s",
                }}
                onMouseEnter={() => setWatchDemoHovered(true)}
                onMouseLeave={() => setWatchDemoHovered(false)}
              >
                Watch Demo
              </Link>
            </div>
          </Rv>
        </div>
      </div>
    </section>
  );
}

/* Transformation */
function Transformation() {
  return (
    <section style={{ background: "#fff", padding: "120px 48px" }}>
      <div style={{ maxWidth: 1400, margin: "0 auto" }}>
        <Rv>
          <div style={{ maxWidth: 560, marginBottom: 64 }}>
            <span
              style={{
                fontFamily: "system-ui",
                fontSize: 11,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.1em",
                color: "#b0b0bc",
                display: "block",
                marginBottom: 16,
              }}
            >
              The Shift
            </span>
            <h2
              style={{
                fontFamily: "system-ui",
                fontSize: 40,
                fontWeight: 800,
                color: "#0a0a0a",
                lineHeight: 1.2,
                letterSpacing: "-0.03em",
                margin: 0,
              }}
            >
              Replace the patchwork.
              <br />
              Deploy the platform.
            </h2>
          </div>
        </Rv>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1fr",
            gap: 1,
            background: "#e4e4e8",
            borderRadius: 14,
            overflow: "hidden",
          }}
        >
          {[
            {
              label: "Before",
              title: "Fragmented",
              color: "#d4d4d8",
              items: [
                "7+ disconnected SaaS tools",
                "Manual re-entry between systems",
                "Dropped leads and missed follow-ups",
                "Month-end close takes weeks",
                "Hiring to handle volume spikes",
              ],
              dim: true,
            },
            {
              label: "Onyx Platform",
              title: "Unified",
              color: "#7C5CFC",
              items: [
                "Single system of record",
                "Data flows automatically between modules",
                "AI agents handle routine decisions",
                "Books reconcile in real time",
                "Agents scale with demand, not headcount",
              ],
              dim: false,
            },
            {
              label: "The Result",
              title: "Multiplied",
              color: "#34d399",
              items: [
                "3x operational throughput",
                "Zero context switching",
                "Every action logged and auditable",
                "Financial clarity from day one",
                "Team focuses on growth, not admin",
              ],
              dim: false,
            },
          ].map((col, i) => (
            <Rv key={col.title} delay={i * 0.08}>
              <div style={{ background: "#fff", padding: "44px 36px", height: "100%" }}>
                <span
                  style={{
                    fontFamily: "system-ui",
                    fontSize: 10,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.1em",
                    color: "#b0b0bc",
                  }}
                >
                  {col.label}
                </span>
                <h3
                  style={{
                    fontFamily: "system-ui",
                    fontSize: 26,
                    fontWeight: 800,
                    color: "#0a0a0a",
                    letterSpacing: "-0.02em",
                    margin: "10px 0 28px",
                  }}
                >
                  {col.title}
                </h3>
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  {col.items.map((item) => (
                    <div key={item} style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                      <div
                        style={{
                          width: 5,
                          height: 5,
                          borderRadius: 1,
                          transform: "rotate(45deg)",
                          background: col.color,
                          marginTop: 7,
                          flexShrink: 0,
                          opacity: col.dim ? 0.4 : 0.7,
                        }}
                      />
                      <span
                        style={{
                          fontFamily: "system-ui",
                          fontSize: 14,
                          color: col.dim ? "#b0b0bc" : "#4b5563",
                          lineHeight: 1.5,
                          fontWeight: col.dim ? 400 : 500,
                          textDecoration: col.dim ? "line-through" : "none",
                          textDecorationColor: "#d4d4d8",
                        }}
                      >
                        {item}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </Rv>
          ))}
        </div>
      </div>
    </section>
  );
}

/* Architecture */
function Architecture() {
  const [hovLayer, setHovLayer] = useState(null);

  return (
    <section style={{ background: "#08080a", padding: "120px 48px" }}>
      <div style={{ maxWidth: 1400, margin: "0 auto" }}>
        <Rv>
          <div style={{ textAlign: "center", marginBottom: 72 }}>
            <span
              style={{
                fontFamily: "system-ui",
                fontSize: 11,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.1em",
                color: "rgba(255,255,255,0.2)",
              }}
            >
              Architecture
            </span>
            <h2
              style={{
                fontFamily: "system-ui",
                fontSize: 40,
                fontWeight: 800,
                color: "#fff",
                letterSpacing: "-0.03em",
                lineHeight: 1.2,
                marginTop: 12,
              }}
            >
              Modern ERP at the core.<br />
              AI agents at the edge.
            </h2>
          </div>
        </Rv>

        <Rv delay={0.1}>
          <div style={{ maxWidth: 880, margin: "0 auto", display: "flex", flexDirection: "column", gap: 6 }}>
            <div
              onMouseEnter={() => setHovLayer("ai")}
              onMouseLeave={() => setHovLayer(null)}
              style={{
                background: hovLayer === "ai" ? "rgba(124,92,252,0.08)" : "rgba(255,255,255,0.02)",
                border: `1px solid ${hovLayer === "ai" ? "rgba(124,92,252,0.25)" : "rgba(255,255,255,0.05)"}`,
                borderRadius: 12,
                padding: "28px 36px",
                transition: "all 0.3s",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                <div>
                  <span
                    style={{
                      fontFamily: "system-ui",
                      fontSize: 10,
                      fontWeight: 700,
                      textTransform: "uppercase",
                      letterSpacing: "0.08em",
                      color: "#7C5CFC",
                    }}
                  >
                    Layer 3: AI Agent Orchestration
                  </span>
                  <h3
                    style={{
                      fontFamily: "system-ui",
                      fontSize: 20,
                      fontWeight: 800,
                      color: "#fff",
                      margin: "4px 0 0",
                    }}
                  >
                    Autonomous agents across every channel
                  </h3>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {["Leasing", "Rent", "Maintenance", "Screening", "Scheduling", "Dispatch", "Estimates", "Reviews", "Bookkeeping", "Marketing"].map((a) => (
                  <span
                    key={a}
                    style={{
                      fontFamily: "system-ui",
                      fontSize: 11,
                      fontWeight: 600,
                      color: "rgba(255,255,255,0.5)",
                      background: "rgba(255,255,255,0.04)",
                      border: "1px solid rgba(255,255,255,0.06)",
                      padding: "4px 10px",
                      borderRadius: 5,
                    }}
                  >
                    {a}
                  </span>
                ))}
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              {[
                {
                  name: "Onyx PM",
                  color: "#7C5CFC",
                  modules: ["Listings", "Leasing", "Screening", "Maintenance", "Rent Collection", "Tenant Portal"],
                },
                {
                  name: "Onyx SP",
                  color: "#14B8A6",
                  modules: ["Scheduling", "Dispatch", "Estimates", "Invoicing", "Customer Mgmt", "Reputation"],
                },
              ].map((v) => (
                <div
                  key={v.name}
                  onMouseEnter={() => setHovLayer("vert")}
                  onMouseLeave={() => setHovLayer(null)}
                  style={{
                    background: hovLayer === "vert" ? `${v.color}08` : "rgba(255,255,255,0.02)",
                    border: `1px solid ${hovLayer === "vert" ? v.color + "25" : "rgba(255,255,255,0.05)"}`,
                    borderRadius: 12,
                    padding: "24px 32px",
                    transition: "all 0.3s",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <span
                      style={{
                        fontFamily: "system-ui",
                        fontSize: 10,
                        fontWeight: 700,
                        textTransform: "uppercase",
                        letterSpacing: "0.08em",
                        color: "rgba(255,255,255,0.2)",
                      }}
                    >
                      Layer 2
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
                    <div
                      style={{
                        width: 7,
                        height: 7,
                        background: v.color,
                        borderRadius: 1,
                        transform: "rotate(45deg)",
                      }}
                    />
                    <span
                      style={{
                        fontFamily: "system-ui",
                        fontSize: 14,
                        fontWeight: 700,
                        color: v.color,
                      }}
                    >
                      {v.name}
                    </span>
                    <span
                      style={{
                        fontFamily: "system-ui",
                        fontSize: 10,
                        color: "rgba(255,255,255,0.2)",
                        marginLeft: "auto",
                        fontWeight: 600,
                      }}
                    >
                      Verticalized Business Logic
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {v.modules.map((m) => (
                      <span
                        key={m}
                        style={{
                          fontFamily: "system-ui",
                          fontSize: 11,
                          color: "rgba(255,255,255,0.4)",
                          background: "rgba(255,255,255,0.03)",
                          padding: "3px 8px",
                          borderRadius: 4,
                        }}
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div
              onMouseEnter={() => setHovLayer("erp")}
              onMouseLeave={() => setHovLayer(null)}
              style={{
                background: hovLayer === "erp" ? "rgba(255,255,255,0.04)" : "rgba(255,255,255,0.02)",
                border: `1px solid ${
                  hovLayer === "erp" ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.05)"
                }`,
                borderRadius: 12,
                padding: "28px 36px",
                transition: "all 0.3s",
              }}
            >
              <div style={{ marginBottom: 16 }}>
                <span
                  style={{
                    fontFamily: "system-ui",
                    fontSize: 10,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    color: "rgba(255,255,255,0.3)",
                  }}
                >
                  Layer 1: Core ERP Engine
                </span>
                <h3
                  style={{
                    fontFamily: "system-ui",
                    fontSize: 20,
                    fontWeight: 800,
                    color: "#fff",
                    margin: "4px 0 0",
                  }}
                >
                  Shared foundation across all verticals
                </h3>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {[
                  "Double-Entry Accounting",
                  "General Ledger",
                  "Chart of Accounts",
                  "Contacts & CRM",
                  "Documents",
                  "Payments & Billing",
                  "Reporting Engine",
                  "Org Management",
                  "Notifications",
                  "Audit Trail",
                ].map((m) => (
                  <span
                    key={m}
                    style={{
                      fontFamily: "system-ui",
                      fontSize: 11,
                      fontWeight: 500,
                      color: "rgba(255,255,255,0.45)",
                      background: "rgba(255,255,255,0.03)",
                      border: "1px solid rgba(255,255,255,0.04)",
                      padding: "4px 10px",
                      borderRadius: 5,
                    }}
                  >
                    {m}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </Rv>
      </div>
    </section>
  );
}

/* Metrics */
function Metrics() {
  return (
    <section
      style={{
        background: "#f5f5f7",
        padding: "72px 48px",
        borderTop: "1px solid #e8e8ec",
        borderBottom: "1px solid #e8e8ec",
      }}
    >
      <div style={{ maxWidth: 1400, margin: "0 auto", display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 40 }}>
        {[{ v: "1", l: "Core ERP" }, { v: "2", l: "Industry Clouds" }, { v: "12", l: "AI Agents" }, { v: "24/7", l: "Availability" }].map(
          (s, i) => (
            <Rv key={s.l} delay={i * 0.06}>
              <div style={{ textAlign: "center" }}>
                <div
                  style={{
                    fontFamily: "system-ui",
                    fontSize: 48,
                    fontWeight: 900,
                    color: "#0a0a0a",
                    letterSpacing: "-0.03em",
                    lineHeight: 1,
                  }}
                >
                  {s.v}
                </div>
                <div
                  style={{
                    fontFamily: "system-ui",
                    fontSize: 11,
                    fontWeight: 600,
                    color: "#9ca3af",
                    marginTop: 8,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                  }}
                >
                  {s.l}
                </div>
              </div>
            </Rv>
          )
        )}
      </div>
    </section>
  );
}

function CorporateFooter() {
  const sectionTitle = {
    fontFamily: "system-ui",
    fontSize: 10,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.08em",
    color: "rgba(255,255,255,0.18)",
    marginBottom: 16,
  };

  const linkStyle = {
    fontFamily: "system-ui",
    fontSize: 13,
    color: "rgba(255,255,255,0.28)",
    textDecoration: "none",
    transition: "color 0.2s",
  };

  const colStyle = { display: "flex", flexDirection: "column", gap: 12 };

  const columns = [
    {
      title: "Products",
      items: [
        { label: "Onyx PM", to: "/features/listings" },
        { label: "Onyx SP", to: "/register" },
      ],
    },
    {
      title: "Services",
      items: [
        { label: "Consulting", to: "/" },
        { label: "Custom Projects", to: "/" },
        { label: "Managed Services", to: "/" },
      ],
    },
    {
      title: "Company",
      items: [
        { label: "About", to: "/about" },
        { label: "Careers", to: "/careers" },
        { label: "News", to: "/" },
        { label: "Contact", to: "/contact" },
        { label: "LinkedIn", to: "/" },
      ],
    },
    {
      title: "Legal",
      items: [
        { label: "Terms", to: "/terms" },
        { label: "Privacy", to: "/privacy" },
      ],
    },
  ];

  return (
    <footer style={{ background: "#050506", borderTop: "1px solid rgba(255,255,255,0.04)", padding: "56px 48px 36px" }}>
      <div style={{ maxWidth: 1400, margin: "0 auto", display: "grid", gridTemplateColumns: "1.5fr 1fr 1fr 1fr 1fr", gap: 32 }}>
        <div>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span
              style={{
                width: 9,
                height: 9,
                background: "#fff",
                borderRadius: 1,
                transform: "rotate(45deg)",
                display: "inline-block",
              }}
            />
            <span
              style={{
                fontFamily: "system-ui",
                fontSize: 16,
                fontWeight: 700,
                color: "#fff",
                letterSpacing: "-0.01em",
              }}
            >
              onyx
            </span>
            <span style={{ fontFamily: "system-ui", fontSize: 12, color: "rgba(255,255,255,0.15)" }}>|</span>
            <span style={{ fontFamily: "system-ui", fontSize: 12, color: "rgba(255,255,255,0.35)" }}>AI</span>
          </div>
          <div
            style={{
              marginTop: 16,
              color: "rgba(255,255,255,0.18)",
              lineHeight: 1.5,
              fontSize: 13,
              maxWidth: 240,
              fontFamily: "system-ui",
            }}
          >
            AI-native operating systems for modern business.
          </div>
          <div
            style={{
              marginTop: 24,
              color: "rgba(255,255,255,0.08)",
              fontFamily: "system-ui",
              fontSize: 12,
            }}
          >
            {"\u00A9 " + new Date().getFullYear() + " onyx AI"}
          </div>
        </div>

        {columns.map((col) => (
          <div key={col.title} style={colStyle}>
            <div style={sectionTitle}>{col.title}</div>
            <div style={colStyle}>
              {col.items.map((item) => (
                <Link
                  key={item.label}
                  to={item.to}
                  style={linkStyle}
                  onMouseEnter={(e) => (e.currentTarget.style.color = "#fff")}
                  onMouseLeave={(e) => (e.currentTarget.style.color = "rgba(255,255,255,0.28)")}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>
    </footer>
  );
}

export default function CorporateHomePage() {
  return (
    <div style={{ margin: 0, fontFamily: "system-ui, -apple-system, sans-serif" }}>
      <CorporateNavBar />
      <Hero />
      <Transformation />
      <Architecture />
      <Metrics />
      <CorporateFooter />
    </div>
  );
}

