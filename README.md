# `machineshop-mcp`

[![CI](https://github.com/karlwaldman/machineshop-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/karlwaldman/machineshop-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Remote MCP](https://img.shields.io/badge/MCP-Streamable%20HTTP%20%2B%20stdio-246749)](https://machineshop.directory/mcp)

Official **Model Context Protocol (MCP)** server for [MachineShop.Directory](https://machineshop.directory) — giving Claude, Cursor, Windsurf, Gemini CLI, and custom procurement/engineering AI agents live access to U.S. CNC machine shop matching, RFQ readiness checks, shop profiles and backup sources, approved-vendor-list analysis, DLA part lookup, SAM.gov SBA set-aside registries, DLA PUBLOG RNCC 3/5 approved-source manufacturers, and Census NAICS 332710 state benchmarks.

Zero runtime dependencies. Keyless public tier. Works via **stdio (`npx -y machineshop-mcp`)** or **Hosted Streamable HTTP (`https://machineshop.directory/api/mcp`)**.

## Tools Included

All ten tools are read-only. None of them sends an RFQ or contacts a shop.

| Tool | What it does |
| --- | --- |
| `match_machine_shops` | Rank active-website U.S. CNC shops against a part spec. Returns up to 10 shops with only the fields that are known, why each matched, and the requested certifications or processes each shop does not list |
| `check_rfq_readiness` | Check a part spec before sending it: what is missing that makes shops decline to quote, and which features drive cost |
| `search_certified_special_processes` | Search shops by certification (AS9100, ITAR, NADCAP, ISO 9001, ISO 13485, CMMC) combined with a special-process keyword (passivation, anodize, heat treat, plating, NDT) |
| `get_shop_profile` | One shop's public profile by directory slug or CAGE code, including SAM.gov status and certification claims with their evidence source |
| `find_similar_shops` | Backup or second-source shops similar to a given shop (same state, overlapping certifications and services) |
| `avl_xray_cluster` | Analyze an approved vendor list (up to 50 shops): clusters, single-source risk, and backup shops per cluster |
| `lookup_part` | Identify an NSN, NIIN or part number in DLA's public PUB LOG catalog, with catalogued sources and whether a new source can compete |
| `lookup_sba_set_asides` | SAM.gov-verified SDVOSB, WOSB/EDWOSB, HUBZone, active 8(a), VOSB, MBE and Small Business machine shops nationally or by state |
| `lookup_dla_approved_sources` | DLA PUBLOG FLIS RNCC 3/5 approved-source manufacturers by 4-digit Federal Supply Class (e.g. `1560`, `5340`, `2840`, `4730`) |
| `get_defense_machining_benchmarks` | The CC-BY-4.0 2026 U.S. Defense & Precision Machining benchmark dataset (Census CBP vs. SAM/DLA/USAspending by state) |

### Passing a part spec to `match_machine_shops`

Give the whole spec, not just a sentence. Besides `brief`, the tool accepts `processes`, `certs`, `material`, `region`, `tolerance`, `quantity`, `part_size`, `surface_finish`, `special_processes`, `machine`, `industry`, `volume`, `set_aside` and `require_cage`.

- `5_axis`, `swiss` and `edm` are hard filters in the matcher. Any other process (for example `4-axis milling` or `turning`) is matched as text.
- The matcher has no structured slot yet for quantity, part size, surface finish or special processes. The server writes them into the brief so they are not lost.
- Each shop comes back with `match_reasons` and, when it applies, `mismatches` such as `Does not list AS9100`. A mismatch means the shop's listing does not show it; confirm with the shop.
- Pass `verbose: true` to get the API response unmodified, including empty fields.

### What is not here

- **Sending an RFQ.** This server never contacts a shop.
- **The paid verification dossier** (`POST /api/v1/verify`, 1 credit per call). It needs an API key and is not exposed as a tool. `get_shop_profile` returns the free public profile.
- **`check_rfq_readiness` depends on a site endpoint (`POST /api/match/readiness`) that may not be deployed yet.** Until it is, the tool answers with a plain "not available yet" error and checks nothing.

### Hosted vs. npm

The hosted server at `https://machineshop.directory/api/mcp` and this package are released separately, so their tool lists and argument names can differ. This package's list is the table above.

## Quickstart

### Hosted Streamable HTTP (Zero Install)

Connect any remote MCP client directly to:

```text
https://machineshop.directory/api/mcp
```

Discovery manifests:
- `https://machineshop.directory/.well-known/mcp.json`
- `https://machineshop.directory/.well-known/mcp/server-card.json`

### Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "machineshop": {
      "command": "npx",
      "args": ["-y", "machineshop-mcp"]
    }
  }
}
```

### Claude Code

```bash
# Hosted remote HTTP (zero install)
claude mcp add --transport http machineshop https://machineshop.directory/api/mcp

# Or local stdio via npx
claude mcp add machineshop -- npx -y machineshop-mcp
```

### Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "machineshop": {
      "url": "https://machineshop.directory/api/mcp"
    }
  }
}
```

### Gemini CLI (`~/.gemini/settings.json`)

```json
{
  "mcpServers": {
    "machineshop": {
      "httpUrl": "https://machineshop.directory/api/mcp"
    }
  }
}
```

## Commercial Data & Higher Limits

The public MCP server is free and requires no API key (capped at 10 shops per query with no raw contact emails). Results carry no sales text; a pointer to paid plans appears only when a request hits the free limit.

### Limits and the optional API key

The tools call the same public endpoints as the website, which are rate limited per IP address. Shop search, profile and similar-shop lookups share a free daily allowance for calls from outside the site. When a limit is reached the tool returns an error that says so.

If you have a MachineShop.Directory API key, set it and the server sends it as a bearer token on every request:

```json
{
  "mcpServers": {
    "machineshop": {
      "command": "npx",
      "args": ["-y", "machineshop-mcp"],
      "env": { "MSD_API_KEY": "msd_live_sk_..." }
    }
  }
}
```

A free developer key is available at <https://machineshop.directory/auth/register?intent=api>. No tool requires a key. Which limits a key lifts is decided by the site, per endpoint.

| Variable | Purpose |
| --- | --- |
| `MSD_API_KEY` | Optional. Sent as `Authorization: Bearer <key>` |
| `MSD_BASE_URL` | Optional. Override the site origin (testing) |

For **Top-25 Evidence Packs ($149)**, **Targeted Vertical CSV/JSON Slices ($499)**, **Full U.S. Dataset Licenses ($1,999)**, or **High-Volume Authenticated API/MCP Access ($299/mo)**, visit:

<https://machineshop.directory/data>

## Development & Tests

Requires Node.js >= 20 (zero external dependencies):

```bash
npm test
npm start
```

The tests mock every HTTP call and never reach the live site.

### Protocol

The server answers MCP protocol revisions `2025-11-25`, `2025-06-18`, `2025-03-26` and `2024-11-05`, echoing the revision the client asks for. Tools carry read-only annotations.

Operated by **Metiri Labs LLC**.
