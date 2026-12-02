const http = require("node:http");

const REQUEST_TIMEOUT_MS = 1500;
const MAX_BODY_BYTES = 8 * 1024;
const EVENT_NAMES = new Set(["idle", "running", "completed", "approval"]);
const CLI_SESSION_ID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function readSessionId(payloadText, expectedEvent) {
  try {
    const payload = JSON.parse(payloadText);
    if (expectedEvent && payload?.hook_event_name !== expectedEvent) return null;
    const cliSessionId = payload?.session_id;
    if (typeof cliSessionId !== "string" || !CLI_SESSION_ID_PATTERN.test(cliSessionId)) return null;
    return cliSessionId;
  } catch {
    return null;
  }
}

async function readHookInput() {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    if (bytes <= MAX_BODY_BYTES) chunks.push(chunk);
  }
  if (bytes > MAX_BODY_BYTES) return null;
  return Buffer.concat(chunks, bytes).toString("utf8");
}

function isSessionStart(args) {
  return args[0] === "codex-session-start" || (args[0] === "claude" && args[1] === "session-start");
}

function parseHookEvent(args) {
  if (!Array.isArray(args) || args.length === 0) return null;
  const source = args[0];
  if (source === "claude") {
    const event = args[1];
    return EVENT_NAMES.has(event) ? { event, cliSessionId: null } : null;
  }
  if (source !== "codex") return null;
  const payloadText = args[args.length - 1];
  if (typeof payloadText !== "string") return null;
  if (!payloadText.trimStart().startsWith("{")) return null;
  try {
    const payload = JSON.parse(payloadText);
    if (!payload || typeof payload !== "object" || Array.isArray(payload) || payload.type !== "agent-turn-complete") return null;
    const cliSessionId = typeof payload["thread-id"] === "string" && CLI_SESSION_ID_PATTERN.test(payload["thread-id"])
      ? payload["thread-id"]
      : null;
    return { event: "completed", cliSessionId };
  } catch {
    return null;
  }
}

function getEvent(args) {
  return parseHookEvent(args)?.event || null;
}

function getLocalNotifyAddress(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.username || url.password || url.search || url.hash || url.pathname !== "/notify") return null;
    const port = Number(url.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    return { hostname: "127.0.0.1", port, path: "/notify" };
  } catch {
    return null;
  }
}

function makePayload(environment, event, cliSessionId = null) {
  const sessionId = environment.CIMLINE_SESSION_ID;
  const token = environment.CIMLINE_NOTIFY_TOKEN;
  if (typeof sessionId !== "string" || !sessionId || sessionId.length > 160 || typeof token !== "string" || !token || token.length > 256) return null;
  const hasCliSessionId = typeof cliSessionId === "string" && CLI_SESSION_ID_PATTERN.test(cliSessionId);
  if (!EVENT_NAMES.has(event) && !(event === "session-start" && hasCliSessionId)) return null;
  const payload = { token, event, sessionId };
  if (hasCliSessionId) payload.cliSessionId = cliSessionId;
  return payload;
}

function postNotify(address, payload) {
  return new Promise((resolve) => {
    let settled = false;
    let timeout = null;
    let request = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      resolve();
    };
    try {
      const body = Buffer.from(JSON.stringify(payload), "utf8");
      if (body.byteLength > MAX_BODY_BYTES) return finish();
      request = http.request({
        ...address,
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": String(body.byteLength),
          connection: "close",
        },
      }, (response) => {
        response.resume();
        response.once("end", finish);
      });
      request.once("error", finish);
      timeout = setTimeout(() => {
        try { request.destroy(); } catch {}
        finish();
      }, REQUEST_TIMEOUT_MS);
      request.end(body);
    } catch {
      try { request?.destroy(); } catch {}
      finish();
    }
  });
}

async function run(environment = process.env, args = process.argv.slice(2)) {
  const sessionStart = isSessionStart(args);
  let hookEvent = sessionStart ? null : parseHookEvent(args);
  if (sessionStart || args[0] === "claude") {
    const input = await readHookInput().catch(() => null);
    const cliSessionId = readSessionId(input, sessionStart ? "SessionStart" : null);
    if (sessionStart && cliSessionId) hookEvent = { event: "session-start", cliSessionId };
    else if (hookEvent && cliSessionId) hookEvent.cliSessionId = cliSessionId;
  }
  if (!hookEvent) return;
  const address = getLocalNotifyAddress(environment.CIMLINE_NOTIFY_URL);
  const payload = makePayload(environment, hookEvent.event, hookEvent.cliSessionId);
  if (!address || !payload) return;
  await postNotify(address, payload);
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const deadline = setTimeout(() => process.exit(0), REQUEST_TIMEOUT_MS);
  run(process.env, args).catch(() => {}).finally(() => {
    clearTimeout(deadline);
    process.exit(0);
  });
}

module.exports = { getEvent, getLocalNotifyAddress, makePayload, parseHookEvent, postNotify, run };
