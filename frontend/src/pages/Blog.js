import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import RocketLaunchIcon from "@mui/icons-material/RocketLaunch";
import HomeWorkIcon from "@mui/icons-material/HomeWork";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import LightbulbIcon from "@mui/icons-material/Lightbulb";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Typography,
} from "@mui/material";
import { getBlogPosts } from "../services/api";
import { isSPDomain } from "../services/domainContext";

const P = "#7C3AED";
const P_50 = "#F5F3FF";
const G = {
  25: "#FCFCFD",
  100: "#F3F4F6",
  200: "#E5E7EB",
  300: "#D1D5DB",
  400: "#9CA3AF",
  500: "#6B7280",
  900: "#111827",
  950: "#030712",
};

const FOOTER_COLUMNS = [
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

const CATEGORY_TABS = [
  { label: "All", value: "all" },
  { label: "Product Updates", value: "product_updates" },
  { label: "Property Management", value: "property_management" },
  { label: "Accounting", value: "accounting" },
  { label: "AI & Technology", value: "ai_technology" },
  { label: "Tips & Tricks", value: "tips_tricks" },
  { label: "Industry News", value: "industry_news" },
];

const categoryDisplay = {
  product_updates: "Product Updates",
  property_management: "Property Management",
  accounting: "Accounting",
  ai_technology: "AI & Technology",
  tips_tricks: "Tips & Tricks",
  industry_news: "Industry News",
};

const extractPosts = (response) => {
  const payload = response?.data;
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  return [];
};

const formatPostDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const getPostExcerpt = (post) => post.excerpt || post.summary || "";
const getPostCategory = (post) =>
  post?.category || post?.category_slug || post?.categorySlug || "";
const getPostTitle = (post) => post?.title || "Untitled";
const getPostAuthor = (post) =>
  post?.author_name || post?.author?.name || post?.author || "Onyx PM";
const getPostReadTime = (post) => {
  const minutes =
    post?.read_time_minutes ??
    post?.read_time ??
    post?.readTime ??
    post?.estimated_read_time ??
    "5";
  const numericMinutes = Number(minutes);
  if (Number.isFinite(numericMinutes)) {
    return `${Math.round(numericMinutes)} min read`;
  }
  const parsedFromText = Number.parseInt(String(minutes), 10);
  if (Number.isFinite(parsedFromText)) {
    return `${parsedFromText} min read`;
  }
  return `${minutes} min read`;
};

const getPostSlug = (post) => post?.slug || post?.id;
const getCategoryLabel = (category) => categoryDisplay[category] || category || "Blog";

const getCategoryGradient = (category) => {
  const gradients = {
    product_updates: "linear-gradient(135deg, rgba(124,58,237,0.14) 0%, rgba(124,58,237,0.05) 100%)",
    property_management: "linear-gradient(135deg, rgba(16,185,129,0.16) 0%, rgba(16,185,129,0.05) 100%)",
    accounting: "linear-gradient(135deg, rgba(59,130,246,0.16) 0%, rgba(59,130,246,0.05) 100%)",
    ai_technology: "linear-gradient(135deg, rgba(236,72,153,0.16) 0%, rgba(236,72,153,0.05) 100%)",
    tips_tricks: "linear-gradient(135deg, rgba(245,158,11,0.18) 0%, rgba(245,158,11,0.05) 100%)",
    industry_news: "linear-gradient(135deg, rgba(20,184,166,0.18) 0%, rgba(20,184,166,0.05) 100%)",
  };
  return gradients[category] || gradients.product_updates;
};

const getCategoryIcon = (category) => {
  const icons = {
    product_updates: <RocketLaunchIcon sx={{ fontSize: "inherit" }} />,
    property_management: <HomeWorkIcon sx={{ fontSize: "inherit" }} />,
    accounting: <AccountBalanceIcon sx={{ fontSize: "inherit" }} />,
    ai_technology: <AutoAwesomeIcon sx={{ fontSize: "inherit" }} />,
    tips_tricks: <LightbulbIcon sx={{ fontSize: "inherit" }} />,
    industry_news: <TrendingUpIcon sx={{ fontSize: "inherit" }} />,
  };
  return icons[category] || icons.product_updates;
};

function ensureFontLink(id, href) {
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
}

export default function Blog() {
  const navigate = useNavigate();
  const [activeCategory, setActiveCategory] = useState("all");
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const isSP = isSPDomain();

  const fetchPosts = async (category) => {
    setLoading(true);
    setError("");
    try {
      const params = category && category !== "all" ? { category } : {};
      const response = await getBlogPosts(params);
      setPosts(extractPosts(response));
    } catch (_err) {
      setError("Failed to load blog posts. Please try again.");
      setPosts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    window.scrollTo(0, 0);
    ensureFontLink(
      "blog-dm-sans-font",
      "https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700;800&display=swap"
    );
    ensureFontLink(
      "blog-satoshi-font",
      "https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,800,900&display=swap"
    );
    fetchPosts(activeCategory);
  }, [activeCategory]);

  const renderContent = () => {
    if (loading) {
      return (
        <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
          <CircularProgress sx={{ color: P }} />
        </Box>
      );
    }

    if (error) {
      return (
        <Box sx={{ maxWidth: 620, mx: "auto", mt: 2 }}>
          <Alert
            severity="error"
            sx={{
              bgcolor: "#FFFFFF",
              border: `1px solid ${G[200]}`,
              color: G[900],
              borderRadius: 2,
            }}
            action={
              <Button
                onClick={() => fetchPosts(activeCategory)}
                sx={{ color: P, textTransform: "none", fontWeight: 600 }}
              >
                Retry
              </Button>
            }
          >
            <AlertTitle>Unable to load posts</AlertTitle>
            {error}
          </Alert>
        </Box>
      );
    }

    if (!posts.length) {
      return (
        <Typography sx={{ textAlign: "center", color: G[500], pb: 4 }}>
          No posts found
        </Typography>
      );
    }

    return (
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" }, gap: 4 }}>
        {posts.map((post) => {
          const category = getPostCategory(post);
          const date = formatPostDate(
            post?.published_at || post?.publishedAt || post?.created_at || post?.date
          );
          const slug = getPostSlug(post);
          const title = getPostTitle(post);
          const excerpt = getPostExcerpt(post);

          return (
            <Box key={slug} sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
              <Box
                onClick={() => slug && navigate(`/blog/${slug}`)}
                role={slug ? "button" : undefined}
                tabIndex={slug ? 0 : -1}
                sx={{
                  bgcolor: "#FFFFFF",
                  border: `1px solid ${G[200]}`,
                  borderRadius: "16px",
                  overflow: "hidden",
                  cursor: slug ? "pointer" : "default",
                  transition: "all 0.2s",
                  "&:hover": {
                    borderColor: P,
                    transform: "translateY(-2px)",
                    boxShadow: "0 10px 24px rgba(0,0,0,0.06)",
                  },
                  display: "flex",
                  flexDirection: "column",
                  height: "100%",
                }}
                onKeyDown={(event) => {
                  if (!slug) return;
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    navigate(`/blog/${slug}`);
                  }
                }}
              >
                <Box
                  sx={{
                    height: 180,
                    width: "100%",
                    background: getCategoryGradient(category),
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderBottom: `1px solid ${G[200]}`,
                  }}
                >
                  <Box sx={{ fontSize: "2.5rem", color: G[900], opacity: 0.45 }}>
                    {getCategoryIcon(category)}
                  </Box>
                </Box>
                <Box sx={{ p: 3, display: "flex", flexDirection: "column", flex: 1 }}>
                  <Chip
                    label={getCategoryLabel(category)}
                    size="small"
                    sx={{
                      backgroundColor: P_50,
                      color: P,
                      fontSize: "0.65rem",
                      fontWeight: 700,
                      width: "fit-content",
                    }}
                  />
                  <Typography
                    variant="subtitle1"
                    sx={{
                      color: G[900],
                      fontWeight: 700,
                      mt: 1.5,
                      lineHeight: 1.35,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                    }}
                  >
                    {title}
                  </Typography>
                  {excerpt ? (
                    <Typography
                      variant="body2"
                      sx={{
                        mt: 1,
                        color: G[500],
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        display: "-webkit-box",
                        WebkitLineClamp: 3,
                        WebkitBoxOrient: "vertical",
                      }}
                    >
                      {excerpt}
                    </Typography>
                  ) : null}
                  <Typography variant="caption" sx={{ color: G[400], mt: "auto", pt: 2 }}>
                    {getPostAuthor(post)} - {date || "Date unavailable"} - {getPostReadTime(post)}
                  </Typography>
                </Box>
              </Box>
            </Box>
          );
        })}
      </Box>
    );
  };

  return (
    <Box sx={{ bgcolor: "#FFFFFF", color: G[900], minHeight: "100vh", fontFamily: "'Satoshi', 'DM Sans', sans-serif" }}>
      <Box
        component="nav"
        sx={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 100,
          height: 64,
          px: 5,
          bgcolor: "#FFFFFF",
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

        <Box sx={{ display: "flex", alignItems: "center", gap: 4 }}>
          <Link to="/features/listings" style={{ fontSize: 14, color: G[500], textDecoration: "none", fontWeight: 500 }}>Features</Link>
          <Link to="/#pricing" style={{ fontSize: 14, color: G[500], textDecoration: "none", fontWeight: 500 }}>Pricing</Link>
          <Link to="/why-onyx" style={{ fontSize: 14, color: G[500], textDecoration: "none", fontWeight: 500 }}>Why Onyx?</Link>
          <Link to="/login" style={{ fontSize: 14, color: G[900], textDecoration: "none", fontWeight: 600 }}>Log In</Link>
          <Link to="/register" style={{ fontSize: 14, color: "#FFFFFF", textDecoration: "none", fontWeight: 600, background: G[950], padding: "9px 22px", borderRadius: 8 }}>
            Get Started Free
          </Link>
        </Box>
      </Box>

      <Box component="main" sx={{ pt: 14 }}>
        <Container maxWidth="lg" sx={{ px: { xs: 2, md: 3 }, pt: 5, pb: 3, textAlign: "center" }}>
          <Typography variant="h3" sx={{ fontWeight: 800, color: G[900], letterSpacing: "-0.04em" }}>
            Blog
          </Typography>
          <Typography variant="body1" sx={{ mt: 2, color: G[500] }}>
            {isSP
              ? "Product updates, service management tips, and industry insights."
              : "Product updates, property management tips, and industry insights."}
          </Typography>

          <Box
            sx={{
              mt: 4,
              display: "inline-flex",
              alignItems: "center",
              gap: 0.5,
              bgcolor: G[25],
              border: `1px solid ${G[200]}`,
              borderRadius: "50px",
              p: "4px",
              overflowX: "auto",
              maxWidth: "100%",
            }}
          >
            {CATEGORY_TABS.map((tab) => {
              const active = tab.value === activeCategory;
              return (
                <Box
                  key={tab.value}
                  onClick={() => setActiveCategory(tab.value)}
                  sx={{
                    borderRadius: "50px",
                    px: 3,
                    py: 1,
                    fontSize: "0.875rem",
                    fontWeight: active ? 700 : 500,
                    cursor: "pointer",
                    color: active ? "#FFFFFF" : G[500],
                    backgroundColor: active ? P : "transparent",
                    transition: "all 0.2s",
                    "&:hover": {
                      backgroundColor: active ? P : G[100],
                    },
                    whiteSpace: "nowrap",
                  }}
                >
                  {tab.label}
                </Box>
              );
            })}
          </Box>
        </Container>

        <Container maxWidth="lg" sx={{ px: { xs: 2, md: 3 }, py: 6 }}>
          {renderContent()}
        </Container>
      </Box>

      <Box component="footer" sx={{ px: 5, pt: 7, pb: 4, borderTop: `1px solid ${G[200]}`, maxWidth: 1100, mx: "auto" }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", mb: 4.5, gap: 3, flexWrap: "wrap" }}>
          <Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
              <Box sx={{ width: 20, height: 20, bgcolor: P, borderRadius: "4px", transform: "rotate(45deg)" }} />
              <Typography sx={{ fontWeight: 800, fontSize: 16, color: G[900] }}>
                onyx <Box component="span" sx={{ fontWeight: 400, color: G[300] }}>|</Box>{" "}
                <Box component="span" sx={{ fontWeight: 500, color: G[500] }}>AI</Box>
              </Typography>
            </Box>
            <Typography sx={{ fontSize: 14, color: G[500], maxWidth: 260, lineHeight: 1.6 }}>
              AI-native property management for modern landlords.
            </Typography>
          </Box>

          <Box sx={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {FOOTER_COLUMNS.map((column) => (
              <Box key={column.title}>
                <Typography sx={{ fontSize: 12, fontWeight: 700, color: G[900], mb: 1.75, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                  {column.title}
                </Typography>
                {column.links.map((item) => (
                  <Link key={item.label} to={item.to} style={{ display: "block", fontSize: 14, color: G[500], textDecoration: "none", marginBottom: 10 }}>
                    {item.label}
                  </Link>
                ))}
              </Box>
            ))}
          </Box>
        </Box>

        <Box sx={{ borderTop: `1px solid ${G[200]}`, pt: 3, display: "flex", justifyContent: "space-between", fontSize: 13, color: G[400] }}>
          <span>(c) 2026 Onyx Systems LLC</span>
          <span>Built in Knoxville, TN</span>
        </Box>
      </Box>
    </Box>
  );
}
