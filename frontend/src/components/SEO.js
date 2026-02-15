import { Helmet } from "react-helmet-async";

const DEFAULT_SITE_NAME = "Onyx PM";
const DEFAULT_IMAGE = "https://www.onyx-pm.com/og-image.png";
const DEFAULT_SITE_URL = "https://www.onyx-pm.com";

const DEFAULT_DESCRIPTION =
  "Free property management software with online rent collection, tenant screening, lease management, maintenance tracking, and AI-powered portfolio insights.";

function toAbsoluteUrl(url) {
  if (!url) {
    if (typeof window === "undefined") {
      return DEFAULT_SITE_URL;
    }
    return `${window.location.origin}${window.location.pathname}`;
  }
  if (/^https?:\/\//i.test(url)) {
    return url;
  }
  if (typeof window === "undefined") {
    return `${DEFAULT_SITE_URL}${url.startsWith("/") ? "" : "/"}${url}`;
  }
  return `${window.location.origin}${url.startsWith("/") ? "" : "/"}${url}`;
}

function truncateDescription(value, maxLength = 160) {
  if (!value) return "";
  const text = String(value).trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1)}...`;
}

export default function SEO({
  title = "",
  description = DEFAULT_DESCRIPTION,
  image = DEFAULT_IMAGE,
  url,
  type = "website",
  noindex = false,
  jsonLd,
}) {
  const metaTitle = title ? `${title} | ${DEFAULT_SITE_NAME}` : DEFAULT_SITE_NAME;
  const metaDescription = truncateDescription(description);
  const canonicalUrl = toAbsoluteUrl(url);
  const imageUrl = image || DEFAULT_IMAGE;
  const schemas = Array.isArray(jsonLd) ? jsonLd : jsonLd ? [jsonLd] : [];

  return (
    <Helmet>
      <title>{metaTitle}</title>
      <meta name="description" content={metaDescription} />
      <meta property="og:type" content={type} />
      <meta property="og:title" content={metaTitle} />
      <meta property="og:description" content={metaDescription} />
      <meta property="og:image" content={imageUrl} />
      <meta property="og:url" content={canonicalUrl} />
      <meta property="og:site_name" content={DEFAULT_SITE_NAME} />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={metaTitle} />
      <meta name="twitter:description" content={metaDescription} />
      <meta name="twitter:image" content={imageUrl} />
      <link rel="canonical" href={canonicalUrl} />
      <meta name="robots" content={noindex ? "noindex, nofollow" : "index, follow"} />
      {schemas.map((schema, index) => (
        <script
          key={`jsonld-${index}`}
          type="application/ld+json"
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
        />
      ))}
    </Helmet>
  );
}
