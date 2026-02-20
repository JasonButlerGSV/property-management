import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import CloseIcon from "@mui/icons-material/Close";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import MenuIcon from "@mui/icons-material/Menu";
import {
  Box,
  Button,
  Collapse,
  Container,
  Divider,
  Drawer,
  Fade,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Paper,
  Stack,
  Typography,
  useMediaQuery,
  Link as MuiLink,
} from "@mui/material";
import { useTheme as useMuiTheme } from "@mui/material/styles";
import featureMenuConfig from "../pages/features/featureMenuConfig";
import { isSPDomain } from "../services/domainContext";
import OnyxLogo from "./OnyxLogo";

export default function PublicNavBar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileFeaturesOpen, setMobileFeaturesOpen] = useState(false);
  const [featuresMenuOpen, setFeaturesMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const isSP = isSPDomain();
  const ctaColor = isSP ? "#14B8A6" : "#6347f5";
  const ctaHoverColor = isSP ? "#0D9488" : "#5539d9";
  const featureDropdownIconColor = isSP ? ctaColor : "#7c5cfc";
  const featureDropdownGlow = isSP ? `0 0 12px ${ctaColor}cc` : "0 0 12px rgba(124, 92, 252, 0.8)";
  const featureDropdownShadow = isSP ? `0 0 0 1px rgba(20, 184, 166, 0.15)` : "0 0 0 1px rgba(124, 92, 252, 0.15)";
  const ctaText = isSP ? "Register" : "Get Started Free";
  const logoVariant = isSP ? "sp" : "ai";
  const brandText = isSP ? "Onyx SP" : "Onyx AI";
  const theme = useMuiTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const isDarkMode = theme.palette.mode === "dark";
  const logoTextColor = isDarkMode ? "#e8e8ec" : "#0a0a0f";
  const logoStoneColor = isSP ? "#14B8A6" : isDarkMode ? "#7c3aed" : "#000000";
  const logoBadgeColor = isSP ? "#14B8A6" : "#9CA3AF";
  const logoSeparatorColor = isSP ? "#14B8A6" : "#9CA3AF";
  const navbarBg = isScrolled ? (isDarkMode ? "rgba(10, 10, 15, 0.96)" : "#ffffff") : "transparent";
  const navbarBorder = isScrolled ? (isDarkMode ? "1px solid rgba(255,255,255,0.08)" : "1px solid #e5e7eb") : "none";
  const navbarShadow = isScrolled ? (isDarkMode ? "0 12px 24px rgba(0,0,0,0.35)" : "0 12px 24px rgba(15, 23, 42, 0.08)") : "none";
  const navbarBackdrop = isScrolled ? "blur(20px)" : "none";
  const navTextColor = theme.palette.text.secondary;
  const navTextHoverColor = theme.palette.text.primary;
  const iconColor = theme.palette.text.primary;
  const featureDropdownBg = isDarkMode ? "rgba(10, 10, 15, 0.95)" : "rgba(255, 255, 255, 0.98)";
  const featureDropdownBorder = isDarkMode ? "1px solid rgba(255, 255, 255, 0.06)" : `1px solid ${theme.palette.divider}`;
  const featureDropdownTextColor = isDarkMode ? "#fff" : theme.palette.text.primary;
  const featureDropdownTextSecondary = theme.palette.text.secondary;
  const featureDropdownShadowColor = isDarkMode ? "rgba(255,255,255,0.2)" : "rgba(15,23,42,0.2)";
  const drawerPaperBg = isDarkMode ? "rgb(10, 10, 10)" : "#ffffff";
  const drawerTextColor = theme.palette.text.primary;
  const drawerHoverTextColor = isDarkMode ? "#fff" : theme.palette.text.primary;
  const drawerHoverBg = isDarkMode ? "rgba(255,255,255,0.04)" : "rgba(15,23,42,0.06)";
  const drawerSecondaryTextColor = isDarkMode ? "#cfd3dc" : theme.palette.text.secondary;
  const drawerMetaTextColor = isDarkMode ? "rgba(255,255,255,0.7)" : "rgba(15,23,42,0.7)";
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setMobileMenuOpen(false);
    setMobileFeaturesOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const updateNavState = () => setIsScrolled(typeof window !== "undefined" && window.scrollY > 20);
    updateNavState();
    window.addEventListener("scroll", updateNavState);
    return () => window.removeEventListener("scroll", updateNavState);
  }, []);

  const navLinks = [
    { label: "Why Onyx?", href: "#features" },
    { label: "Pricing", href: "#pricing" },
    { label: "FAQ", href: "#faq" },
  ].filter((link) => !(isSP && link.label === "Browse Listings"));

  const handleFeaturesClick = () => {
    if (location.pathname === "/") {
      document.getElementById("features")?.scrollIntoView({ behavior: "smooth" });
    } else {
      navigate("/#features");
    }
  };

  const handlePricingClick = () => {
    if (location.pathname === "/") {
      document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth" });
    } else {
      navigate("/#pricing");
    }
  };

  const handleFaqClick = () => {
    if (location.pathname === "/") {
      document.getElementById("faq")?.scrollIntoView({ behavior: "smooth" });
    } else {
      navigate("/#faq");
    }
  };

  const handleNavClick = (path, event) => {
    if (event?.preventDefault) event.preventDefault();

    if (location.pathname === path) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      navigate(path);
    }
  };

  return (
    <>
      <Box
        sx={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 1100,
          backgroundColor: navbarBg,
          backdropFilter: navbarBackdrop,
          WebkitBackdropFilter: navbarBackdrop,
          borderBottom: navbarBorder,
          boxShadow: navbarShadow,
          transition: "background-color 220ms ease, border-color 220ms ease, box-shadow 220ms ease, backdrop-filter 220ms ease",
          height: "64px",
          display: "flex",
          alignItems: "center",
          px: { xs: 1.5, md: 4 },
        }}
      >
        <Container maxWidth="lg" sx={{ px: { xs: 2, md: 3 }, maxWidth: "1200px !important", width: "100%" }}>
          <Box sx={{ minHeight: 64, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1.5 }}>
            <MuiLink
              component="button"
              onClick={(event) => handleNavClick("/", event)}
              sx={{ textDecoration: "none", display: "flex", alignItems: "center", cursor: "pointer", color: "inherit" }}
            >
              <OnyxLogo
                variant={logoVariant}
                size={isMobile ? "small" : "default"}
                showLabel
                title={brandText}
                textColor={logoTextColor}
                stoneColor={logoStoneColor}
              labelColor={logoBadgeColor}
              separatorColor={logoSeparatorColor}
              />
            </MuiLink>
            {isMobile ? (
              <IconButton onClick={() => setMobileMenuOpen(true)} sx={{ color: iconColor }} aria-label="Open menu">
                <MenuIcon />
              </IconButton>
            ) : (
              <Stack direction="row" spacing={1.6} alignItems="center">
                <Box
                  onMouseEnter={() => setFeaturesMenuOpen(true)}
                  onMouseLeave={() => setFeaturesMenuOpen(false)}
                  onFocus={() => setFeaturesMenuOpen(true)}
                  onBlur={() => setFeaturesMenuOpen(false)}
                  sx={{ position: "relative", display: "inline-flex", alignItems: "center" }}
                >
                  <Button
                    size="small"
                    onClick={() => setFeaturesMenuOpen((open) => !open)}
                    sx={{
                      color: navTextColor,
                      minWidth: "auto",
                      textTransform: "none",
                      fontSize: 13,
                      "&:hover": { color: navTextHoverColor },
                    }}
                  >
                    Features
                  </Button>
                  <Fade in={featuresMenuOpen} timeout={150} unmountOnExit>
                    <Paper
                      elevation={0}
                      sx={{
                        position: "fixed",
                        top: "64px",
                        left: "50%",
                        transform: "translateX(-50%)",
                        width: "880px",
                        backgroundColor: featureDropdownBg,
                        backdropFilter: "blur(20px)",
                        WebkitBackdropFilter: "blur(20px)",
                        borderTop: "none",
                        border: featureDropdownBorder,
                        borderTopColor: "transparent",
                        borderRadius: "0 0 12px 12px",
                          boxShadow: isDarkMode
                            ? "0 12px 32px rgba(0, 0, 0, 0.5)"
                            : `0 12px 32px ${featureDropdownShadowColor}`,
                        p: "20px",
                        display: "grid",
                        gridTemplateColumns: "repeat(2, 1fr)",
                        gap: "4px",
                        zIndex: 1100,
                      }}
                    >
                      {featureMenuConfig.map((item) => {
                        const Icon = item.icon;
                        return (
                          <Box
                            key={item.title}
                            onClick={(event) => {
                              setFeaturesMenuOpen(false);
                              handleNavClick(item.route, event);
                            }}
                            sx={{
                               textDecoration: "none",
                               color: featureDropdownTextColor,
                              borderRadius: "8px",
                              p: "14px 16px",
                              display: "flex",
                              alignItems: "flex-start",
                              gap: "14px",
                              cursor: "pointer",
                              transition: "background 0.15s",
                              "&:hover": {
                                backgroundColor: isSP ? "rgba(20, 184, 166, 0.08)" : "rgba(124, 92, 252, 0.08)",
                                boxShadow: featureDropdownShadow,
                              },
                              "&:hover .feature-dropdown-icon": {
                                filter: `drop-shadow(${featureDropdownGlow}) drop-shadow(${featureDropdownGlow})`,
                              },
                            }}
                          >
                            <Icon
                              className="feature-dropdown-icon"
                                sx={{
                                  color: featureDropdownIconColor,
                                  fontSize: 36,
                                mt: "2px",
                                flexShrink: 0,
                                filter: `drop-shadow(0 0 8px rgba(${isSP ? "20, 184, 166" : "124, 92, 252"}, 0.6))`,
                              }}
                            />
                            <Box sx={{ minWidth: 0 }}>
                              <Typography
                                variant="body1"
                                sx={{ fontWeight: 600, color: featureDropdownTextColor, lineHeight: 1.3 }}
                              >
                                {item.title}
                              </Typography>
                              <Typography
                                variant="body2"
                                 sx={{
                                   mt: "2px",
                                   color: featureDropdownTextSecondary,
                                   lineHeight: 1.4,
                                 }}
                                >
                                {item.description}
                              </Typography>
                            </Box>
                          </Box>
                        );
                      })}
                    </Paper>
                  </Fade>
                </Box>
                {navLinks.map((link) => {
                  const isPricing = link.label === "Pricing";
                  const isFaq = link.label === "FAQ";
                  const isFeatures = link.label === "Why Onyx?";
                  const linkPath = link.href;

                  return (
                    <MuiLink
                      key={link.label}
                      href={isPricing ? "#pricing" : isFaq ? "#faq" : undefined}
                      component={isPricing || isFaq ? "button" : "button"}
                      onClick={
                    isPricing
                      ? handlePricingClick
                      : isFaq
                      ? handleFaqClick
                      : isFeatures
                      ? handleFeaturesClick
                      : (event) => handleNavClick(linkPath, event)
                    }
                    underline="none"
                    sx={{ fontSize: 13, color: navTextColor, "&:hover": { color: navTextHoverColor } }}
                    >
                    {link.label}
                    </MuiLink>
                  );
                })}
                <Button
                  component={Link}
                  to="/login"
                  size="small"
                  sx={{
                    color: isSP ? ctaColor : navTextColor,
                    borderColor: isSP ? `${ctaColor}66` : theme.palette.text.secondary,
                    fontWeight: 500,
                    "&:hover": {
                      color: isSP ? ctaHoverColor : navTextHoverColor,
                      borderColor: isSP ? ctaHoverColor : navTextHoverColor,
                    },
                  }}
                >
                  Login
                </Button>
                <Button
                  component={Link}
                  to="/register"
                  size="small"
                  variant="contained"
                  sx={{
                    px: 1.8,
                    backgroundColor: "#111",
                    color: "#fff",
                    border: "none",
                    "&:hover": { backgroundColor: "#333" },
                  }}
                >
                  {ctaText}
                </Button>
              </Stack>
            )}
          </Box>
        </Container>
      </Box>

      <Drawer
        anchor="right"
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        PaperProps={{
          sx: {
            width: { xs: "85vw", sm: 250 },
            maxWidth: 300,
            background: drawerPaperBg,
            p: 1.2,
            color: drawerTextColor,
            borderLeft: isDarkMode ? "1px solid rgba(255,255,255,0.08)" : `1px solid ${theme.palette.divider}`,
          },
        }}
      >
        <Box sx={{ display: "flex", justifyContent: "flex-end", px: 0.6, mb: 1 }}>
          <IconButton onClick={() => setMobileMenuOpen(false)} sx={{ color: drawerTextColor }}>
            <CloseIcon />
          </IconButton>
        </Box>
        <List>
          <ListItemButton
            onClick={() => setMobileFeaturesOpen((open) => !open)}
            sx={{
              borderRadius: 1,
              color: drawerTextColor,
              "&:hover": { color: drawerHoverTextColor, backgroundColor: drawerHoverBg },
            }}
          >
            <ListItemText primary="Features" primaryTypographyProps={{ fontSize: 14, color: drawerTextColor }} />
            <ExpandMoreIcon
              sx={{
                color: navTextColor,
                transition: "transform 0.2s ease",
                transform: mobileFeaturesOpen ? "rotate(180deg)" : "rotate(0deg)",
              }}
            />
          </ListItemButton>
          <Collapse in={mobileFeaturesOpen} timeout="auto" unmountOnExit>
            <List disablePadding>
              {featureMenuConfig.map((item) => (
                <ListItemButton
                  key={item.title}
                  component="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setMobileFeaturesOpen(false);
                    handleNavClick(item.route);
                  }}
                   sx={{
                     borderRadius: 1,
                     ml: 2,
                     mt: 0.4,
                     color: drawerSecondaryTextColor,
                     "&:hover": { color: drawerHoverTextColor },
                   }}
                 >
                  <ListItemText
                    primary={item.title}
                    secondary={item.description}
                    primaryTypographyProps={{ fontSize: 14, color: drawerTextColor }}
                    secondaryTypographyProps={{ fontSize: 11, color: drawerMetaTextColor }}
                  />
                </ListItemButton>
                ))}
            </List>
          </Collapse>
          {navLinks.map((link) => {
            const isPricing = link.label === "Pricing";
            const isFaq = link.label === "FAQ";
            const isFeatures = link.label === "Why Onyx?";
            const isSectionLink = isPricing || isFaq || isFeatures;

            return (
                <ListItemButton
                  key={link.label}
                  component={isSectionLink ? "button" : "button"}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    if (isSectionLink) {
                      if (isPricing) {
                        handlePricingClick();
                      } else if (isFaq) {
                        handleFaqClick();
                      } else if (isFeatures) {
                        handleFeaturesClick();
                      }
                    } else {
                      handleNavClick(link.href);
                    }
                  }}
                   sx={{ borderRadius: 1, color: drawerTextColor, "&:hover": { color: drawerHoverTextColor } }}
                 >
                <ListItemText primary={link.label} />
              </ListItemButton>
            );
          })}
          <Divider sx={{ my: 1 }} />
          <ListItemButton
            component={Link}
            to="/login"
            onClick={() => setMobileMenuOpen(false)}
            sx={{ borderRadius: 1, color: drawerTextColor }}
          >
            <ListItemText primary="Login" />
          </ListItemButton>
          <ListItemButton
            component={Link}
            to="/register"
            onClick={() => setMobileMenuOpen(false)}
            sx={{ borderRadius: 1, color: drawerTextColor }}
          >
            <ListItemText primary={ctaText} />
          </ListItemButton>
        </List>
      </Drawer>
    </>
  );
}
