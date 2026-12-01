const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { findCodexSessionId, parseRolloutName, rememberCodexSessionId } = require("../electron/features/sessions/codex-session-id.cjs");

const threadId = "019c9c21-2a46-77c0-87d8-7cf3716a28e6";
const otherThreadId = "019c9c21-2a46-77c0-87d8-7cf3716a28e7";

function createCodexHome(t) {
  const codexHome = fs.mkdtempSync(path.join(os.tmpdir(), "cimline-codex-session-test-"));
  t.after(() => fs.rmSync(codexHome, { recursive: true, force: true }));
  return codexHome;
}

function writeRollout(codexHome, filenameTimestamp, id, cwd, options = {}) {
  const date = new Date(filenameTimestamp);
  const folder = path.join(
    codexHome,
    "sessions",
    String(date.getUTCFullYear()).padStart(4, "0"),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  );
  fs.mkdirSync(folder, { recursive: true });
  const filenameTime = date.toISOString().slice(0, 19).replace(/:/g, "-");
  const filename = `rollout-${filenameTime}-${id}.jsonl`;
  const metadataTimestamp = options.metadataTimestamp || filenameTimestamp;
  const payload = { id, cwd, timestamp: metadataTimestamp };
  if (options.parentThreadId) payload.parent_thread_id = options.parentThreadId;
  const metadata = { timestamp: metadataTimestamp, type: "session_meta", payload };
  fs.writeFileSync(path.join(folder, filename), JSON.stringify(metadata) + "\n", "utf8");
}

test("finds the exact Codex session by its creation time and working folder", (t) => {
  const codexHome = createCodexHome(t);
  const cwd = path.join(os.tmpdir(), "cimline-project");
  const createdAt = "2026-12-02T10:30:00.500Z";
  writeRollout(codexHome, "2026-12-02T10:30:01.000Z", threadId, cwd);

  assert.equal(findCodexSessionId({ cli: "codex", cwd, createdAt }, { codexHome }), threadId);
});

test("matches the recorded metadata timestamp even when the rollout filename uses a different timezone basis", (t) => {
  const codexHome = createCodexHome(t);
  const cwd = path.join(os.tmpdir(), "cimline-project");
  const createdAt = "2026-12-02T10:30:00.000Z";
  writeRollout(codexHome, "2026-12-02T19:30:00.000Z", threadId, cwd, { metadataTimestamp: createdAt });

  assert.equal(findCodexSessionId({ cli: "codex", cwd, createdAt }, { codexHome }), threadId);
});

test("does not match a rollout from another working folder or time", (t) => {
  const codexHome = createCodexHome(t);
  const createdAt = "2026-12-02T10:30:00.000Z";
  writeRollout(codexHome, "2026-12-02T10:30:01.000Z", threadId, path.join(os.tmpdir(), "other-project"));
  writeRollout(codexHome, "2026-12-02T10:10:00.000Z", otherThreadId, path.join(os.tmpdir(), "cimline-project"));

  assert.equal(findCodexSessionId({ cli: "codex", cwd: path.join(os.tmpdir(), "cimline-project"), createdAt }, { codexHome }), "");
});

test("leaves the resume picker available when two rollout matches are equally plausible", (t) => {
  const codexHome = createCodexHome(t);
  const cwd = path.join(os.tmpdir(), "cimline-project");
  const createdAt = "2026-12-02T10:30:00.000Z";
  writeRollout(codexHome, "2026-12-02T10:30:01.000Z", threadId, cwd);
  writeRollout(codexHome, "2026-12-02T10:30:02.000Z", otherThreadId, cwd);

  assert.equal(findCodexSessionId({ cli: "codex", cwd, createdAt }, { codexHome }), "");
});

test("does not select a child-agent thread as the session for a history entry", (t) => {
  const codexHome = createCodexHome(t);
  const cwd = path.join(os.tmpdir(), "cimline-project");
  const createdAt = "2026-12-02T10:30:00.000Z";
  writeRollout(codexHome, createdAt, threadId, cwd, { parentThreadId: otherThreadId });

  assert.equal(findCodexSessionId({ cli: "codex", cwd, createdAt }, { codexHome }), "");
});

test("parses Codex rollout filenames and rejects other files", () => {
  assert.deepEqual(parseRolloutName(`rollout-2026-12-02T10-30-01-${threadId}.jsonl`), {
    id: threadId,
    timestamp: Date.parse("2026-12-02T10:30:01Z"),
  });
  assert.equal(parseRolloutName("not-a-rollout.jsonl"), null);
});

test("keeps the first Codex thread ID when a later auxiliary notification differs", () => {
  const session = { cliSessionId: "", cliSessionIdAmbiguous: false };

  assert.equal(rememberCodexSessionId(session, threadId), true);
  assert.equal(rememberCodexSessionId(session, otherThreadId), false);
  assert.equal(session.cliSessionId, threadId);
  assert.equal(session.cliSessionIdAmbiguous, false);
});
