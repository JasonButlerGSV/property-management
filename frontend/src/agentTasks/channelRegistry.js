import { extractList, getAgentChannels, getSkillsLibrary } from "../services/api";

export const DEFAULT_CHANNEL_DEFINITIONS = [
  {
    channel_key: "collections",
    domain_key: "finance",
    label: "Collections",
    code: "COL",
    icon: "CollectionsBookmark",
    color: "#3b82f6",
    is_active: true,
    sort_order: 1,
    aliases: ["collections", "collection", "col", "finance"],
  },
  {
    channel_key: "bookkeeping",
    domain_key: "finance",
    label: "Bookkeeping",
    code: "ACC",
    icon: "AccountBalance",
    color: "#8b5cf6",
    is_active: true,
    sort_order: 2,
    aliases: ["bookkeeping", "accounting", "account", "acc", "finance"],
  },
  {
    channel_key: "leasing",
    domain_key: "sales",
    label: "Leasing",
    code: "LEA",
    icon: "Handshake",
    color: "#6366f1",
    is_active: true,
    sort_order: 3,
    aliases: ["leasing", "lease", "lea", "sales"],
  },
  {
    channel_key: "maintenance",
    domain_key: "operations",
    label: "Maintenance",
    code: "MNT",
    icon: "Build",
    color: "#10b981",
    is_active: true,
    sort_order: 4,
    aliases: ["maintenance", "mnt", "operations", "ops"],
  },
  {
    channel_key: "compliance",
    domain_key: "hr",
    label: "Compliance",
    code: "CMP",
    icon: "HowToReg",
    color: "#f59e0b",
    is_active: true,
    sort_order: 5,
    aliases: ["compliance", "cmp", "hr"],
  },
  {
    channel_key: "marketing",
    domain_key: "marketing",
    label: "Marketing",
    code: "MKT",
    icon: "Campaign",
    color: "#ec4899",
    is_active: true,
    sort_order: 6,
    aliases: ["marketing", "mkt"],
  },
  {
    channel_key: "itsm",
    domain_key: "itsm",
    label: "ITSM",
    code: "IT",
    icon: "Handyman",
    color: "#0ea5e9",
    is_active: false,
    sort_order: 7,
    aliases: ["itsm", "it"],
  },
];

const normalizeToken = (value) => `${value || ""}`.trim().toLowerCase();

export const normalizeChannelDefinitions = (items) => {
  const source = Array.isArray(items) ? items : [];
  if (!source.length) return DEFAULT_CHANNEL_DEFINITIONS;
  const normalized = source
    .map((item) => {
      const channelKey = normalizeToken(item?.channel_key || item?.value);
      if (!channelKey) return null;
      const aliases = Array.isArray(item?.aliases)
        ? item.aliases.map((alias) => normalizeToken(alias)).filter(Boolean)
        : [];
      return {
        id: item?.id,
        channel_key: channelKey,
        domain_key: normalizeToken(item?.domain_key) || channelKey,
        label: `${item?.label || channelKey}`.trim(),
        code: `${item?.code || channelKey.slice(0, 3).toUpperCase()}`.trim(),
        icon: `${item?.icon || ""}`.trim(),
        color: `${item?.color || ""}`.trim(),
        is_active: item?.is_active !== false,
        sort_order: Number.isFinite(Number(item?.sort_order)) ? Number(item?.sort_order) : 0,
        aliases: Array.from(new Set([channelKey, ...aliases])),
      };
    })
    .filter(Boolean)
    .sort((a, b) => {
      if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
      return `${a.label}`.localeCompare(`${b.label}`);
    });
  return normalized.length ? normalized : DEFAULT_CHANNEL_DEFINITIONS;
};

export const buildChannelAliasMap = (definitions) => {
  const aliasMap = {};
  (Array.isArray(definitions) ? definitions : []).forEach((definition) => {
    const channelKey = normalizeToken(definition?.channel_key);
    if (!channelKey) return;
    aliasMap[channelKey] = channelKey;
    aliasMap[normalizeToken(definition?.domain_key)] = channelKey;
    const aliases = Array.isArray(definition?.aliases) ? definition.aliases : [];
    aliases.forEach((alias) => {
      const token = normalizeToken(alias);
      if (token) aliasMap[token] = channelKey;
    });
  });
  return aliasMap;
};

export const resolveChannelKey = (value, aliasMap, fallback = "marketing") => {
  const token = normalizeToken(value);
  if (!token) return fallback;
  if (aliasMap && aliasMap[token]) return aliasMap[token];
  return token;
};

export const loadChannelRegistry = async () => {
  try {
    const response = await getAgentChannels();
    const definitions = normalizeChannelDefinitions(extractList(response));
    return {
      definitions,
      aliasMap: buildChannelAliasMap(definitions),
      byKey: definitions.reduce((acc, entry) => {
        acc[entry.channel_key] = entry;
        return acc;
      }, {}),
    };
  } catch (error) {
    try {
      const fallback = await getSkillsLibrary();
      const definitions = normalizeChannelDefinitions(
        fallback?.data?.channel_definitions || fallback?.channel_definitions || []
      );
      return {
        definitions,
        aliasMap: buildChannelAliasMap(definitions),
        byKey: definitions.reduce((acc, entry) => {
          acc[entry.channel_key] = entry;
          return acc;
        }, {}),
      };
    } catch (fallbackError) {
      const definitions = normalizeChannelDefinitions([]);
      return {
        definitions,
        aliasMap: buildChannelAliasMap(definitions),
        byKey: definitions.reduce((acc, entry) => {
          acc[entry.channel_key] = entry;
          return acc;
        }, {}),
      };
    }
  }
};
