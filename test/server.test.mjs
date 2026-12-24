import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  PROTOCOL_VERSION,
  SERVER_INFO,
  TOOLS,
  callTool,
  handleRpcRequest,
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

test("stdio bin responds to initialize and handles invalid JSON gracefully", async () => {
  const child = spawn(process.execPath, [BIN], { stdio: ["pipe", "pipe", "pipe"] });
  const lines = [];
  let buf = "";

  const waitLines = (n) =>
    new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("timeout")), 4000);
      child.stdout.on("data", (d) => {
        buf += d.toString("utf8");
        const parts = buf.split("\n");
        buf = parts.pop() ?? "";
        for (const p of parts) {
          if (p.trim()) lines.push(JSON.parse(p));
        }
        if (lines.length >= n) {
          clearTimeout(t);
          resolve();
        }
      });
    });

  try {
    child.stdin.write("not-json\n");
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 9, method: "initialize" }) + "\n");
    await waitLines(2);
    assert.equal(lines[0].error.code, -32700);
    assert.equal(lines[1].id, 9);
    assert.equal(lines[1].result.serverInfo.name, "machineshop-mcp");
  } finally {
    child.kill();
  }
});
