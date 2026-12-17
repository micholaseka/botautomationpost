import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

export const DEFAULT_ALARM_FILENAME = "erbj-sirene-boa-207574.mp3";
export const MAX_ALARM_BYTES = 25 * 1024 * 1024;

const AUDIO_MIME_TYPES = {
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".flac": "audio/flac",
  ".webm": "audio/webm",
};

const CUSTOM_ALARM_PATTERN = /^alarm-song\.[a-z0-9]+$/i;

function audioSignatureMatches(extension, header) {
  if (!header || header.length < 4) return false;
  const ascii = (start, end) => header.subarray(start, end).toString("ascii");
  switch (extension) {
    case ".mp3":
      return (
        ascii(0, 3) === "ID3" ||
        (header[0] === 0xff && (header[1] & 0xe0) === 0xe0)
      );
    case ".wav":
      return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE";
    case ".ogg":
      return ascii(0, 4) === "OggS";
    case ".m4a":
      return ascii(4, 8) === "ftyp";
    case ".aac":
      return (
        ascii(4, 8) === "ftyp" ||
        (header[0] === 0xff && (header[1] & 0xf0) === 0xf0)
      );
    case ".flac":
      return ascii(0, 4) === "fLaC";
    case ".webm":
      return (
        header[0] === 0x1a &&
        header[1] === 0x45 &&
        header[2] === 0xdf &&
        header[3] === 0xa3
      );
    default:
      return false;
  }
}

export function alarmMimeTypeFor(filePath) {
  const extension = path.extname(String(filePath || "")).toLowerCase();
  return AUDIO_MIME_TYPES[extension] || "";
}

export async function validateAlarmFile(filePath) {
  if (typeof filePath !== "string" || !filePath.trim()) {
    throw new Error("Path lagu alarm tidak valid.");
  }
  const resolvedPath = path.resolve(filePath);
  const extension = path.extname(resolvedPath).toLowerCase();
  const mimeType = AUDIO_MIME_TYPES[extension];
  if (!mimeType) {
    throw new Error(
      "Format lagu alarm harus MP3, WAV, OGG, M4A, AAC, FLAC, atau WEBM.",
    );
  }

  let stat;
  try {
    stat = await fsp.stat(resolvedPath);
    if (!stat.isFile()) throw new Error("not-file");
    await fsp.access(resolvedPath, fs.constants.R_OK);
  } catch {
    throw new Error("File lagu alarm tidak ditemukan atau tidak dapat dibaca.");
  }
  if (stat.size <= 0) {
    throw new Error("File lagu alarm kosong dan tidak dapat digunakan.");
  }
  if (stat.size > MAX_ALARM_BYTES) {
    throw new Error("Ukuran lagu alarm maksimal 25 MB.");
  }

  const header = Buffer.alloc(16);
  let bytesRead = 0;
  let handle = null;
  try {
    handle = await fsp.open(resolvedPath, "r");
    ({ bytesRead } = await handle.read(header, 0, header.length, 0));
  } catch {
    throw new Error("File lagu alarm tidak ditemukan atau tidak dapat dibaca.");
  } finally {
    await handle?.close().catch(() => {});
  }
  if (!audioSignatureMatches(extension, header.subarray(0, bytesRead))) {
    throw new Error("Isi file tidak cocok dengan format lagu alarm.");
  }

  return {
    path: resolvedPath,
    extension,
    mimeType,
    size: stat.size,
  };
}

export async function saveCustomAlarm(sourcePath, destinationDirectory) {
  const info = await validateAlarmFile(sourcePath);
  await fsp.mkdir(destinationDirectory, { recursive: true });
  const destination = path.join(
    destinationDirectory,
    `alarm-song${info.extension}`,
  );
  const temporary = `${destination}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fsp.copyFile(info.path, temporary);
    await fsp.rm(destination, { force: true });
    await fsp.rename(temporary, destination);
  } catch (err) {
    await fsp.rm(temporary, { force: true }).catch(() => {});
    throw new Error(
      `Lagu alarm gagal disimpan: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  for (const entry of await fsp.readdir(destinationDirectory)) {
    if (!CUSTOM_ALARM_PATTERN.test(entry)) continue;
    if (entry === path.basename(destination)) continue;
    await fsp
      .rm(path.join(destinationDirectory, entry), { force: true })
      .catch(() => {});
  }

  return {
    path: destination,
    name: path.basename(info.path),
    mimeType: info.mimeType,
    custom: true,
  };
}

export async function clearCustomAlarm(destinationDirectory) {
  let entries = [];
  try {
    entries = await fsp.readdir(destinationDirectory);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!CUSTOM_ALARM_PATTERN.test(entry)) continue;
    await fsp
      .rm(path.join(destinationDirectory, entry), { force: true })
      .catch(() => {});
  }
}

export async function readAlarmFile(filePath) {
  const info = await validateAlarmFile(filePath);
  const bytes = await fsp.readFile(info.path);
  return {
    bytes,
    mimeType: info.mimeType,
    name: path.basename(info.path),
  };
}

export function resolveAlarmPath({
  customPath = "",
  customName = "",
  defaultPath,
} = {}) {
  if (
    customPath &&
    alarmMimeTypeFor(customPath) &&
    fs.existsSync(customPath)
  ) {
    return {
      path: customPath,
      name: customName || path.basename(customPath),
      custom: true,
    };
  }
  return {
    path: defaultPath,
    name: path.basename(defaultPath),
    custom: false,
  };
}
