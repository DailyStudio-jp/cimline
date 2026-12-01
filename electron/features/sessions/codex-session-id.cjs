const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const SESSION_ID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ROLLOUT_NAME_PATTERN = /^rollout-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-([0-9a-f-]{36})(?:_[0-9a-f-]{36})?\.jsonl$/i;
const MAX_START_DELTA_MS = 5 * 60 * 1000;
const MAX_META_LINE_BYTES = 256 * 1024;
const MAX_CANDIDATE_FILES = 500;

function normalizeCwd(value) {
  if (typeof value !== "string" || !value.trim() || !path.isAbsolute(value)) return "";
  const normalized = path.resolve(value).replace(/[\\/]+$/, "");
  return process.platform === "win32" ? normalized.toLocaleLowerCase() : normalized;
}

function parseRolloutName(fileName) {
  const match = ROLLOUT_NAME_PATTERN.exec(fileName);
  if (!match || !SESSION_ID_PATTERN.test(match[5])) return null;
  const timestamp = Date.parse(`${match[1]}T${match[2]}:${match[3]}:${match[4]}Z`);
  if (!Number.isFinite(timestamp)) return null;
  return { id: match[5], timestamp };
}

function rememberCodexSessionId(session, candidateId) {
  if (!session || typeof candidateId !== "string" || !SESSION_ID_PATTERN.test(candidateId)) return false;
  if (SESSION_ID_PATTERN.test(session.cliSessionId || "")) return session.cliSessionId.toLowerCase() === candidateId.toLowerCase();
  session.cliSessionId = candidateId;
  session.cliSessionIdAmbiguous = false;
  return true;
}

function readFirstJsonLine(filePath) {
  let descriptor;
  try {
    descriptor = fs.openSync(filePath, "r");
    const chunks = [];
    let totalBytes = 0;
    while (totalBytes < MAX_META_LINE_BYTES) {
      const chunk = Buffer.allocUnsafe(Math.min(16 * 1024, MAX_META_LINE_BYTES - totalBytes));
      const bytesRead = fs.readSync(descriptor, chunk, 0, chunk.length, totalBytes);
      if (bytesRead === 0) break;
      const data = chunk.subarray(0, bytesRead);
      const newlineIndex = data.indexOf(0x0a);
      if (newlineIndex >= 0) {
        chunks.push(data.subarray(0, newlineIndex));
        return JSON.parse(Buffer.concat(chunks).toString("utf8"));
      }
      chunks.push(data);
      totalBytes += bytesRead;
    }
    if (totalBytes >= MAX_META_LINE_BYTES) return null;
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  } finally {
    if (descriptor !== undefined) {
      try { fs.closeSync(descriptor); } catch {}
    }
  }
}

function getCandidateDayDirectories(sessionsDirectory, timestamp) {
  const directories = [];
  for (const dayOffset of [-1, 0, 1]) {
    const date = new Date(timestamp + dayOffset * 24 * 60 * 60 * 1000);
    directories.push(path.join(
      sessionsDirectory,
      String(date.getUTCFullYear()).padStart(4, "0"),
      String(date.getUTCMonth() + 1).padStart(2, "0"),
      String(date.getUTCDate()).padStart(2, "0"),
    ));
  }
  return directories;
}

function findCodexSessionId(session, options = {}) {
  if (!session || session.cli !== "codex") return "";
  const createdAt = Date.parse(session.createdAt);
  const sessionCwd = normalizeCwd(session.cwd);
  if (!Number.isFinite(createdAt) || !sessionCwd) return "";

  const codexHome = typeof options.codexHome === "string" && options.codexHome.trim()
    ? options.codexHome
    : process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
  const sessionsDirectory = path.join(codexHome, "sessions");
  const candidates = new Map();
  let scannedFiles = 0;

  for (const dayDirectory of getCandidateDayDirectories(sessionsDirectory, createdAt)) {
    let entries;
    try { entries = fs.readdirSync(dayDirectory, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".jsonl")) continue;
      const rollout = parseRolloutName(entry.name);
      if (!rollout) continue;
      if (++scannedFiles > MAX_CANDIDATE_FILES) break;

      const metadata = readFirstJsonLine(path.join(dayDirectory, entry.name));
      if (metadata?.type !== "session_meta" || !metadata.payload || typeof metadata.payload !== "object") continue;
      if (!SESSION_ID_PATTERN.test(metadata.payload.id || "") || metadata.payload.id.toLowerCase() !== rollout.id.toLowerCase()) continue;
      if (normalizeCwd(metadata.payload.cwd) !== sessionCwd) continue;
      if (typeof metadata.payload.parent_thread_id === "string" && metadata.payload.parent_thread_id) continue;
      const metadataTimestamp = Date.parse(metadata.payload.timestamp || metadata.timestamp || "");
      if (!Number.isFinite(metadataTimestamp)) continue;
      const delta = Math.abs(metadataTimestamp - createdAt);
      if (delta > MAX_START_DELTA_MS) continue;

      const current = candidates.get(rollout.id.toLowerCase());
      if (!current || delta < current.delta) candidates.set(rollout.id.toLowerCase(), { id: metadata.payload.id, delta });
    }
    if (scannedFiles > MAX_CANDIDATE_FILES) break;
  }

  const matches = [...candidates.values()].sort((left, right) => left.delta - right.delta);
  if (matches.length === 0) return "";
  if (matches.length > 1 && matches[1].delta - matches[0].delta < 5000) return "";
  return matches[0].id;
}

module.exports = { findCodexSessionId, parseRolloutName, readFirstJsonLine, rememberCodexSessionId };
