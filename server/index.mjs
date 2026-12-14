import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');

const DEFAULT_PORT = Number(process.env.PORT || 3001);
const DEFAULT_HOST = process.env.HOST || '0.0.0.0';
const DEFAULT_DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'toujuan.sqlite');

const MAX_SUBJECT_ISLANDS = 15;
const MAX_JSON_BODY_BYTES = 26 * 1024 * 1024; // 26MB to accommodate 20MB base64 PDF + wrapper
const ACCENT_TOKENS = ['cinnabar', 'mineral-cyan', 'pine-jade', 'gold-radiant'];

const ISLAND_SLOTS = [
  { x: 50, y: 46 },
  { x: 24, y: 36 },
  { x: 76, y: 35 },
  { x: 33, y: 69 },
  { x: 68, y: 68 },
  { x: 14, y: 62 },
  { x: 86, y: 60 },
  { x: 38, y: 21 },
  { x: 63, y: 21 },
  { x: 50, y: 78 },
  { x: 16, y: 22 },
  { x: 84, y: 21 },
  { x: 22, y: 81 },
  { x: 78, y: 81 },
  { x: 50, y: 18 },
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function createBlankMindMap() {
  return {
    nodes: [
      {
        id: 'node-root',
        text: '請輸入文本',
        x: 0,
        y: 0,
        parentId: null,
        direction: null,
        fontSize: 24,
        textColor: '#1E1D1B',
        isRoot: true,
      },
    ],
    relations: [],
    images: [],
    strokes: [],
  };
}

function createStarterAlgoMindMap() {
  return {
    nodes: [
      {
        id: 'root-algo',
        text: '資料結構與演算法',
        x: 0,
        y: 0,
        parentId: null,
        direction: null,
        fontSize: 26,
        textColor: '#1E1D1B',
        isRoot: true,
      },
      {
        id: 'n-right-1',
        text: '圖論最短路徑',
        x: 270,
        y: -95,
        parentId: 'root-algo',
        direction: 'right',
        fontSize: 18,
        textColor: '#346273',
      },
      {
        id: 'n-right-2',
        text: '動態規劃狀態轉移',
        x: 270,
        y: 95,
        parentId: 'root-algo',
        direction: 'right',
        fontSize: 18,
        textColor: '#B33A2B',
      },
      {
        id: 'n-left-1',
        text: '平衡二元搜尋樹',
        x: -270,
        y: -85,
        parentId: 'root-algo',
        direction: 'left',
        fontSize: 18,
        textColor: '#3B6B52',
      },
      {
        id: 'n-left-2',
        text: '雜湊表碰撞處理',
        x: -270,
        y: 85,
        parentId: 'root-algo',
        direction: 'left',
        fontSize: 18,
        textColor: '#8C5332',
      },
      {
        id: 'n-top-1',
        text: '時間複雜度漸近分析',
        x: 0,
        y: -175,
        parentId: 'root-algo',
        direction: 'top',
        fontSize: 18,
        textColor: '#1E1D1B',
      },
    ],
    relations: [
      {
        id: 'rel-1',
        sourceId: 'n-right-1',
        targetId: 'n-right-2',
        label: '鬆弛遞迴皆屬最優子結構',
        curveOffset: -115,
        color: '#B33A2B',
      },
    ],
    images: [],
    strokes: [],
  };
}

function generateInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password, salt, expectedHex) {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signSessionToken(secret, userId) {
  const nonce = crypto.randomBytes(20).toString('hex');
  const payload = `${userId}.${nonce}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifySignedTokenFormat(secret, token) {
  if (typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [userId, nonce, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${userId}.${nonce}`)
    .digest('hex');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function initDatabase(dbPath) {
  const parentDir = path.dirname(dbPath);
  fs.mkdirSync(parentDir, { recursive: true });
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS server_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      display_name TEXT NOT NULL,
      seal_char TEXT NOT NULL,
      accent_token TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS groups (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      seal_text TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS group_members (
      group_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      joined_at INTEGER NOT NULL,
      PRIMARY KEY (group_id, user_id),
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL,
      name TEXT NOT NULL,
      variant_index INTEGER NOT NULL,
      pos_x REAL NOT NULL,
      pos_y REAL NOT NULL,
      mind_map_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_group_members_user ON group_members(user_id);
    CREATE INDEX IF NOT EXISTS idx_subjects_group ON subjects(group_id);
  `);

  // Ensure persistent HMAC secret for bearer tokens across restarts
  let hmacSecret = process.env.SESSION_SECRET || '';
  if (!hmacSecret) {
    const existing = db
      .prepare('SELECT value FROM server_meta WHERE key = ?')
      .get('hmac_secret');
    if (existing && typeof existing.value === 'string') {
      hmacSecret = existing.value;
    } else {
      hmacSecret = crypto.randomBytes(32).toString('hex');
      db.prepare('INSERT OR REPLACE INTO server_meta (key, value) VALUES (?, ?)').run(
        'hmac_secret',
        hmacSecret,
      );
    }
  }

  return { db, hmacSecret };
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Client-Id');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function sendJson(req, res, statusCode, payload) {
  setCorsHeaders(req, res);
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = MAX_JSON_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let aborted = false;

    req.on('data', (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        reject(Object.assign(new Error('PAYLOAD_TOO_LARGE'), { statusCode: 413 }));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('INVALID_JSON'), { statusCode: 400 }));
      }
    });

    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

function extractBearerToken(req) {
  const auth = req.headers.authorization;
  if (!auth || typeof auth !== 'string') return null;
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function sanitizeAiOutline(raw, filename) {
  const fallbackTitle = (filename || '文獻核心脈絡').replace(/\.pdf$/i, '').slice(0, 24);
  const title =
    typeof raw?.title === 'string' && raw.title.trim()
      ? raw.title.trim().slice(0, 28)
      : fallbackTitle;

  const rawSections = Array.isArray(raw?.sections) ? raw.sections : [];
  const sections = rawSections
    .filter((sec) => sec && typeof sec.heading === 'string' && sec.heading.trim())
    .slice(0, 6)
    .map((sec) => ({
      heading: sec.heading.trim().slice(0, 24),
      points: (Array.isArray(sec.points) ? sec.points : [])
        .filter((pt) => typeof pt === 'string' && pt.trim())
        .slice(0, 4)
        .map((pt) => pt.trim().slice(0, 32)),
    }));

  if (sections.length === 0) {
    throw new Error('AI 未能從此 PDF 萃取出有效章節結構');
  }

  const rawRelations = Array.isArray(raw?.relations) ? raw.relations : [];
  const relations = rawRelations
    .filter(
      (rel) =>
        rel &&
        Number.isInteger(rel.fromIndex) &&
        Number.isInteger(rel.toIndex) &&
        rel.fromIndex >= 0 &&
        rel.toIndex >= 0 &&
        rel.fromIndex < sections.length &&
        rel.toIndex < sections.length &&
        rel.fromIndex !== rel.toIndex &&
        typeof rel.label === 'string' &&
        rel.label.trim(),
    )
    .slice(0, 4)
    .map((rel) => ({
      fromIndex: rel.fromIndex,
      toIndex: rel.toIndex,
      label: rel.label.trim().slice(0, 22),
    }));

  return { title, sections, relations };
}

async function callGeminiPdfApi({ apiKey, pdfBase64, filename }) {
  const cleanBase64 = pdfBase64.replace(/^data:application\/pdf;base64,/, '').trim();
  const prompt = `你是專業的繁體中文學術閱讀與心智圖架構師。請仔細閱讀這份上傳的 PDF 講義/論文（檔名：${filename || 'document.pdf'}），理解其文字、章節標題、公式、表格與圖表內容，萃取出一份邏輯清晰的心智圖大綱。

請嚴格回傳純 JSON 物件（繁體中文），符合以下結構：
{
  "title": "主旨核心標題（18字內）",
  "sections": [
    {
      "heading": "第一層主分支標題（14字內）",
      "points": ["精要子節點1（22字內）", "精要子節點2（22字內）", "精要子節點3（22字內）"]
    }
  ],
  "relations": [
    {
      "fromIndex": 0,
      "toIndex": 1,
      "label": "跨分支因果或比較關聯說明（14字內）"
    }
  ]
}

要求：
1. sections 數量為 3 至 6 個，每個 section 包含 2 至 3 個高資訊密度重點。
2. relations 數量為 1 至 3 條，精準指出不同主分支（依 sections 陣列 0-based 索引）之間的深層邏輯連結。
3. 所有內容必須忠實於上傳的 PDF 實際內容，不得捏造。`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    apiKey,
  )}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              inline_data: {
                mime_type: 'application/pdf',
                data: cleanBase64,
              },
            },
            { text: prompt },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    }),
  });

  if (!response.ok) {
    let detail = '';
    try {
      const errJson = await response.json();
      detail = errJson?.error?.message || '';
    } catch {
      detail = await response.text().catch(() => '');
    }
    const err = new Error(
      detail
        ? `Gemini API 呼叫失敗（HTTP ${response.status}）：${detail}`
        : `Gemini API 呼叫失敗（HTTP ${response.status}）`,
    );
    err.statusCode = response.status === 400 || response.status === 403 ? 400 : 502;
    throw err;
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text || typeof text !== 'string') {
    const err = new Error('Gemini 未回傳有效的心智圖結構文字');
    err.statusCode = 502;
    throw err;
  }

  const stripped = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  const parsed = JSON.parse(stripped);
  return sanitizeAiOutline(parsed, filename);
}

export function createToujuanServer(options = {}) {
  const port = options.port ?? DEFAULT_PORT;
  const host = options.host ?? DEFAULT_HOST;
  const dbPath = options.dbPath ?? DEFAULT_DB_PATH;
  const { db, hmacSecret } = initDatabase(dbPath);

  /** @type {Set<{ ws: WebSocket, user: any, token: string, clientId: string, groupId: string | null, subjectId: string | null, lastSeen: number }>} */
  const wsClients = new Set();

  function formatAuthUser(row, token) {
    return {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      sealChar: row.seal_char,
      accentToken: row.accent_token,
      token,
    };
  }

  function authenticateToken(token) {
    if (!token || !verifySignedTokenFormat(hmacSecret, token)) return null;
    const row = db
      .prepare(
        `SELECT u.id, u.email, u.display_name, u.seal_char, u.accent_token
         FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`,
      )
      .get(token);
    if (!row) return null;
    return formatAuthUser(row, token);
  }

  function isGroupMember(groupId, userId) {
    const row = db
      .prepare('SELECT 1 AS ok FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, userId);
    return Boolean(row);
  }

  function getGroupMemberUserIds(groupId) {
    const rows = db
      .prepare('SELECT user_id FROM group_members WHERE group_id = ?')
      .all(groupId);
    return new Set(rows.map((r) => r.user_id));
  }

  function getOnlineStatusByUserId() {
    const map = new Map();
    for (const client of wsClients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      map.set(client.user.id, {
        groupId: client.groupId,
        subjectId: client.subjectId,
        lastSeen: client.lastSeen,
      });
    }
    return map;
  }

  function hydrateSubjectRow(row) {
    let parsedMindMap;
    try {
      parsedMindMap = JSON.parse(row.mind_map_json);
    } catch {
      parsedMindMap = createBlankMindMap();
    }
    return {
      id: row.id,
      name: row.name,
      variantIndex: row.variant_index,
      position: {
        x: row.pos_x,
        y: row.pos_y,
      },
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      mindMap: parsedMindMap,
    };
  }

  function hydrateGroup(groupId) {
    const groupRow = db
      .prepare('SELECT id, code, name, seal_text, owner_id, created_at FROM groups WHERE id = ?')
      .get(groupId);
    if (!groupRow) return null;

    const onlineMap = getOnlineStatusByUserId();
    const memberRows = db
      .prepare(
        `SELECT u.id, u.display_name, u.seal_char, u.accent_token, gm.joined_at
         FROM group_members gm
         INNER JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = ?
         ORDER BY gm.joined_at ASC`,
      )
      .all(groupId);

    const members = memberRows.map((m) => {
      const online = onlineMap.get(m.id);
      return {
        id: m.id,
        name: m.display_name,
        sealChar: m.seal_char,
        accentToken: m.accent_token,
        activeSubjectId: online?.groupId === groupId ? (online.subjectId ?? undefined) : undefined,
        lastSeen: online ? online.lastSeen : m.joined_at,
      };
    });

    const subjectRows = db
      .prepare(
        `SELECT id, group_id, name, variant_index, pos_x, pos_y, mind_map_json, created_at, updated_at
         FROM subjects
         WHERE group_id = ?
         ORDER BY created_at ASC`,
      )
      .all(groupId);

    return {
      id: groupRow.id,
      code: groupRow.code,
      name: groupRow.name,
      isEmpty: false,
      sealText: groupRow.seal_text,
      createdAt: groupRow.created_at,
      members,
      subjects: subjectRows.map(hydrateSubjectRow),
    };
  }

  function getUserGroups(userId) {
    const rows = db
      .prepare(
        `SELECT g.id
         FROM groups g
         INNER JOIN group_members gm ON gm.group_id = g.id
         WHERE gm.user_id = ?
         ORDER BY gm.joined_at ASC`,
      )
      .all(userId);
    return rows.map((r) => hydrateGroup(r.id)).filter(Boolean);
  }

  function allocateUniqueCode(preferredCode) {
    const clean =
      typeof preferredCode === 'string'
        ? preferredCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
        : '';
    if (/^[A-Z0-9]{6}$/.test(clean)) {
      const exists = db.prepare('SELECT 1 FROM groups WHERE code = ?').get(clean);
      if (!exists) return clean;
    }
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const candidate = generateInviteCode();
      const exists = db.prepare('SELECT 1 FROM groups WHERE code = ?').get(candidate);
      if (!exists) return candidate;
    }
    return crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6);
  }

  function sendWs(ws, payload) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function broadcastToGroupMembers(groupId, payload, exclude = null) {
    const memberIds = getGroupMemberUserIds(groupId);
    for (const client of wsClients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (!memberIds.has(client.user.id)) continue;
      if (exclude?.ws && client.ws === exclude.ws) continue;
      if (exclude?.clientId && client.clientId && client.clientId === exclude.clientId) continue;
      sendWs(client.ws, payload);
    }
  }

  function broadcastRoomPresence(groupId) {
    if (!groupId) return;
    const onlineByUser = new Map();
    for (const client of wsClients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (client.groupId !== groupId) continue;
      onlineByUser.set(client.user.id, {
        id: client.user.id,
        name: client.user.displayName,
        sealChar: client.user.sealChar,
        accentToken: client.user.accentToken,
        activeSubjectId: client.subjectId ?? undefined,
        lastSeen: client.lastSeen,
      });
    }
    const members = Array.from(onlineByUser.values());
    broadcastToGroupMembers(groupId, {
      type: 'ROOM_PRESENCE',
      groupId,
      members,
      onlineCount: members.length,
    });
  }

  function seedStarterGroupForUser(userRow) {
    const now = Date.now();
    const groupId = `grp-${crypto.randomUUID().slice(0, 12)}`;
    const code = allocateUniqueCode();
    const groupName = `${userRow.display_name.slice(0, 6)}的書院`;
    db.prepare(
      'INSERT INTO groups (id, code, name, seal_text, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(groupId, code, groupName, userRow.seal_char, userRow.id, now);
    db.prepare('INSERT INTO group_members (group_id, user_id, joined_at) VALUES (?, ?, ?)').run(
      groupId,
      userRow.id,
      now,
    );

    const subj1Id = `subj-${crypto.randomUUID().slice(0, 12)}`;
    db.prepare(
      `INSERT INTO subjects (id, group_id, name, variant_index, pos_x, pos_y, mind_map_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      subj1Id,
      groupId,
      '演算法導論',
      0,
      ISLAND_SLOTS[0].x,
      ISLAND_SLOTS[0].y,
      JSON.stringify(createStarterAlgoMindMap()),
      now,
      now,
    );

    const subj2Id = `subj-${crypto.randomUUID().slice(0, 12)}`;
    db.prepare(
      `INSERT INTO subjects (id, group_id, name, variant_index, pos_x, pos_y, mind_map_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      subj2Id,
      groupId,
      '共讀筆記本',
      2,
      ISLAND_SLOTS[1].x,
      ISLAND_SLOTS[1].y,
      JSON.stringify(createBlankMindMap()),
      now + 1,
      now + 1,
    );
  }

  function serveStaticAsset(req, res, pathname) {
    const resolvedDist = path.resolve(DIST_DIR);
    if (!fs.existsSync(resolvedDist)) {
      sendJson(req, res, 404, { error: 'NOT_FOUND', message: '找不到請求的端點' });
      return;
    }
    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    let targetPath = path.resolve(resolvedDist, relPath);
    const isInsideDist =
      targetPath === resolvedDist || targetPath.startsWith(resolvedDist + path.sep);
    if (!isInsideDist || !fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
      targetPath = path.join(resolvedDist, 'index.html');
    }
    if (!fs.existsSync(targetPath)) {
      sendJson(req, res, 404, { error: 'NOT_FOUND' });
      return;
    }
    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = fs.readFileSync(targetPath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': content.length,
    });
    res.end(content);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = urlObj.pathname;
      const method = (req.method || 'GET').toUpperCase();

      if (method === 'OPTIONS') {
        setCorsHeaders(req, res);
        res.writeHead(204);
        res.end();
        return;
      }

      // 1. Health check
      if (method === 'GET' && pathname === '/api/health') {
        sendJson(req, res, 200, {
          ok: true,
          aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
          onlineConnections: wsClients.size,
          serverTime: Date.now(),
        });
        return;
      }

      // 2. Register
      if (method === 'POST' && pathname === '/api/auth/register') {
        const body = await readJsonBody(req, 64 * 1024);
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const displayNameRaw = typeof body.displayName === 'string' ? body.displayName.trim() : '';
        const sealRaw = typeof body.sealChar === 'string' ? body.sealChar.trim() : '';

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          sendJson(req, res, 400, {
            error: 'INVALID_EMAIL',
            message: '請輸入有效的電子信箱格式。',
          });
          return;
        }
        if (password.length < 4) {
          sendJson(req, res, 400, {
            error: 'WEAK_PASSWORD',
            message: '密碼長度至少需要 4 個字元。',
          });
          return;
        }

        const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
        if (existing) {
          sendJson(req, res, 409, {
            error: 'EMAIL_EXISTS',
            message: '此電子信箱已被註冊，請改用登入或更換信箱。',
          });
          return;
        }

        const displayName = (displayNameRaw || email.split('@')[0] || '書生').slice(0, 20);
        const sealChar = Array.from(sealRaw || displayName || '卷')[0] || '卷';
        const userCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM users').get();
        const accentToken = ACCENT_TOKENS[Number(userCountRow?.cnt || 0) % ACCENT_TOKENS.length];
        const userId = `usr-${crypto.randomUUID().slice(0, 12)}`;
        const salt = crypto.randomBytes(16).toString('hex');
        const passwordHash = hashPassword(password, salt);
        const now = Date.now();

        db.prepare(
          `INSERT INTO users (id, email, password_hash, salt, display_name, seal_char, accent_token, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(userId, email, passwordHash, salt, displayName, sealChar, accentToken, now);

        const token = signSessionToken(hmacSecret, userId);
        db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)').run(
          token,
          userId,
          now,
        );

        const userRow = {
          id: userId,
          email,
          display_name: displayName,
          seal_char: sealChar,
          accent_token: accentToken,
        };

        if (body.seedStarter !== false) {
          seedStarterGroupForUser(userRow);
        }

        const user = formatAuthUser(userRow, token);
        const groups = getUserGroups(userId);
        sendJson(req, res, 201, { token, user, groups });
        return;
      }

      // 3. Login
      if (method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(req, 64 * 1024);
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const password = typeof body.password === 'string' ? body.password : '';

        const userRow = db
          .prepare(
            'SELECT id, email, password_hash, salt, display_name, seal_char, accent_token FROM users WHERE email = ?',
          )
          .get(email);

        if (!userRow || !verifyPassword(password, userRow.salt, userRow.password_hash)) {
          sendJson(req, res, 401, {
            error: 'INVALID_CREDENTIALS',
            message: '電子信箱或密碼不正確，請重新確認。',
          });
          return;
        }

        const token = signSessionToken(hmacSecret, userRow.id);
        db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)').run(
          token,
          userRow.id,
          Date.now(),
        );

        const user = formatAuthUser(userRow, token);
        const groups = getUserGroups(userRow.id);
        sendJson(req, res, 200, { token, user, groups });
        return;
      }

      // 4. Current user & full saved workspace
      if (method === 'GET' && pathname === '/api/auth/me') {
        const token = extractBearerToken(req);
        const user = authenticateToken(token);
        if (!user) {
          sendJson(req, res, 401, {
            error: 'UNAUTHORIZED',
            message: '登入工作階段已失效，請重新登入。',
          });
          return;
        }
        const groups = getUserGroups(user.id);
        sendJson(req, res, 200, { user, groups });
        return;
      }

      // 5. Logout
      if (method === 'POST' && pathname === '/api/auth/logout') {
        const token = extractBearerToken(req);
        if (token) {
          db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
          for (const client of wsClients) {
            if (client.token === token) {
              client.ws.close(4002, 'Logged out');
            }
          }
        }
        sendJson(req, res, 200, { ok: true });
        return;
      }

      // 6. Create Group
      if (method === 'POST' && pathname === '/api/groups') {
        const token = extractBearerToken(req);
        const user = authenticateToken(token);
        if (!user) {
          sendJson(req, res, 401, { error: 'UNAUTHORIZED', message: '請先登入帳號再建立群組。' });
          return;
        }
        const body = await readJsonBody(req, 64 * 1024);
        const name = (typeof body.name === 'string' ? body.name.trim() : '') || '新共讀書齋';
        const sealText =
          Array.from(
            (typeof body.sealText === 'string' ? body.sealText.trim() : '') || name || '卷',
          )[0] || '卷';

        let groupId =
          typeof body.id === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(body.id)
            ? body.id
            : `grp-${crypto.randomUUID().slice(0, 12)}`;
        const idConflict = db.prepare('SELECT 1 FROM groups WHERE id = ?').get(groupId);
        if (idConflict) {
          groupId = `grp-${crypto.randomUUID().slice(0, 12)}`;
        }

        const code = allocateUniqueCode(body.code);
        const now = Date.now();

        db.prepare(
          'INSERT INTO groups (id, code, name, seal_text, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        ).run(groupId, code, name.slice(0, 24), sealText, user.id, now);
        db.prepare('INSERT INTO group_members (group_id, user_id, joined_at) VALUES (?, ?, ?)').run(
          groupId,
          user.id,
          now,
        );

        const group = hydrateGroup(groupId);
        sendJson(req, res, 201, { group });
        return;
      }

      // 7. Join Group by Invite Code
      if (method === 'POST' && pathname === '/api/groups/join') {
        const token = extractBearerToken(req);
        const user = authenticateToken(token);
        if (!user) {
          sendJson(req, res, 401, { error: 'UNAUTHORIZED', message: '請先登入帳號再加入群組。' });
          return;
        }
        const body = await readJsonBody(req, 32 * 1024);
        const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
        if (!code) {
          sendJson(req, res, 400, { error: 'INVALID_CODE', message: '請輸入群組代碼。' });
          return;
        }

        const groupRow = db
          .prepare('SELECT id FROM groups WHERE UPPER(code) = ?')
          .get(code);
        if (!groupRow) {
          sendJson(req, res, 404, {
            error: 'GROUP_NOT_FOUND',
            message: `找不到代碼「${code}」的共讀群組，請確認書友分享的邀請代碼是否正確。`,
          });
          return;
        }

        db.prepare(
          'INSERT OR IGNORE INTO group_members (group_id, user_id, joined_at) VALUES (?, ?, ?)',
        ).run(groupRow.id, user.id, Date.now());

        const group = hydrateGroup(groupRow.id);
        broadcastToGroupMembers(groupRow.id, {
          type: 'GROUP_UPDATED',
          group,
        });
        sendJson(req, res, 200, { group });
        return;
      }

      // 8. Add Subject Island to Group
      const addSubjectMatch = pathname.match(/^\/api\/groups\/([^/]+)\/subjects$/);
      if (method === 'POST' && addSubjectMatch) {
        const token = extractBearerToken(req);
        const user = authenticateToken(token);
        if (!user) {
          sendJson(req, res, 401, { error: 'UNAUTHORIZED', message: '請先登入帳號。' });
          return;
        }
        const groupId = decodeURIComponent(addSubjectMatch[1]);
        if (!isGroupMember(groupId, user.id)) {
          sendJson(req, res, 403, { error: 'FORBIDDEN', message: '您不是此共讀群組成員。' });
          return;
        }

        const existingSubjects = db
          .prepare('SELECT id, variant_index FROM subjects WHERE group_id = ?')
          .all(groupId);
        if (existingSubjects.length >= MAX_SUBJECT_ISLANDS) {
          sendJson(req, res, 400, {
            error: 'MAX_SUBJECTS_REACHED',
            message: '此書院空島已達上限（15 / 15 座）。',
          });
          return;
        }

        const body = await readJsonBody(req, 5 * 1024 * 1024);
        const name =
          (typeof body.name === 'string' ? body.name.trim() : '') ||
          `新科目 ${existingSubjects.length + 1}`;
        const usedVariants = new Set(existingSubjects.map((s) => s.variant_index));
        let variantIndex =
          Number.isInteger(body.variantIndex) && body.variantIndex >= 0 && body.variantIndex < 15
            ? body.variantIndex
            : 0;
        if (!Number.isInteger(body.variantIndex)) {
          for (let i = 0; i < MAX_SUBJECT_ISLANDS; i += 1) {
            if (!usedVariants.has(i)) {
              variantIndex = i;
              break;
            }
          }
        }

        const defaultSlot = ISLAND_SLOTS[existingSubjects.length % ISLAND_SLOTS.length];
        const posX =
          typeof body.position?.x === 'number' && Number.isFinite(body.position.x)
            ? body.position.x
            : defaultSlot.x;
        const posY =
          typeof body.position?.y === 'number' && Number.isFinite(body.position.y)
            ? body.position.y
            : defaultSlot.y;

        let subjectId =
          typeof body.id === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(body.id)
            ? body.id
            : `subj-${crypto.randomUUID().slice(0, 12)}`;
        const subjConflict = db.prepare('SELECT 1 FROM subjects WHERE id = ?').get(subjectId);
        if (subjConflict) {
          subjectId = `subj-${crypto.randomUUID().slice(0, 12)}`;
        }

        const mindMap =
          body.mindMap && Array.isArray(body.mindMap.nodes)
            ? body.mindMap
            : createBlankMindMap();
        const now = Date.now();

        db.prepare(
          `INSERT INTO subjects (id, group_id, name, variant_index, pos_x, pos_y, mind_map_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          subjectId,
          groupId,
          name.slice(0, 24),
          variantIndex,
          posX,
          posY,
          JSON.stringify(mindMap),
          now,
          now,
        );

        const subjectRow = db.prepare('SELECT * FROM subjects WHERE id = ?').get(subjectId);
        const subject = hydrateSubjectRow(subjectRow);

        broadcastToGroupMembers(groupId, {
          type: 'SUBJECT_ADDED',
          groupId,
          subject,
        });

        sendJson(req, res, 201, { subject });
        return;
      }

      // 9. Update Subject Mind Map
      const updateMindMapMatch = pathname.match(/^\/api\/groups\/([^/]+)\/subjects\/([^/]+)\/mindmap$/);
      if (method === 'PUT' && updateMindMapMatch) {
        const token = extractBearerToken(req);
        const user = authenticateToken(token);
        if (!user) {
          sendJson(req, res, 401, { error: 'UNAUTHORIZED', message: '請先登入帳號。' });
          return;
        }
        const groupId = decodeURIComponent(updateMindMapMatch[1]);
        const subjectId = decodeURIComponent(updateMindMapMatch[2]);
        if (!isGroupMember(groupId, user.id)) {
          sendJson(req, res, 403, { error: 'FORBIDDEN', message: '您不是此共讀群組成員。' });
          return;
        }

        const exists = db
          .prepare('SELECT id FROM subjects WHERE id = ? AND group_id = ?')
          .get(subjectId, groupId);
        if (!exists) {
          sendJson(req, res, 404, { error: 'SUBJECT_NOT_FOUND', message: '找不到指定科目空島。' });
          return;
        }

        const body = await readJsonBody(req, 12 * 1024 * 1024);
        const mindMap = body.mindMap;
        if (
          !mindMap ||
          !Array.isArray(mindMap.nodes) ||
          !Array.isArray(mindMap.relations) ||
          !Array.isArray(mindMap.images) ||
          !Array.isArray(mindMap.strokes)
        ) {
          sendJson(req, res, 400, { error: 'INVALID_MINDMAP', message: '心智圖資料格式不正確。' });
          return;
        }

        const updatedAt = Date.now();
        db.prepare(
          'UPDATE subjects SET mind_map_json = ?, updated_at = ? WHERE id = ? AND group_id = ?',
        ).run(JSON.stringify(mindMap), updatedAt, subjectId, groupId);

        const senderClientId =
          typeof req.headers['x-client-id'] === 'string' ? req.headers['x-client-id'] : null;

        broadcastToGroupMembers(
          groupId,
          {
            type: 'MINDMAP_UPDATED',
            groupId,
            subjectId,
            mindMap,
            updatedAt,
            updatedBy: {
              id: user.id,
              name: user.displayName,
              sealChar: user.sealChar,
            },
          },
          senderClientId ? { clientId: senderClientId } : null,
        );

        sendJson(req, res, 200, { ok: true, updatedAt });
        return;
      }

      // 10. Real AI PDF-to-Mind-Map (Gemini 2.5 Flash Multimodal)
      if (method === 'POST' && pathname === '/api/ai/pdf-to-mindmap') {
        const body = await readJsonBody(req, MAX_JSON_BODY_BYTES);
        const apiKey = (
          process.env.GEMINI_API_KEY ||
          (typeof body.clientApiKey === 'string' ? body.clientApiKey : '')
        ).trim();

        if (!apiKey) {
          sendJson(req, res, 428, {
            error: 'GEMINI_API_KEY_REQUIRED',
            message:
              '尚未設定 Google Gemini API Key，請於雲端設定或匯入視窗填入您的 Gemini API Key 以啟用真正的 AI 多模態 PDF 解析。',
          });
          return;
        }

        const pdfBase64 = typeof body.pdfBase64 === 'string' ? body.pdfBase64 : '';
        if (!pdfBase64) {
          sendJson(req, res, 400, {
            error: 'MISSING_PDF_DATA',
            message: '未收到 PDF 檔案內容。',
          });
          return;
        }

        const filename = typeof body.filename === 'string' ? body.filename : 'document.pdf';
        const outline = await callGeminiPdfApi({ apiKey, pdfBase64, filename });
        sendJson(req, res, 200, {
          ok: true,
          source: 'gemini-ai',
          model: 'gemini-2.5-flash',
          outline,
        });
        return;
      }

      if (pathname.startsWith('/api/')) {
        sendJson(req, res, 404, { error: 'NOT_FOUND', message: '找不到此 API 端點。' });
        return;
      }

      serveStaticAsset(req, res, pathname);
    } catch (err) {
      const statusCode =
        typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;
      sendJson(req, res, statusCode, {
        error: err?.message || 'INTERNAL_SERVER_ERROR',
        message: err?.message || '伺服器處理請求時發生錯誤。',
      });
    }
  });

  // Real Multi-User WebSocket Server on /ws?token=<sessionToken>
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    try {
      const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (urlObj.pathname !== '/ws') {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }

      const token = urlObj.searchParams.get('token') || '';
      const clientId = urlObj.searchParams.get('clientId') || crypto.randomUUID().slice(0, 10);
      const user = authenticateToken(token);
      if (!user) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req, { user, token, clientId });
      });
    } catch {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
    }
  });

  wss.on('connection', (ws, _req, authCtx) => {
    const clientMeta = {
      ws,
      user: authCtx.user,
      token: authCtx.token,
      clientId: authCtx.clientId,
      groupId: null,
      subjectId: null,
      lastSeen: Date.now(),
    };
    wsClients.add(clientMeta);

    sendWs(ws, {
      type: 'WELCOME',
      user: authCtx.user,
      onlineConnections: wsClients.size,
    });

    ws.on('message', (rawData) => {
      let msg;
      try {
        msg = JSON.parse(rawData.toString('utf8'));
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;
      clientMeta.lastSeen = Date.now();

      if (msg.type === 'PING') {
        sendWs(ws, { type: 'PONG', serverTime: Date.now() });
        return;
      }

      if (msg.type === 'JOIN_ROOM') {
        const prevGroupId = clientMeta.groupId;
        const prevSubjectId = clientMeta.subjectId;
        const nextGroupId =
          typeof msg.groupId === 'string' && msg.groupId.trim() ? msg.groupId.trim() : null;
        const nextSubjectId =
          typeof msg.subjectId === 'string' && msg.subjectId.trim() ? msg.subjectId.trim() : null;

        if (nextGroupId && !isGroupMember(nextGroupId, clientMeta.user.id)) {
          sendWs(ws, { type: 'ERROR', error: 'FORBIDDEN', message: '無權加入此群組房間。' });
          return;
        }

        if (prevGroupId && prevSubjectId && (prevGroupId !== nextGroupId || prevSubjectId !== nextSubjectId)) {
          for (const peer of wsClients) {
            if (
              peer !== clientMeta &&
              peer.ws.readyState === WebSocket.OPEN &&
              peer.groupId === prevGroupId &&
              peer.subjectId === prevSubjectId
            ) {
              sendWs(peer.ws, {
                type: 'CURSOR_LEAVE',
                userId: clientMeta.user.id,
                groupId: prevGroupId,
                subjectId: prevSubjectId,
              });
            }
          }
        }

        clientMeta.groupId = nextGroupId;
        clientMeta.subjectId = nextGroupId ? nextSubjectId : null;

        if (prevGroupId && prevGroupId !== nextGroupId) {
          broadcastRoomPresence(prevGroupId);
        }
        if (nextGroupId) {
          broadcastRoomPresence(nextGroupId);
        }
        return;
      }

      if (msg.type === 'CURSOR_MOVE') {
        const groupId = typeof msg.groupId === 'string' ? msg.groupId : clientMeta.groupId;
        const subjectId = typeof msg.subjectId === 'string' ? msg.subjectId : clientMeta.subjectId;
        if (!groupId || !subjectId) return;
        if (!Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return;
        if (!isGroupMember(groupId, clientMeta.user.id)) return;

        const cursorPayload = {
          type: 'REMOTE_CURSOR',
          userId: clientMeta.user.id,
          name: clientMeta.user.displayName,
          sealChar: clientMeta.user.sealChar,
          accentToken: clientMeta.user.accentToken,
          groupId,
          subjectId,
          x: Number(msg.x.toFixed(1)),
          y: Number(msg.y.toFixed(1)),
          updatedAt: Date.now(),
        };

        for (const peer of wsClients) {
          if (peer === clientMeta) continue;
          if (peer.ws.readyState !== WebSocket.OPEN) continue;
          if (peer.groupId === groupId && peer.subjectId === subjectId) {
            sendWs(peer.ws, cursorPayload);
          }
        }
        return;
      }

      if (msg.type === 'MINDMAP_PATCH') {
        const groupId = typeof msg.groupId === 'string' ? msg.groupId : clientMeta.groupId;
        const subjectId = typeof msg.subjectId === 'string' ? msg.subjectId : clientMeta.subjectId;
        const mindMap = msg.mindMap;
        if (
          !groupId ||
          !subjectId ||
          !mindMap ||
          !Array.isArray(mindMap.nodes) ||
          !Array.isArray(mindMap.relations) ||
          !Array.isArray(mindMap.images) ||
          !Array.isArray(mindMap.strokes)
        ) {
          return;
        }
        if (!isGroupMember(groupId, clientMeta.user.id)) return;

        const exists = db
          .prepare('SELECT id FROM subjects WHERE id = ? AND group_id = ?')
          .get(subjectId, groupId);
        if (!exists) return;

        const updatedAt = Date.now();
        db.prepare(
          'UPDATE subjects SET mind_map_json = ?, updated_at = ? WHERE id = ? AND group_id = ?',
        ).run(JSON.stringify(mindMap), updatedAt, subjectId, groupId);

        broadcastToGroupMembers(
          groupId,
          {
            type: 'MINDMAP_UPDATED',
            groupId,
            subjectId,
            mindMap,
            updatedAt,
            updatedBy: {
              id: clientMeta.user.id,
              name: clientMeta.user.displayName,
              sealChar: clientMeta.user.sealChar,
            },
          },
          { ws },
        );

        sendWs(ws, {
          type: 'MINDMAP_ACK',
          groupId,
          subjectId,
          updatedAt,
        });
      }
    });

    ws.on('close', () => {
      const departedGroupId = clientMeta.groupId;
      const departedSubjectId = clientMeta.subjectId;
      wsClients.delete(clientMeta);

      if (departedGroupId && departedSubjectId) {
        for (const peer of wsClients) {
          if (
            peer.ws.readyState === WebSocket.OPEN &&
            peer.groupId === departedGroupId &&
            peer.subjectId === departedSubjectId
          ) {
            sendWs(peer.ws, {
              type: 'CURSOR_LEAVE',
              userId: clientMeta.user.id,
              groupId: departedGroupId,
              subjectId: departedSubjectId,
            });
          }
        }
      }
      if (departedGroupId) {
        broadcastRoomPresence(departedGroupId);
      }
    });
  });

  function start() {
    return new Promise((resolve) => {
      server.listen(port, host, () => {
        const addr = server.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : port;
        resolve({ port: actualPort, host, dbPath });
      });
    });
  }

  function close() {
    return new Promise((resolve) => {
      for (const client of wsClients) {
        client.ws.terminate();
      }
      wsClients.clear();
      wss.close(() => {
        server.close(() => {
          try {
            db.close();
          } catch {
            // ignore already closed
          }
          resolve();
        });
      });
    });
  }

  return { server, wss, db, start, close };
}

const isDirectEntry =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectEntry) {
  const instance = createToujuanServer();
  instance.start().then(({ port, host, dbPath }) => {
    console.log(
      `[toujuan-bujiu] Realtime collaboration server listening on http://${host}:${port} (SQLite: ${dbPath})`,
    );
  });
}
