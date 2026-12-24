import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import {
  MAX_BRIEF_CHARS,
  PROTOCOL_VERSION,
  SERVER_INFO,
  SUPPORTED_PROTOCOL_VERSIONS,
  TOOLS,
  buildMatchBody,
  callTool,
  handleRpcRequest,
  prune,
  shopMismatches,
  trimMatchPayload,
} from "../src/server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.resolve(__dirname, "..", "bin", "machineshop-mcp.mjs");

function mockResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
    async text() {
      return typeof body === "string" ? body : JSON.stringify(body);
    },
  };
}

test("initialize, ping, and tools/list follow MCP JSON-RPC 2.0", async () => {
  const init = await handleRpcRequest({ jsonrpc: "2.0", id: 1, method: "initialize" });
  assert.equal(init.result.protocolVersion, PROTOCOL_VERSION);
  assert.deepEqual(init.result.serverInfo, SERVER_INFO);

  const pong = await handleRpcRequest({ jsonrpc: "2.0", id: 2, method: "ping" });
  assert.deepEqual(pong.result, {});

  const list = await handleRpcRequest({ jsonrpc: "2.0", id: 3, method: "tools/list" });
  assert.equal(list.result.tools.length, TOOLS.length);
  assert.deepEqual(
    list.result.tools.map((t) => t.name),
    [
      "match_machine_shops",
      "check_rfq_readiness",
      "search_certified_special_processes",
      "get_shop_profile",
      "find_similar_shops",
      "avl_xray_cluster",
      "lookup_part",
      "lookup_sba_set_asides",
      "lookup_dla_approved_sources",
      "get_defense_machining_benchmarks",
    ],
  );

  // Notification without id returns null
  const notif = await handleRpcRequest({ jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(notif, null);

  // Unknown method returns -32601
  const missing = await handleRpcRequest({ jsonrpc: "2.0", id: 4, method: "nonexistent/method" });
  assert.equal(missing.error.code, -32601);
});

test("match_machine_shops clamps limit to 10 and attaches attribution", async () => {
  let capturedUrl = "";
  let capturedBody = null;
  const fetchImpl = async (url, init) => {
    capturedUrl = url;
    capturedBody = JSON.parse(init.body);
    return mockResponse({ matches: [{ name: "Apex CNC", state: "TX" }] });
  };

  const res = await callTool(
    "match_machine_shops",
    { brief: "5-axis titanium bracket", region: "TX", limit: 99 },
    { baseUrl: "https://example.test/", fetchImpl },
  );

  assert.equal(capturedUrl, "https://example.test/api/match");
  assert.equal(capturedBody.limit, 10);
  const parsed = JSON.parse(res.content[0].text);
  assert.equal(parsed.matches[0].name, "Apex CNC");
  assert.match(parsed._source, /machineshop\.directory/i);
});

test("lookup_sba_set_asides sends program and state query params", async () => {
  let capturedUrl = "";
  const fetchImpl = async (url) => {
    capturedUrl = url;
    return mockResponse({ program: "sdvosb", state: "OH", count: 3, shops: [] });
  };

  const res = await callTool(
    "lookup_sba_set_asides",
    { program: "SDVOSB", state: "OH", limit: 5 },
    { baseUrl: "https://example.test", fetchImpl },
  );

  assert.equal(
    capturedUrl,
    "https://example.test/api/public/hub-summary?type=set-aside&program=sdvosb&limit=5&state=OH",
  );
  const parsed = JSON.parse(res.content[0].text);
  assert.equal(parsed.count, 3);
});

test("lookup_dla_approved_sources handles index vs specific FSC", async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    return mockResponse({ ok: true });
  };

  await callTool("lookup_dla_approved_sources", {}, { baseUrl: "https://example.test", fetchImpl });
  await callTool(
    "lookup_dla_approved_sources",
    { fsc: "1560", limit: 4 },
    { baseUrl: "https://example.test", fetchImpl },
  );

  assert.equal(urls[0], "https://example.test/api/public/hub-summary?type=dla-index");
  assert.equal(urls[1], "https://example.test/api/public/hub-summary?type=dla-fsc&fsc=1560&limit=4");
});

test("get_defense_machining_benchmarks filters by state when provided", async () => {
  const fetchImpl = async () =>
    mockResponse({
      generatedAt: "2026-01-01T00:00:00Z",
      totals: { establishments: 17000 },
      states: [
        { state: "TX", shops: 1200 },
        { state: "OH", shops: 1400 },
      ],
    });

  const res = await callTool(
    "get_defense_machining_benchmarks",
    { state: "oh" },
    { baseUrl: "https://example.test", fetchImpl },
  );
  const parsed = JSON.parse(res.content[0].text);
  assert.deepEqual(parsed.state_benchmark, { state: "OH", shops: 1400 });
});

test("HTTP error and unknown tool return isError tool result", async () => {
  const errRes = await callTool(
    "match_machine_shops",
    { brief: "test" },
    { baseUrl: "https://example.test", fetchImpl: async () => mockResponse("fail", 502) },
  );
  assert.equal(errRes.isError, true);

  const unknownRes = await callTool("does_not_exist", {});
  assert.equal(unknownRes.isError, true);
});


const BASE = "https://example.test";

/** fetch mock that records calls and answers from a list of [matcher, body, status]. */
function recorder(routes) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({
      url,
      method: init.method ?? "GET",
      headers: init.headers ?? {},
      body: init.body ? JSON.parse(init.body) : undefined,
    });
    for (const [needle, body, status] of routes) {
      if (url.includes(needle)) return mockResponse(body, status ?? 200);
    }
    return mockResponse({ error: "not mocked" }, 500);
  };
  return { calls, fetchImpl };
}

const text = (res) => JSON.parse(res.content[0].text);

test("every tool has a description, an object schema and read-only annotations", () => {
  for (const tool of TOOLS) {
    assert.ok(tool.description.length > 40, tool.name);
    assert.equal(tool.inputSchema.type, "object", tool.name);
    assert.equal(tool.annotations.readOnlyHint, true, tool.name);
    assert.equal(tool.annotations.destructiveHint, false, tool.name);
  }
  assert.equal(new Set(TOOLS.map((t) => t.name)).size, TOOLS.length);
  assert.ok(!TOOLS.some((t) => /rfq/i.test(t.name) && /send/i.test(t.name)));
});

test("initialize echoes a supported client protocol version and falls back to the newest", async () => {
  for (const v of SUPPORTED_PROTOCOL_VERSIONS) {
    const res = await handleRpcRequest({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: v },
    });
    assert.equal(res.result.protocolVersion, v);
  }
  const unknown = await handleRpcRequest({
    jsonrpc: "2.0",
    id: 2,
    method: "initialize",
    params: { protocolVersion: "1999-01-01" },
  });
  assert.equal(unknown.result.protocolVersion, PROTOCOL_VERSION);
});

test("versions agree across package.json, server.json and SERVER_INFO", () => {
  const root = path.resolve(__dirname, "..");
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const srv = JSON.parse(fs.readFileSync(path.join(root, "server.json"), "utf8"));
  assert.equal(pkg.version, SERVER_INFO.version);
  assert.equal(srv.version, SERVER_INFO.version);
  assert.equal(srv.packages[0].version, SERVER_INFO.version);
});

test("buildMatchBody keeps hard process keys structured and folds the rest of the spec into the brief", () => {
  const body = buildMatchBody({
    brief: "17-4 PH manifold block.",
    processes: ["5-axis", "4-axis horizontal milling", "Wire EDM", "turning"],
    certs: ["as9100"],
    material: "17-4 PH H1025",
    region: "OH",
    tolerance: "+/-0.0005 in",
    quantity: 25,
    part_size: "6 x 4 x 3 in",
    surface_finish: "32 Ra",
    special_processes: ["passivate per AMS 2700"],
    machine: "Mazak",
    industry: "aerospace",
    set_aside: "sdvosb",
    require_cage: true,
    limit: 3,
  });
  assert.deepEqual(body.processes, ["5_axis", "edm"]);
  assert.equal(
    body.brief,
    "17-4 PH manifold block. Processes: 4-axis horizontal milling, turning. Quantity: 25. Part size: 6 x 4 x 3 in. Surface finish: 32 Ra. Special processes: passivate per AMS 2700.",
  );
  assert.equal(body.material, "17-4 PH H1025");
  assert.equal(body.tolerance, "+/-0.0005 in");
  assert.equal(body.machine, "Mazak");
  assert.equal(body.industry, "aerospace");
  assert.equal(body.set_aside, "sdvosb");
  assert.equal(body.require_cage, true);
  assert.equal(body.limit, 3);
});

test("buildMatchBody caps the brief without losing the structured fields", () => {
  const body = buildMatchBody({ brief: "x".repeat(5000), quantity: "25 / 100" });
  assert.equal(body.brief.length, MAX_BRIEF_CHARS);
  assert.ok(body.brief.endsWith(". Quantity: 25 / 100."));
  assert.equal(body.processes, undefined);
  assert.equal(body.require_cage, undefined);
});

const RAW_MATCH = {
  pool_searched: 17493,
  returned: 2,
  applied_filters: {
    brief: "manifold",
    processes: ["5_axis"],
    certs: ["as9100"],
    soft_certs: ["as9100"],
    material: "",
    region: "OH",
    keywords: [],
  },
  top_shops: [
    {
      fit_score: 95,
      ai_fit_prob: 19,
      shop_name: "Name Match Manifolds",
      directory_url: "https://machineshop.directory/directory/shop/name-match",
      state: "OH",
      cage_code: null,
      federal_awards_usd: 0,
      federal_award_count: 0,
      publog_approved_niins: 0,
      rfq_email: null,
      has_rfq_email: false,
      min_tolerance: null,
      certs: ["ISO 9001"],
      processes: [],
      equipment: [],
      cert_expirations: {},
      capabilities: ["CNC Machining"],
      match_reasons: ["Direct shop match: Name Match Manifolds"],
    },
    {
      fit_score: 90,
      ai_fit_prob: 91,
      shop_name: "Real Fit Inc",
      directory_url: "https://machineshop.directory/directory/shop/real-fit",
      state: "PA",
      certs: ["AS9100", "ITAR"],
      processes: ["5-Axis CNC"],
      federal_award_count: 8,
      match_reasons: ["Lists AS9100, ITAR"],
    },
  ],
  vetting_questions: ["How do you hold the bore?"],
  _commercial_upgrade: "buy now",
};

test("match_machine_shops returns only known fields plus reasons and mismatches, with no sales line", async () => {
  const { calls, fetchImpl } = recorder([["/api/match", RAW_MATCH]]);
  const res = await callTool(
    "match_machine_shops",
    { brief: "manifold", processes: ["5_axis"], certs: ["as9100"], region: "OH" },
    { baseUrl: BASE, fetchImpl, apiKey: "" },
  );
  assert.equal(res.isError, undefined);
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].headers.Authorization, undefined);
  assert.match(calls[0].headers["User-Agent"], /^machineshop-mcp\/1\.1\.0$/);

  const out = text(res);
  assert.equal(out._commercial_upgrade, undefined);
  assert.equal(JSON.stringify(out).includes("buy now"), false);
  assert.deepEqual(out.vetting_questions, ["How do you hold the bore?"]);
  assert.equal(out.applied_filters.material, undefined);

  const [first, second] = out.top_shops;
  assert.deepEqual(Object.keys(first).sort(), [
    "ai_fit_prob",
    "capabilities",
    "certs",
    "directory_url",
    "fit_score",
    "has_rfq_email",
    "match_reasons",
    "mismatches",
    "shop_name",
    "state",
  ]);
  assert.deepEqual(first.mismatches, [
    "Does not list AS9100",
    "Does not list 5-axis",
  ]);
  assert.equal(first.fit_score, 95);
  assert.equal(first.ai_fit_prob, 19);
  assert.deepEqual(second.mismatches, ["Located in PA, not OH"]);
  assert.equal(second.federal_award_count, 8);
});

test("match_machine_shops verbose returns the API body untouched apart from attribution", async () => {
  const { fetchImpl } = recorder([["/api/match", RAW_MATCH]]);
  const out = text(
    await callTool(
      "match_machine_shops",
      { brief: "manifold", verbose: true },
      { baseUrl: BASE, fetchImpl, apiKey: "" },
    ),
  );
  assert.equal(out.top_shops[0].cage_code, null);
  assert.deepEqual(out.top_shops[0].equipment, []);
});

test("match_machine_shops rejects an empty brief without calling the API", async () => {
  const { calls, fetchImpl } = recorder([]);
  const res = await callTool("match_machine_shops", { brief: "  " }, { baseUrl: BASE, fetchImpl });
  assert.equal(res.isError, true);
  assert.equal(calls.length, 0);
});

test("the upgrade pointer appears only on a quota response", async () => {
  for (const status of [429, 402]) {
    const { fetchImpl } = recorder([["/api/match", { error: "Daily public matcher quota reached." }, status]]);
    const res = await callTool("match_machine_shops", { brief: "x" }, { baseUrl: BASE, fetchImpl, apiKey: "" });
    assert.equal(res.isError, true);
    assert.match(res.content[0].text, /machineshop\.directory\/data/);
    assert.match(res.content[0].text, /Daily public matcher quota reached/);
    assert.match(res.content[0].text, /MSD_API_KEY/);
  }
  const { fetchImpl } = recorder([["/api/match", { error: "boom" }, 500]]);
  const res = await callTool("match_machine_shops", { brief: "x" }, { baseUrl: BASE, fetchImpl, apiKey: "" });
  assert.equal(res.isError, true);
  assert.doesNotMatch(res.content[0].text, /machineshop\.directory\/data/);
  assert.match(res.content[0].text, /HTTP 500/);
});

test("an HTML error page is not echoed into the tool error", async () => {
  const { fetchImpl } = recorder([["/api/match", "<!DOCTYPE html><html>blocked</html>", 503]]);
  const res = await callTool("match_machine_shops", { brief: "x" }, { baseUrl: BASE, fetchImpl });
  assert.equal(res.content[0].text, "Shop match failed (HTTP 503).");
});

test("MSD_API_KEY is sent as a bearer token when set", async () => {
  const { calls, fetchImpl } = recorder([["/api/parts/lookup", { asOf: "2026-10-27", items: [] }]]);
  await callTool("lookup_part", { query: "123" }, { baseUrl: BASE, fetchImpl, apiKey: "msd_live_sk_test" });
  assert.equal(calls[0].headers.Authorization, "Bearer msd_live_sk_test");
});

test("check_rfq_readiness posts the brief and returns missing items and cost drivers", async () => {
  const { calls, fetchImpl } = recorder([
    [
      "/api/match/readiness",
      {
        ready: false,
        parsed: { material: "17-4 PH", quantity: null },
        missing: [{ key: "quantity", label: "Quantity", why: "Shops price by lot size." }],
        cost_drivers: [
          { feature: "+/-0.0005 bore", why: "Needs boring or grinding and CMM.", question: "Is +/-0.0005 needed?" },
        ],
      },
    ],
  ]);
  const res = await callTool("check_rfq_readiness", { brief: "  17-4 PH block  " }, { baseUrl: BASE, fetchImpl });
  assert.equal(calls[0].url, `${BASE}/api/match/readiness`);
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(calls[0].body, { brief: "17-4 PH block" });
  const out = text(res);
  assert.equal(out.ready, false);
  assert.equal(out.missing[0].key, "quantity");
  assert.equal(out.cost_drivers[0].question, "Is +/-0.0005 needed?");
  assert.deepEqual(out.parsed, { material: "17-4 PH" });
});

test("check_rfq_readiness keeps ready:true and says so plainly when the endpoint is not deployed", async () => {
  const ok = recorder([["/api/match/readiness", { ready: true, parsed: {}, missing: [], cost_drivers: [] }]]);
  assert.deepEqual(text(await callTool("check_rfq_readiness", { brief: "x" }, { baseUrl: BASE, fetchImpl: ok.fetchImpl })), {
    ready: true,
    missing: [],
    cost_drivers: [],
    parsed: {},
  });

  const missing = recorder([["/api/match/readiness", "<html>404</html>", 404]]);
  const res = await callTool("check_rfq_readiness", { brief: "x" }, { baseUrl: BASE, fetchImpl: missing.fetchImpl });
  assert.equal(res.isError, true);
  assert.match(res.content[0].text, /not available on MachineShop\.Directory yet/);

  const empty = await callTool("check_rfq_readiness", { brief: "" }, { baseUrl: BASE, fetchImpl: missing.fetchImpl });
  assert.equal(empty.isError, true);
});

const DTO_SHOP = {
  id: "sam-D4BTDJA4GLH9",
  slug: "techmetals-inc-dayton-oh",
  name: "TECHMETALS, INC.",
  city: "DAYTON",
  state: "OH",
  country: "USA",
  latitude: 39.7,
  longitude: -84.2,
  services: ["Grinding & Honing", "Plating", "Passivation", "Anodizing"],
  materials: [],
  certifications: ["AS9100 (self-reported)", "NADCAP (self-reported)"],
  certificationClaims: [{ key: "as9100", label: "AS9100", status: "self_reported", source: "supplier website" }],
  equipment: [],
  minorityOwned: false,
  samGovValidated: true,
  cageCode: "0UVV7",
  active: true,
};

test("search_certified_special_processes maps to the public shop search and compacts profiles", async () => {
  const { calls, fetchImpl } = recorder([
    ["/api/shops?", { shops: [DTO_SHOP], pagination: { total: 3 } }],
  ]);
  const res = await callTool(
    "search_certified_special_processes",
    { certification: "AS9100", process: "passivation", state: "oh", limit: 99 },
    { baseUrl: BASE, fetchImpl },
  );
  assert.equal(
    calls[0].url,
    `${BASE}/api/shops?limit=25&certification=as9100&search=passivation&state=OH`,
  );
  const out = text(res);
  assert.equal(out.total, 3);
  assert.equal(out.returned, 1);
  const shop = out.shops[0];
  assert.equal(shop.profile_url, `${BASE}/directory/shop/techmetals-inc-dayton-oh`);
  assert.equal(shop.certificationClaims[0].status, "self_reported");
  for (const dropped of ["latitude", "longitude", "country", "active", "materials", "equipment", "minorityOwned"]) {
    assert.equal(dropped in shop, false, dropped);
  }
  assert.equal(shop.samGovValidated, true);

  const none = await callTool("search_certified_special_processes", {}, { baseUrl: BASE, fetchImpl });
  assert.equal(none.isError, true);
});

test("get_shop_profile looks up by slug or CAGE and reports not-found without guessing", async () => {
  const found = recorder([["/api/shops?", { shops: [DTO_SHOP] }]]);
  const bySlug = text(
    await callTool("get_shop_profile", { slug: "techmetals-inc-dayton-oh" }, { baseUrl: BASE, fetchImpl: found.fetchImpl }),
  );
  assert.equal(found.calls[0].url, `${BASE}/api/shops?limit=1&slug=techmetals-inc-dayton-oh`);
  assert.equal(bySlug.found, true);
  assert.equal(bySlug.shop.cageCode, "0UVV7");

  await callTool("get_shop_profile", { cage: "0uvv7" }, { baseUrl: BASE, fetchImpl: found.fetchImpl });
  assert.equal(found.calls[1].url, `${BASE}/api/shops?limit=1&cage=0UVV7`);

  const empty = recorder([["/api/shops?", { shops: [] }]]);
  const miss = text(await callTool("get_shop_profile", { slug: "nope" }, { baseUrl: BASE, fetchImpl: empty.fetchImpl }));
  assert.equal(miss.found, false);
  assert.match(miss.note, /not evidence/);

  assert.equal((await callTool("get_shop_profile", {}, { baseUrl: BASE, fetchImpl: empty.fetchImpl })).isError, true);
  assert.equal((await callTool("get_shop_profile", { cage: "TOO-LONG" }, { baseUrl: BASE, fetchImpl: empty.fetchImpl })).isError, true);
});

test("find_similar_shops derives filters from the reference shop and drops the shop itself", async () => {
  const other = { ...DTO_SHOP, id: "u-2", slug: "other-shop-oh", name: "Other Shop", matchReasons: ["Same state"] };
  const { calls, fetchImpl } = recorder([
    ["/api/shops/similar", { shops: [DTO_SHOP, other, { ...other, slug: "third-oh" }] }],
    ["/api/shops?", { shops: [DTO_SHOP] }],
  ]);
  const out = text(
    await callTool("find_similar_shops", { slug: "techmetals-inc-dayton-oh", limit: 1 }, { baseUrl: BASE, fetchImpl }),
  );
  const url = new URL(calls[1].url);
  assert.equal(url.pathname, "/api/shops/similar");
  assert.equal(url.searchParams.get("shopId"), "sam-D4BTDJA4GLH9");
  assert.equal(url.searchParams.get("state"), "OH");
  assert.equal(url.searchParams.get("certifications"), "AS9100,NADCAP");
  assert.equal(url.searchParams.get("services"), "Grinding & Honing,Plating,Passivation");
  assert.equal(url.searchParams.get("limit"), "2");
  assert.equal(out.returned, 1);
  assert.equal(out.shops[0].slug, "other-shop-oh");
  assert.deepEqual(out.shops[0].matchReasons, ["Same state"]);
  assert.deepEqual(out.filters_used.certifications, ["AS9100", "NADCAP"]);
});

test("find_similar_shops honours overrides, nationwide, and an unknown slug", async () => {
  const { calls, fetchImpl } = recorder([
    ["/api/shops/similar", { shops: [] }],
    ["/api/shops?", { shops: [DTO_SHOP] }],
  ]);
  await callTool(
    "find_similar_shops",
    { slug: "techmetals-inc-dayton-oh", state: "any", certifications: ["ITAR"], services: ["Plating"] },
    { baseUrl: BASE, fetchImpl },
  );
  const url = new URL(calls[1].url);
  assert.equal(url.searchParams.get("state"), null);
  assert.equal(url.searchParams.get("certifications"), "ITAR");
  assert.equal(url.searchParams.get("services"), "Plating");

  const none = recorder([["/api/shops?", { shops: [] }]]);
  const res = await callTool("find_similar_shops", { slug: "ghost" }, { baseUrl: BASE, fetchImpl: none.fetchImpl });
  assert.equal(res.isError, true);
  assert.equal(none.calls.length, 1);
});

test("avl_xray_cluster posts the list and enforces the size limit locally", async () => {
  const { calls, fetchImpl } = recorder([
    [
      "/api/avl/analyze",
      {
        summary: { uploadedCount: 2, matchedCount: 1, rebrandAlerts: 0 },
        clusters: [],
        vendors: [
          { inputName: "Shop A", matched: true, shop: DTO_SHOP, backupTwins: [{ shop: DTO_SHOP, similarity: 0.8 }] },
          { inputName: "Shop B", matched: false, shop: null, backupTwins: [] },
        ],
        upgrade_note: "x",
      },
    ],
  ]);
  const out = text(await callTool("avl_xray_cluster", { input: "Shop A, OH\nShop B, TX" }, { baseUrl: BASE, fetchImpl }));
  assert.equal(calls[0].url, `${BASE}/api/avl/analyze`);
  assert.deepEqual(calls[0].body, { input: "Shop A, OH\nShop B, TX" });
  assert.equal(out.summary.uploadedCount, 2);
  assert.equal(out.summary.rebrandAlerts, 0);
  assert.equal(out.upgrade_note, undefined);
  assert.deepEqual(out.vendors[1], { inputName: "Shop B", matched: false });
  const card = out.vendors[0].shop;
  assert.deepEqual(Object.keys(card).sort(), [
    "cage_code",
    "certifications",
    "city",
    "name",
    "profile_url",
    "services",
    "slug",
    "state",
  ]);
  assert.equal(out.vendors[0].backupTwins[0].similarity, 0.8);
  assert.equal(out.vendors[0].backupTwins[0].shop.slug, "techmetals-inc-dayton-oh");

  const big = await callTool("avl_xray_cluster", { input: "x".repeat(20000) }, { baseUrl: BASE, fetchImpl });
  assert.equal(big.isError, true);
  const blank = await callTool("avl_xray_cluster", { input: " " }, { baseUrl: BASE, fetchImpl });
  assert.equal(blank.isError, true);
  assert.equal(calls.length, 1);
});

test("lookup_part reports found, snapshot date, and a not-loaded catalog distinctly", async () => {
  const hit = recorder([
    ["/api/parts/lookup", { query: "1560-00-562-2161", kind: "nsn", asOf: "2026-10-27", outOfScope: false, items: [{ nsn: "1560-00-562-2161", itemName: "LEADING EDGE,AIRCRAFT", references: [{ cageCode: "15090", directoryShop: null }] }] }],
  ]);
  const out = text(await callTool("lookup_part", { query: " 1560-00-562-2161 " }, { baseUrl: BASE, fetchImpl: hit.fetchImpl }));
  assert.equal(hit.calls[0].url, `${BASE}/api/parts/lookup?q=1560-00-562-2161`);
  assert.equal(out.found, true);
  assert.equal(out.catalog_snapshot_date, "2026-10-27");
  assert.equal(out.items[0].itemName, "LEADING EDGE,AIRCRAFT");
  assert.equal(out.outOfScope, false);

  const miss = recorder([["/api/parts/lookup", { query: "x", asOf: "2026-10-27", items: [] }]]);
  assert.equal(text(await callTool("lookup_part", { query: "x" }, { baseUrl: BASE, fetchImpl: miss.fetchImpl })).found, false);

  const down = recorder([["/api/parts/lookup", { error: "Part catalog not loaded yet." }, 503]]);
  const res = await callTool("lookup_part", { query: "x" }, { baseUrl: BASE, fetchImpl: down.fetchImpl });
  assert.equal(res.isError, true);
  assert.match(res.content[0].text, /not a 'no match'/);

  assert.equal((await callTool("lookup_part", {}, { baseUrl: BASE, fetchImpl: down.fetchImpl })).isError, true);
});

test("hub lookups drop the API's sales note from successful results", async () => {
  const { fetchImpl } = recorder([["/api/public/hub-summary", { returned: 1, shops: [{ name: "A", stated_tolerance: null }], upgrade_note: "Public API returns up to 10" }]]);
  const out = text(await callTool("lookup_dla_approved_sources", { fsc: "5340" }, { baseUrl: BASE, fetchImpl }));
  assert.deepEqual(out, { returned: 1, shops: [{ name: "A" }] });
});

test("prune keeps zero and false unless told otherwise; shopMismatches needs no filters", () => {
  assert.deepEqual(prune({ a: 0, b: false, c: null, d: "", e: [], f: {}, g: [null, { h: "" }] }), { a: 0, b: false });
  assert.deepEqual(prune({ a: 0, b: false }, { dropFalse: true }), { a: 0 });
  assert.deepEqual(shopMismatches({ certs: [] }), []);
  assert.deepEqual(trimMatchPayload({ matches: [{ name: "A", x: null }] }), { matches: [{ name: "A" }] });
});

function stdioSession(messages, expected, timeoutMs = 5000) {
  const child = spawn(process.execPath, [BIN], {
    stdio: ["pipe", "pipe", "pipe"],
    // Point at a closed local port so a stray call can never reach the live site.
    env: { ...process.env, MSD_BASE_URL: "http://127.0.0.1:9", MSD_API_KEY: "" },
  });
  const lines = [];
  let buf = "";
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      child.kill();
      reject(new Error(`timeout after ${lines.length} lines`));
    }, timeoutMs);
    child.stdout.on("data", (d) => {
      buf += d.toString("utf8");
      const parts = buf.split("\n");
      buf = parts.pop() ?? "";
      for (const p of parts) {
        if (p.trim()) lines.push(JSON.parse(p));
      }
      if (lines.length >= expected) {
        clearTimeout(t);
        child.kill();
        resolve(lines);
      }
    });
    for (const m of messages) {
      child.stdin.write((typeof m === "string" ? m : JSON.stringify(m)) + "\n");
    }
  });
}

test("stdio bin responds to initialize and handles invalid JSON gracefully", async () => {
  const lines = await stdioSession(
    ["not-json", { jsonrpc: "2.0", id: 9, method: "initialize" }],
    2,
  );
  assert.equal(lines[0].error.code, -32700);
  assert.equal(lines[1].id, 9);
  assert.equal(lines[1].result.serverInfo.name, "machineshop-mcp");
});

test("stdio smoke: initialize -> initialized -> tools/list -> tools/call", async () => {
  const lines = await stdioSession(
    [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "smoke", version: "0" },
        },
      },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      // Validation-only call: answers without touching the network.
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "get_shop_profile", arguments: {} },
      },
    ],
    3,
  );
  const byId = Object.fromEntries(lines.map((l) => [l.id, l]));
  assert.equal(byId[1].result.protocolVersion, "2025-06-18");
  assert.equal(byId[1].result.serverInfo.version, SERVER_INFO.version);
  assert.equal(byId[2].result.tools.length, 10);
  assert.equal(byId[3].result.isError, true);
  assert.match(byId[3].result.content[0].text, /slug or a CAGE code/);
});
