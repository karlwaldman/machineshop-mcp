#!/usr/bin/env node
import readline from "node:readline";
import { handleRpcRequest } from "../src/server.mjs";

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      }) + "\n",
    );
    return;
  }

  const res = await handleRpcRequest(req);
  if (res) {
    process.stdout.write(JSON.stringify(res) + "\n");
  }
});
