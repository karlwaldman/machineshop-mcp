/**
 * MachineShop.Directory Model Context Protocol (MCP) Server
 * Zero-dependency JSON-RPC 2.0 stdio server backed by live public endpoints on
 * https://machineshop.directory (Metiri Labs LLC).
 */

export const SERVER_INFO = {
  name: "machineshop-mcp",
  version: "1.1.0",
};

/**
 * Protocol revisions this server answers. They share the same `initialize`
 * handshake and `tools/*` shapes for a tools-only stdio server. The server
 * echoes the client's requested revision when it is in this list and otherwise
 * offers the newest one here.
 */
export const SUPPORTED_PROTOCOL_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
];

export const PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[0];

export const DEFAULT_BASE_URL = "https://machineshop.directory";

export const MAX_BRIEF_CHARS = 2000;
export const MAX_AVL_INPUT_CHARS = 16000;

/** Process keys the matcher hard-filters on today. Anything else is matched as brief text. */
const HARD_PROCESS_KEYS = new Set(["5_axis", "swiss", "edm"]);

const UPGRADE_POINTER =
  "For higher limits, Top-25 matches with direct RFQ contacts, or API/MCP keys, see https://machineshop.directory/data";

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

const STATE_PROP = {
  type: "string",
  description: "Optional 2-letter U.S. state code (e.g. TX, CA, OH)",
};

export const TOOLS = [
  {
    name: "match_machine_shops",
    title: "Match machine shops to a part",
    description:
      "Rank active-website U.S. CNC machine shops against a part requirement. Pass the whole spec: process, material, tolerance, quantity, part size, finish, special processes, certifications and region. Returns up to 10 ranked shops with only the fields that are known, the reasons each shop matched, and the requested certifications or processes each shop does NOT list.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        brief: {
          type: "string",
          description: `Plain-English part requirement, up to ${MAX_BRIEF_CHARS} characters (e.g. '17-4 PH manifold block, 4-axis horizontal, +/-0.0005 bore, AS9100, Ohio')`,
        },
        processes: {
          type: "array",
          items: { type: "string" },
          description:
            "Required machining processes. '5_axis', 'swiss' and 'edm' are hard filters; any other value (e.g. '4-axis milling', 'turning', 'grinding', 'horizontal milling') is matched as text against shop capabilities.",
        },
        certs: {
          type: "array",
          items: {
            type: "string",
            enum: ["itar", "as9100", "iso9001", "iso13485", "nadcap"],
          },
          description: "Required shop-listed quality/compliance claims",
        },
        material: {
          type: "string",
          description:
            "Material or alloy and condition (e.g. titanium, Inconel 718, 7075-T6 aluminum, 17-4 PH H1025)",
        },
        region: {
          type: "string",
          description:
            "2-letter U.S. state code (e.g. TX, CA, OH) or region (nationwide, new_england, northeast, midwest, south, west)",
        },
        tolerance: {
          type: "string",
          description: "Tightest tolerance (e.g. +/-0.0005 in)",
        },
        quantity: {
          type: "string",
          description:
            "Pieces per order or quantity breaks (e.g. '25', or '25 / 100 / 500')",
        },
        part_size: {
          type: "string",
          description:
            "Part envelope with units (e.g. '6 x 4 x 3 in', '2.5 in dia x 18 in long')",
        },
        surface_finish: {
          type: "string",
          description: "Surface finish requirement (e.g. '32 Ra', '16 microinch')",
        },
        special_processes: {
          type: "array",
          items: { type: "string" },
          description:
            "Finishing or special processes with the spec if known (e.g. 'passivate per AMS 2700', 'Type II anodize', 'heat treat', 'NDT')",
        },
        machine: {
          type: "string",
          description: "Preferred machine brand (e.g. Mazak, DMG Mori, Haas)",
        },
        industry: {
          type: "string",
          description: "End industry (e.g. aerospace, defense, medical)",
        },
        volume: {
          type: "string",
          enum: ["prototype", "high_volume"],
          description:
            "Production band, only if you are sure. Leave out and give quantity when in doubt.",
        },
        set_aside: {
          type: "string",
          enum: [
            "sdvosb",
            "hubzone",
            "8a",
            "wosb",
            "veteran",
            "minority",
            "small_business",
          ],
          description: "Required SBA socio-economic set-aside",
        },
        require_cage: {
          type: "boolean",
          description: "Only shops with a CAGE code on file",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 10,
          default: 10,
          description: "Maximum shops to return (1-10)",
        },
        verbose: {
          type: "boolean",
          default: false,
          description:
            "Return the API response unmodified, including empty fields. Default false.",
        },
      },
      required: ["brief"],
    },
  },
  {
    name: "check_rfq_readiness",
    title: "Check an RFQ before sending it",
    description:
      "Check a part spec before it goes to shops. Returns what is missing that makes shops decline to quote (material condition, quantity, date needed, inspection and cert requirements, and so on) and which features drive cost as written. Derived from the brief text only.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        brief: {
          type: "string",
          description: `The part requirement or RFQ text, up to ${MAX_BRIEF_CHARS} characters`,
        },
      },
      required: ["brief"],
    },
  },
  {
    name: "search_certified_special_processes",
    title: "Search shops by certification and special process",
    description:
      "Search U.S. shops by listed certification (AS9100, ITAR, NADCAP, ISO 9001, ISO 13485, CMMC) combined with a secondary or special process keyword (anodizing, heat treating, plating, NDT, passivation, powder coating, thermal spray, shot peening, grinding). Certification claims are labelled registry-confirmed or self-reported.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        certification: {
          type: "string",
          enum: ["as9100", "itar", "nadcap", "iso9001", "iso13485", "cmmc"],
          description: "Certification filter",
        },
        process: {
          type: "string",
          description:
            "Special process or keyword (e.g. 'passivation', 'anodize', 'heat treat', 'NDT')",
        },
        state: STATE_PROP,
        limit: { type: "integer", minimum: 1, maximum: 25, default: 10 },
      },
    },
  },
  {
    name: "get_shop_profile",
    title: "Get one shop's public profile",
    description:
      "Fetch one U.S. machine shop's public profile by directory slug or 5-character CAGE code: location, services, materials, equipment, SAM.gov status, and certification claims with their evidence source. Use it to check a shop before recommending it.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        slug: {
          type: "string",
          description:
            "Directory slug, the last part of a profile URL (e.g. 'taylor-manufacturing-co-inc-springfield-oh')",
        },
        cage: {
          type: "string",
          description: "5-character CAGE code (e.g. 0UVV7)",
        },
      },
    },
  },
  {
    name: "find_similar_shops",
    title: "Find backup shops similar to one shop",
    description:
      "Find backup or second-source shops similar to a given shop. Give the shop's directory slug; its state, certifications and services are used as the filter unless you override them.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        slug: {
          type: "string",
          description: "Directory slug of the shop to find alternates for",
        },
        state: {
          type: "string",
          description:
            "Override the state filter (2-letter code), or 'any' for nationwide",
        },
        certifications: {
          type: "array",
          items: { type: "string" },
          description: "Override the certification filter (e.g. ['AS9100'])",
        },
        services: {
          type: "array",
          items: { type: "string" },
          description: "Override the service filter (e.g. ['5-Axis Milling'])",
        },
        limit: { type: "integer", minimum: 1, maximum: 10, default: 5 },
      },
      required: ["slug"],
    },
  },
  {
    name: "avl_xray_cluster",
    title: "Analyze an approved vendor list",
    description:
      "Resolve an Approved Vendor List (CSV or one shop per line, up to 50 U.S. shops), group vendors by certifications, processes and alloys, flag single-source and rebrand risks, and return U.S. backup shops for each cluster.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        input: {
          type: "string",
          description:
            "CSV, TSV, or newline-separated list of U.S. machine shop names (optional State, City, Website columns; max 50 rows)",
        },
      },
      required: ["input"],
    },
  },
  {
    name: "lookup_part",
    title: "Look up a part number or NSN",
    description:
      "Identify a part in DLA's public PUB LOG catalog by NSN, NIIN or manufacturer part number: item name, end item, catalogued part-number and CAGE references, which of those sources are shops in the directory, listed unit price, and whether a new source can compete for it.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "NSN (e.g. 1560-00-562-2161), 9-digit NIIN, or manufacturer part number",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "lookup_sba_set_asides",
    title: "Look up SBA set-aside machine shops",
    description:
      "Search SAM.gov-verified SBA socio-economic set-aside U.S. CNC machine shops (SDVOSB, WOSB/EDWOSB, HUBZone, active 8(a), Veteran-Owned, Minority-Owned, Small Business) nationally or in a specific U.S. state for FAR 19.702 subcontracting.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        program: {
          type: "string",
          enum: [
            "sdvosb",
            "wosb",
            "hubzone",
            "8a",
            "veteran-owned",
            "minority-owned",
            "small-business",
          ],
          description: "SAM.gov socio-economic set-aside program slug",
        },
        state: STATE_PROP,
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 10,
          default: 10,
        },
      },
      required: ["program"],
    },
  },
  {
    name: "lookup_dla_approved_sources",
    title: "Look up DLA approved manufacturing sources",
    description:
      "Look up active U.S. machine shops listed in the Defense Logistics Agency (DLA) PUBLOG FLIS master catalog as RNCC 3/5 approved manufacturing sources. Pass a 4-digit Federal Supply Class (e.g., '1560' for Airframe Structural Components, '5340' for Hardware, '2840' for Jet Engines) or omit fsc for the top FSC index.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        fsc: {
          type: "string",
          description:
            "Optional 4-digit Federal Supply Class code (e.g., 1560, 5340, 4730, 5365, 2840). Omit to list the top 25 FSCs.",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 10,
          default: 10,
        },
      },
    },
  },
  {
    name: "get_defense_machining_benchmarks",
    title: "Get U.S. defense machining benchmarks",
    description:
      "Retrieve the 2026 State of U.S. Defense & Precision Machining open benchmark dataset (CC-BY-4.0): U.S. Census CBP NAICS 332710 establishments vs. active machine shops, CAGE coverage, 5-year USAspending contract volume, DLA PUBLOG approved-source NIINs, and SBA set-aside supply by state.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        state: {
          type: "string",
          description:
            "Optional 2-letter U.S. state code (e.g., TX, CA, OH) to return state-specific benchmark details alongside national totals.",
        },
      },
    },
  },
];

// ---------------------------------------------------------------------------
// Result helpers
// ---------------------------------------------------------------------------

function jsonToolResult(data) {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorToolResult(message) {
  return {
    isError: true,
    content: [{ type: "text", text: message }],
  };
}

function isEmpty(value) {
  if (value === null || value === undefined || value === "") return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return Object.keys(value).length === 0;
  return false;
}

/** Sales pointers the API puts in successful bodies; shown only on a quota error. */
const UPSELL_KEYS = new Set([
  "_commercial_upgrade",
  "upgrade_note",
  "commercial_data_url",
]);

/**
 * Recursively drop null, "", [] and {} so a result carries only what is known.
 * `dropFalse` also drops `false`, for profile objects where false means "not listed".
 */
export function prune(value, { dropFalse = false } = {}) {
  if (Array.isArray(value)) {
    return value
      .map((v) => prune(v, { dropFalse }))
      .filter((v) => !isEmpty(v));
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, raw] of Object.entries(value)) {
      if (UPSELL_KEYS.has(key)) continue;
      const v = prune(raw, { dropFalse });
      if (isEmpty(v)) continue;
      if (dropFalse && v === false) continue;
      out[key] = v;
    }
    return out;
  }
  return value;
}

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

const CERT_LABELS = {
  itar: "ITAR",
  as9100: "AS9100",
  iso9001: "ISO 9001",
  iso13485: "ISO 13485",
  nadcap: "NADCAP",
};

const PROCESS_LABELS = {
  "5_axis": "5-axis",
  swiss: "Swiss turning",
  edm: "EDM",
};

const PROCESS_NEEDLES = {
  "5_axis": ["5axis", "fiveaxis"],
  swiss: ["swiss"],
  edm: ["edm"],
};

/** Counts that carry no information when they are zero. */
const ZERO_IS_EMPTY = new Set([
  "federal_awards_usd",
  "federal_award_count",
  "publog_approved_niins",
]);

/**
 * What the request asked for that this shop does not list. Built only from the
 * filters the matcher applied and the fields the shop record carries.
 */
export function shopMismatches(shop, filters = {}) {
  const out = [];
  const wantedCerts = [
    ...new Set([...(filters.certs ?? []), ...(filters.soft_certs ?? [])]),
  ];
  const shopCerts = (Array.isArray(shop.certs) ? shop.certs : []).map(norm);
  for (const cert of wantedCerts) {
    const key = norm(cert);
    if (!key) continue;
    if (!shopCerts.some((c) => c.includes(key))) {
      out.push(`Does not list ${CERT_LABELS[cert] ?? cert}`);
    }
  }

  const wantedProcesses = [
    ...new Set([
      ...(filters.processes ?? []),
      ...(filters.soft_processes ?? []),
    ]),
  ];
  const shopProcessText = [
    ...(Array.isArray(shop.processes) ? shop.processes : []),
    ...(Array.isArray(shop.capabilities) ? shop.capabilities : []),
  ].map(norm);
  for (const proc of wantedProcesses) {
    const needles = PROCESS_NEEDLES[proc];
    if (!needles) continue;
    if (!shopProcessText.some((t) => needles.some((n) => t.includes(n)))) {
      out.push(`Does not list ${PROCESS_LABELS[proc]}`);
    }
  }

  const region = String(filters.region ?? "");
  if (/^[A-Za-z]{2}$/.test(region) && shop.state) {
    if (String(shop.state).toUpperCase() !== region.toUpperCase()) {
      out.push(`Located in ${shop.state}, not ${region.toUpperCase()}`);
    }
  }
  return out;
}

export function trimMatchShop(shop, filters) {
  const out = {};
  for (const [key, raw] of Object.entries(shop ?? {})) {
    if (key === "rfq_email") continue; // always null on the public API
    if (ZERO_IS_EMPTY.has(key) && !raw) continue;
    const v = prune(raw);
    if (isEmpty(v)) continue;
    out[key] = v;
  }
  const mismatches = shopMismatches(shop ?? {}, filters);
  if (mismatches.length > 0) out.mismatches = mismatches;
  return out;
}

export function trimMatchPayload(payload) {
  if (!payload || typeof payload !== "object") return payload;
  const filters = payload.applied_filters ?? {};
  const { top_shops: shops, ...rest } = payload;
  const out = prune(rest);
  if (Array.isArray(shops)) {
    out.top_shops = shops.map((s) => trimMatchShop(s, filters));
  }
  return out;
}

/** Public shop DTO -> compact profile with a profile URL. */
function compactProfile(shop, baseUrl) {
  if (!shop || typeof shop !== "object") return shop;
  const { latitude, longitude, country, active, ...rest } = shop;
  const out = prune(rest, { dropFalse: true });
  if (shop.slug) {
    out.profile_url = `${baseUrl}/directory/shop/${shop.slug}`;
  }
  return out;
}

/** Short card for a shop embedded in a larger result (AVL vendors and backups). */
function shopCard(shop, baseUrl) {
  if (!shop || typeof shop !== "object") return shop;
  const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : undefined);
  const card = prune({
    name: shop.name,
    slug: shop.slug,
    city: shop.city,
    state: shop.state,
    website: shop.website,
    cage_code: shop.cageCode,
    sam_status: shop.governmentData?.samGovStatus,
    certifications: list(shop.certifications, 8),
    services: list(shop.services, 8),
    materials: list(shop.materials, 6),
    equipment: list(shop.equipment, 6),
    tolerance: shop.toleranceLevel,
  });
  if (shop.slug) card.profile_url = `${baseUrl}/directory/shop/${shop.slug}`;
  return card;
}

/** Replace every embedded full shop profile in an AVL analysis with a card. */
export function compactAvl(value, baseUrl) {
  if (Array.isArray(value)) return value.map((v) => compactAvl(v, baseUrl));
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, v] of Object.entries(value)) {
      out[key] =
        key === "shop" && v && typeof v === "object"
          ? shopCard(v, baseUrl)
          : compactAvl(v, baseUrl);
    }
    return out;
  }
  return value;
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function stateCode(value) {
  const s = typeof value === "string" ? value.trim() : "";
  return /^[A-Za-z]{2}$/.test(s) ? s.toUpperCase() : "";
}

function stringList(value) {
  if (!Array.isArray(value)) return [];
  return value.map((v) => String(v ?? "").trim()).filter(Boolean);
}

function resolveOptions(options) {
  return {
    baseUrl: (
      options.baseUrl ||
      process.env.MSD_BASE_URL ||
      DEFAULT_BASE_URL
    ).replace(/\/+$/, ""),
    fetchImpl: options.fetchImpl || globalThis.fetch,
    apiKey:
      options.apiKey !== undefined
        ? options.apiKey
        : (process.env.MSD_API_KEY || "").trim(),
  };
}

/**
 * One request to the site. Returns `{ ok: true, data }` or `{ ok: false, result }`
 * where `result` is a ready tool error. The upgrade pointer appears only when
 * the API reports a quota (HTTP 429 or 402).
 */
async function api(ctx, label, path, { method = "GET", body } = {}) {
  const headers = {
    Accept: "application/json",
    "User-Agent": `${SERVER_INFO.name}/${SERVER_INFO.version}`,
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (ctx.apiKey) headers.Authorization = `Bearer ${ctx.apiKey}`;

  const res = await ctx.fetchImpl(`${ctx.baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (res.ok) {
    return { ok: true, data: await res.json() };
  }

  let detail = "";
  try {
    const text = await res.text();
    try {
      const parsed = JSON.parse(text);
      detail = String(parsed.error || parsed.message || "").slice(0, 300);
    } catch {
      detail = /^\s*</.test(text) ? "" : text.slice(0, 200);
    }
  } catch {
    detail = "";
  }

  if (res.status === 429 || res.status === 402) {
    const keyHint = ctx.apiKey
      ? ""
      : " A free key (https://machineshop.directory/auth/register?intent=api) can be set as MSD_API_KEY.";
    return {
      ok: false,
      status: res.status,
      result: errorToolResult(
        `${label}: the free request limit was reached (HTTP ${res.status}).${detail ? ` ${detail}` : ""} Wait and retry.${keyHint} ${UPGRADE_POINTER}`,
      ),
    };
  }

  return {
    ok: false,
    status: res.status,
    result: errorToolResult(
      `${label} failed (HTTP ${res.status})${detail ? `: ${detail}` : "."}`,
    ),
  };
}

// ---------------------------------------------------------------------------
// Tool implementations
// ---------------------------------------------------------------------------

/** Build the /api/match body. Fields the matcher has no slot for go into the brief text. */
export function buildMatchBody(args = {}) {
  const hard = [];
  const softProcesses = [];
  for (const raw of stringList(args.processes)) {
    const lower = raw.toLowerCase();
    let key = "";
    if (lower === "5_axis" || /\b5[\s-]?axis\b/.test(lower)) key = "5_axis";
    else if (/\bswiss\b/.test(lower)) key = "swiss";
    else if (/\bedm\b|sinker/.test(lower)) key = "edm";
    if (key && HARD_PROCESS_KEYS.has(key)) {
      if (!hard.includes(key)) hard.push(key);
    } else {
      softProcesses.push(raw);
    }
  }

  const extras = [];
  if (softProcesses.length > 0) {
    extras.push(`Processes: ${softProcesses.join(", ")}`);
  }
  const quantity =
    args.quantity === undefined || args.quantity === null
      ? ""
      : String(args.quantity).trim();
  if (quantity) extras.push(`Quantity: ${quantity}`);
  const partSize = args.part_size ? String(args.part_size).trim() : "";
  if (partSize) extras.push(`Part size: ${partSize}`);
  const finish = args.surface_finish ? String(args.surface_finish).trim() : "";
  if (finish) extras.push(`Surface finish: ${finish}`);
  const special = stringList(args.special_processes);
  if (special.length > 0) {
    extras.push(`Special processes: ${special.join(", ")}`);
  }

  // The structured extras are short; keep them whole and trim the free text.
  const suffix = extras.length > 0 ? `. ${extras.join(". ")}.` : "";
  const room = Math.max(0, MAX_BRIEF_CHARS - suffix.length);
  const base = String(args.brief || "")
    .trim()
    .slice(0, room)
    .replace(/[.\s]+$/, "");
  const brief = `${base}${suffix}`.slice(0, MAX_BRIEF_CHARS);

  const str = (v) => (v ? String(v).trim() : undefined) || undefined;

  return {
    brief,
    processes: hard.length > 0 ? hard : undefined,
    certs: Array.isArray(args.certs) ? stringList(args.certs) : undefined,
    material: str(args.material),
    region: str(args.region),
    tolerance: str(args.tolerance),
    machine: str(args.machine),
    industry: str(args.industry),
    volume: str(args.volume),
    set_aside: str(args.set_aside),
    require_cage: args.require_cage === true ? true : undefined,
    limit: clampInt(args.limit, 1, 10, 10),
  };
}

async function fetchShopBySlugOrCage(ctx, label, { slug, cage }) {
  const qp = new URLSearchParams({ limit: "1" });
  if (slug) qp.set("slug", slug);
  else qp.set("cage", cage);
  const res = await api(ctx, label, `/api/shops?${qp}`);
  if (!res.ok) return res;
  const shop = Array.isArray(res.data?.shops) ? res.data.shops[0] : null;
  return { ok: true, data: shop ?? null };
}

export async function callTool(name, args = {}, options = {}) {
  const ctx = resolveOptions(options);
  const SOURCE = "MachineShop.Directory (https://machineshop.directory)";

  if (name === "match_machine_shops") {
    const body = buildMatchBody(args);
    if (!body.brief) {
      return errorToolResult("match_machine_shops needs a non-empty brief.");
    }
    const res = await api(ctx, "Shop match", "/api/match", {
      method: "POST",
      body,
    });
    if (!res.ok) return res.result;
    const payload =
      args.verbose === true ? res.data : trimMatchPayload(res.data);
    return jsonToolResult({
      ...payload,
      _source: "MachineShop.Directory (https://machineshop.directory/match)",
    });
  }

  if (name === "check_rfq_readiness") {
    const brief = String(args.brief || "")
      .trim()
      .slice(0, MAX_BRIEF_CHARS);
    if (!brief) {
      return errorToolResult("check_rfq_readiness needs a non-empty brief.");
    }
    const res = await api(ctx, "RFQ readiness check", "/api/match/readiness", {
      method: "POST",
      body: { brief },
    });
    if (!res.ok) {
      if (res.status === 404) {
        return errorToolResult(
          "The RFQ readiness check is not available on MachineShop.Directory yet. Nothing was checked; do not report this brief as ready or not ready.",
        );
      }
      return res.result;
    }
    const data = res.data ?? {};
    return jsonToolResult({
      ready: data.ready === true,
      missing: Array.isArray(data.missing) ? prune(data.missing) : [],
      cost_drivers: Array.isArray(data.cost_drivers)
        ? prune(data.cost_drivers)
        : [],
      parsed: prune(data.parsed ?? {}),
    });
  }

  if (name === "search_certified_special_processes") {
    const certification =
      typeof args.certification === "string"
        ? args.certification.trim().toLowerCase()
        : "";
    const processQuery =
      typeof args.process === "string" ? args.process.trim() : "";
    const state = stateCode(args.state);
    if (!certification && !processQuery) {
      return errorToolResult(
        "search_certified_special_processes needs a certification, a process keyword, or both.",
      );
    }
    const qp = new URLSearchParams({
      limit: String(clampInt(args.limit, 1, 25, 10)),
    });
    if (certification) qp.set("certification", certification);
    if (processQuery) qp.set("search", processQuery);
    if (state) qp.set("state", state);
    const res = await api(ctx, "Certified-process search", `/api/shops?${qp}`);
    if (!res.ok) return res.result;
    const shops = Array.isArray(res.data?.shops) ? res.data.shops : [];
    return jsonToolResult({
      total: res.data?.pagination?.total ?? shops.length,
      returned: shops.length,
      shops: shops.map((s) => compactProfile(s, ctx.baseUrl)),
      _source: SOURCE,
    });
  }

  if (name === "get_shop_profile") {
    const slug = typeof args.slug === "string" ? args.slug.trim() : "";
    const cage =
      typeof args.cage === "string" ? args.cage.trim().toUpperCase() : "";
    if (!slug && !cage) {
      return errorToolResult("get_shop_profile needs a slug or a CAGE code.");
    }
    if (!slug && !/^[A-Z0-9]{5}$/.test(cage)) {
      return errorToolResult("cage must be a 5-character CAGE code.");
    }
    const res = await fetchShopBySlugOrCage(ctx, "Shop profile lookup", {
      slug,
      cage,
    });
    if (!res.ok) return res.result;
    if (!res.data) {
      return jsonToolResult({
        found: false,
        searched: slug ? { slug } : { cage },
        note: "No active shop in the directory matches. That is not evidence the shop does not exist.",
      });
    }
    return jsonToolResult({
      found: true,
      shop: compactProfile(res.data, ctx.baseUrl),
      _source: SOURCE,
    });
  }

  if (name === "find_similar_shops") {
    const slug = typeof args.slug === "string" ? args.slug.trim() : "";
    if (!slug) return errorToolResult("find_similar_shops needs a slug.");
    const limit = clampInt(args.limit, 1, 10, 5);

    const ref = await fetchShopBySlugOrCage(ctx, "Similar-shop lookup", {
      slug,
    });
    if (!ref.ok) return ref.result;
    if (!ref.data) {
      return errorToolResult(
        `No active shop with slug '${slug}' is in the directory, so there is nothing to compare against.`,
      );
    }
    const shop = ref.data;
    const stripLabel = (s) => String(s).replace(/\s*\(.*\)\s*$/, "").trim();

    const stateArg = typeof args.state === "string" ? args.state.trim() : "";
    const state =
      stateArg.toLowerCase() === "any"
        ? ""
        : stateCode(stateArg) || stateCode(shop.state);
    const certifications =
      stringList(args.certifications).length > 0
        ? stringList(args.certifications)
        : stringList(shop.certifications).map(stripLabel);
    const services =
      stringList(args.services).length > 0
        ? stringList(args.services)
        : stringList(shop.services).slice(0, 3);

    // Ask for one extra: the endpoint cannot exclude a non-UUID shop id.
    const qp = new URLSearchParams({
      shopId: String(shop.id || slug),
      limit: String(limit + 1),
    });
    if (state) qp.set("state", state);
    if (certifications.length > 0) {
      qp.set("certifications", certifications.join(","));
    }
    if (services.length > 0) qp.set("services", services.join(","));

    const res = await api(
      ctx,
      "Similar-shop lookup",
      `/api/shops/similar?${qp}`,
    );
    if (!res.ok) return res.result;
    const shops = (Array.isArray(res.data?.shops) ? res.data.shops : [])
      .filter((s) => s?.slug !== shop.slug)
      .slice(0, limit);
    return jsonToolResult({
      reference: { slug: shop.slug, name: shop.name, state: shop.state },
      filters_used: prune({ state, certifications, services }),
      returned: shops.length,
      shops: shops.map((s) => compactProfile(s, ctx.baseUrl)),
      note: "Similar means same state plus any of the listed certifications and any of the listed services. Confirm capability and certificates with each shop.",
      _source: SOURCE,
    });
  }

  if (name === "avl_xray_cluster") {
    const input = typeof args.input === "string" ? args.input : "";
    if (!input.trim()) {
      return errorToolResult(
        "avl_xray_cluster needs at least one shop name or website, one per line.",
      );
    }
    if (input.length > MAX_AVL_INPUT_CHARS) {
      return errorToolResult(
        `Input too large: ${input.length} characters. The limit is 50 vendors (${MAX_AVL_INPUT_CHARS} characters) per scan.`,
      );
    }
    const res = await api(ctx, "AVL analysis", "/api/avl/analyze", {
      method: "POST",
      body: { input },
    });
    if (!res.ok) return res.result;
    return jsonToolResult({
      ...prune(compactAvl(res.data, ctx.baseUrl)),
      note: "Each shop is a short card; call get_shop_profile with its slug for the full profile and certification evidence.",
      _source: "MachineShop.Directory (https://machineshop.directory/avl-xray)",
    });
  }

  if (name === "lookup_part") {
    const query = String(args.query ?? args.q ?? "").trim();
    if (!query) {
      return errorToolResult(
        "lookup_part needs an NSN, NIIN or part number.",
      );
    }
    const qp = new URLSearchParams({ q: query.slice(0, 80) });
    const res = await api(ctx, "Part lookup", `/api/parts/lookup?${qp}`);
    if (!res.ok) {
      if (res.status === 503) {
        return errorToolResult(
          "The part catalog is not loaded right now. This is not a 'no match' answer; try again later.",
        );
      }
      return res.result;
    }
    const data = res.data ?? {};
    const items = Array.isArray(data.items) ? data.items : [];
    return jsonToolResult({
      ...prune(data),
      found: items.length > 0,
      catalog_snapshot_date: data.asOf ?? null,
      _source:
        "DLA PUB LOG via MachineShop.Directory (https://machineshop.directory/tools/nsn-lookup)",
    });
  }

  if (name === "lookup_sba_set_asides") {
    const qp = new URLSearchParams({
      type: "set-aside",
      program: String(args.program || "")
        .trim()
        .toLowerCase(),
      limit: String(clampInt(args.limit, 1, 10, 10)),
    });
    if (args.state) qp.set("state", String(args.state).trim());
    const res = await api(
      ctx,
      "SBA set-aside lookup",
      `/api/public/hub-summary?${qp}`,
    );
    if (!res.ok) return res.result;
    return jsonToolResult(prune(res.data));
  }

  if (name === "lookup_dla_approved_sources") {
    const fsc = args.fsc ? String(args.fsc).trim() : "";
    const qp = fsc
      ? new URLSearchParams({
          type: "dla-fsc",
          fsc,
          limit: String(clampInt(args.limit, 1, 10, 10)),
        })
      : new URLSearchParams({ type: "dla-index" });

    const res = await api(
      ctx,
      "DLA approved-source lookup",
      `/api/public/hub-summary?${qp}`,
    );
    if (!res.ok) return res.result;
    return jsonToolResult(prune(res.data));
  }

  if (name === "get_defense_machining_benchmarks") {
    const res = await api(
      ctx,
      "Defense benchmark report",
      "/api/public/defense-report",
    );
    if (!res.ok) return res.result;
    const report = res.data;
    const st = args.state ? String(args.state).trim().toUpperCase() : null;
    if (st && Array.isArray(report.states)) {
      const match = report.states.find((r) => r.state === st) || null;
      return jsonToolResult({
        generated_at: report.generatedAt,
        national_totals: report.totals,
        state_benchmark: match,
        report_url:
          "https://machineshop.directory/research/us-defense-machining-2026",
      });
    }
    return jsonToolResult(report);
  }

  return errorToolResult(`Unknown tool: ${name}`);
}

// ---------------------------------------------------------------------------
// JSON-RPC
// ---------------------------------------------------------------------------

export function negotiateProtocolVersion(requested) {
  return SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
    ? requested
    : PROTOCOL_VERSION;
}

export async function handleRpcRequest(msg, options = {}) {
  if (!msg || typeof msg !== "object") return null;
  const { id, method, params } = msg;

  // Notifications carry no id and expect no response
  if (id === undefined || id === null) {
    return null;
  }

  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: negotiateProtocolVersion(params?.protocolVersion),
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      },
    };
  }

  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }

  if (method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: { tools: TOOLS },
    };
  }

  if (method === "tools/call") {
    try {
      const toolResult = await callTool(
        params?.name,
        params?.arguments || {},
        options,
      );
      return { jsonrpc: "2.0", id, result: toolResult };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        result: errorToolResult(
          err instanceof Error ? err.message : "Tool execution failed",
        ),
      };
    }
  }

  return {
    jsonrpc: "2.0",
    id,
    error: {
      code: -32601,
      message: `Method not found: ${method}`,
    },
  };
}
