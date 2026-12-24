/**
 * MachineShop.Directory Model Context Protocol (MCP) Server
 * Zero-dependency JSON-RPC 2.0 stdio server backed by live public endpoints on
 * https://machineshop.directory (Metiri Labs LLC).
 */

export const SERVER_INFO = {
  name: "machineshop-mcp",
  version: "1.0.0",
};

export const PROTOCOL_VERSION = "2024-11-05";

export const DEFAULT_BASE_URL = "https://machineshop.directory";

export const TOOLS = [
  {
    name: "match_machine_shops",
    description:
      "Rank active-website U.S. CNC machine shops against mechanical part requirements (processes, materials, state/region, listed certifications, machine brands, tolerances). Returns up to 10 ranked shops with SAM.gov / DLA signals and profile URLs.",
    inputSchema: {
      type: "object",
      properties: {
        brief: {
          type: "string",
          description:
            "Plain-English part requirement (e.g., '5-axis Ti-6Al-4V aerospace bracket +/-0.0005 in Texas')",
        },
        processes: {
          type: "array",
          items: { type: "string", enum: ["5_axis", "swiss", "edm"] },
          description: "Required machining processes",
        },
        certs: {
          type: "array",
          items: {
            type: "string",
            enum: ["itar", "as9100", "iso9001", "iso13485", "nadcap"],
          },
          description: "Desired shop-listed quality/compliance claims",
        },
        material: {
          type: "string",
          description: "Material or alloy (e.g., titanium, inconel, 7075 aluminum, 316 stainless)",
        },
        region: {
          type: "string",
          description:
            "2-letter U.S. state code (e.g. TX, CA, OH) or region (nationwide, new_england, northeast, midwest, south, west)",
        },
        tolerance: {
          type: "string",
          description: "Target tolerance (e.g. +/-0.0005)",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 10,
          default: 10,
          description: "Maximum shops to return (1-10)",
        },
      },
      required: ["brief"],
    },
  },
  {
    name: "lookup_sba_set_asides",
    description:
      "Search SAM.gov-verified SBA socio-economic set-aside U.S. CNC machine shops (SDVOSB, WOSB/EDWOSB, HUBZone, active 8(a), Veteran-Owned, Minority-Owned, Small Business) nationally or in a specific U.S. state for FAR 19.702 subcontracting.",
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
        state: {
          type: "string",
          description: "Optional 2-letter U.S. state code (e.g. TX, CA, OH)",
        },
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
    description:
      "Look up active U.S. machine shops listed in the Defense Logistics Agency (DLA) PUBLOG FLIS master catalog as RNCC 3/5 approved manufacturing sources. Pass a 4-digit Federal Supply Class (e.g., '1560' for Airframe Structural Components, '5340' for Hardware, '2840' for Jet Engines) or omit fsc for the top FSC index.",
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
    description:
      "Retrieve the 2026 State of U.S. Defense & Precision Machining open benchmark dataset (CC-BY-4.0): U.S. Census CBP NAICS 332710 establishments vs. active machine shops, CAGE coverage, 5-year USAspending contract volume, DLA PUBLOG approved-source NIINs, and SBA set-aside supply by state.",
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

export async function callTool(name, args = {}, options = {}) {
  const baseUrl = (
    options.baseUrl ||
    process.env.MSD_BASE_URL ||
    DEFAULT_BASE_URL
  ).replace(/\/+$/, "");
  const fetchImpl = options.fetchImpl || globalThis.fetch;

  if (name === "match_machine_shops") {
    const body = {
      brief: String(args.brief || "").slice(0, 500),
      processes: Array.isArray(args.processes) ? args.processes : undefined,
      certs: Array.isArray(args.certs) ? args.certs : undefined,
      material: args.material ? String(args.material) : undefined,
      region: args.region ? String(args.region) : undefined,
      tolerance: args.tolerance ? String(args.tolerance) : undefined,
      limit: Math.min(10, Math.max(1, Number(args.limit || 10) || 10)),
    };
    const res = await fetchImpl(`${baseUrl}/api/match`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": `${SERVER_INFO.name}/${SERVER_INFO.version}`,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      return errorToolResult(
        `MachineShop.Directory /api/match returned HTTP ${res.status}.`,
      );
    }
    const payload = await res.json();
    return jsonToolResult({
      ...payload,
      _source: "MachineShop.Directory (https://machineshop.directory/match)",
      _commercial_upgrade:
        "Need Top-25 matched shops with direct RFQ emails & compliance evidence ($149) or high-volume API/MCP keys ($299/mo)? Visit https://machineshop.directory/data",
    });
  }

  if (name === "lookup_sba_set_asides") {
    const qp = new URLSearchParams({
      type: "set-aside",
      program: String(args.program || "").trim().toLowerCase(),
      limit: String(Math.min(10, Math.max(1, Number(args.limit || 10) || 10))),
    });
    if (args.state) qp.set("state", String(args.state).trim());
    const res = await fetchImpl(`${baseUrl}/api/public/hub-summary?${qp}`, {
      headers: { "User-Agent": `${SERVER_INFO.name}/${SERVER_INFO.version}` },
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return errorToolResult(
        `SBA set-aside lookup failed (HTTP ${res.status}): ${errText.slice(0, 200)}`,
      );
    }
    return jsonToolResult(await res.json());
  }

  if (name === "lookup_dla_approved_sources") {
    const fsc = args.fsc ? String(args.fsc).trim() : "";
    const qp = fsc
      ? new URLSearchParams({
          type: "dla-fsc",
          fsc,
          limit: String(
            Math.min(10, Math.max(1, Number(args.limit || 10) || 10)),
          ),
        })
      : new URLSearchParams({ type: "dla-index" });

    const res = await fetchImpl(`${baseUrl}/api/public/hub-summary?${qp}`, {
      headers: { "User-Agent": `${SERVER_INFO.name}/${SERVER_INFO.version}` },
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return errorToolResult(
        `DLA approved-source lookup failed (HTTP ${res.status}): ${errText.slice(0, 200)}`,
      );
    }
    return jsonToolResult(await res.json());
  }

  if (name === "get_defense_machining_benchmarks") {
    const res = await fetchImpl(`${baseUrl}/api/public/defense-report`, {
      headers: { "User-Agent": `${SERVER_INFO.name}/${SERVER_INFO.version}` },
    });
    if (!res.ok) {
      return errorToolResult(
        `Defense report endpoint returned HTTP ${res.status}.`,
      );
    }
    const report = await res.json();
    const st = args.state ? String(args.state).trim().toUpperCase() : null;
    if (st && Array.isArray(report.states)) {
      const match = report.states.find((r) => r.state === st) || null;
      return jsonToolResult({
        generated_at: report.generatedAt,
        national_totals: report.totals,
        state_benchmark: match,
        report_url:
          "https://machineshop.directory/research/us-defense-machining-2026",
        commercial_data_url: "https://machineshop.directory/data",
      });
    }
    return jsonToolResult(report);
  }

  return errorToolResult(`Unknown tool: ${name}`);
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
        protocolVersion: PROTOCOL_VERSION,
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
