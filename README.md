# `machineshop-mcp`

[![CI](https://github.com/karlwaldman/machineshop-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/karlwaldman/machineshop-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Remote MCP](https://img.shields.io/badge/MCP-Streamable%20HTTP%20%2B%20stdio-246749)](https://machineshop.directory/mcp)

Official **Model Context Protocol (MCP)** server for [MachineShop.Directory](https://machineshop.directory) — giving Claude, Cursor, Windsurf, Gemini CLI, and custom procurement/engineering AI agents live access to U.S. CNC machine shop capabilities, SAM.gov SBA set-aside registries, DLA PUBLOG RNCC 3/5 approved-source manufacturers, and Census NAICS 332710 state benchmarks.

Zero runtime dependencies. Keyless public tier. Works via **stdio (`npx -y machineshop-mcp`)** or **Hosted Streamable HTTP (`https://machineshop.directory/api/mcp`)**.

## Tools Included

| Tool                               | What It Queries                                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `match_machine_shops`              | Rank active-website U.S. CNC machine shops by 5-axis, Swiss, EDM, alloy, tolerance, state/region, and listed cert claims (returns up to 10 shops) |
| `lookup_sba_set_asides`            | Query SAM.gov-verified SDVOSB, WOSB/EDWOSB, HUBZone, active 8(a), VOSB, MBE, and Small Business machine shops nationally or by state              |
| `lookup_dla_approved_sources`      | Query DLA PUBLOG FLIS RNCC 3/5 approved-source manufacturers by 4-digit Federal Supply Class (e.g., `1560`, `5340`, `2840`, `4730`)               |
| `get_defense_machining_benchmarks` | Read the CC-BY-4.0 2026 U.S. Defense & Precision Machining benchmark dataset (Census CBP vs. SAM/DLA/USAspending by state)                        |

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

The public MCP server is free and requires no API key (capped at 10 shops per query with no raw contact emails).

For **Top-25 Evidence Packs ($149)**, **Targeted Vertical CSV/JSON Slices ($499)**, **Full U.S. Dataset Licenses ($1,999)**, or **High-Volume Authenticated API/MCP Access ($299/mo)**, visit:

<https://machineshop.directory/data>

## Development & Tests

Requires Node.js >= 20 (zero external dependencies):

```bash
npm test
npm start
```

Operated by **Metiri Labs LLC**.
