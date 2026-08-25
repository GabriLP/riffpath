const path = require('node:path')
const fs = require('node:fs')
const crypto = require('node:crypto')
const { DatabaseSync } = require('node:sqlite')

const CURRENT_SCHEMA_VERSION = 1

const MIGRATIONS = [
  {
    version: 1,
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS songs (
        id TEXT PRIMARY KEY,
        canonical_artist TEXT,
        canonical_title TEXT,
        catalog_id TEXT,
        content_status TEXT NOT NULL DEFAULT 'estimated',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS identities (
        id TEXT PRIMARY KEY,
        song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
        artist TEXT,
        title TEXT,
        version_kind TEXT NOT NULL DEFAULT 'unknown',
        duration_ms INTEGER,
        recording_mbid TEXT,
        release_group_mbid TEXT,
        acoustid TEXT,
        confidence REAL NOT NULL,
        confirmation_status TEXT NOT NULL,
        evidence_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sources (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        external_id TEXT,
        source_url TEXT,
        uploader TEXT,
        license_url TEXT,
        rights_text TEXT,
        rights_status TEXT NOT NULL DEFAULT 'unknown',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        UNIQUE(provider, external_id, source_url)
      );

      CREATE TABLE IF NOT EXISTS assets (
        id TEXT PRIMARY KEY,
        song_id TEXT REFERENCES songs(id) ON DELETE SET NULL,
        source_id TEXT REFERENCES sources(id) ON DELETE SET NULL,
        kind TEXT NOT NULL,
        relative_path TEXT NOT NULL,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        association_status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        UNIQUE(relative_path),
        UNIQUE(sha256, size_bytes)
      );

      CREATE TABLE IF NOT EXISTS tab_documents (
        id TEXT PRIMARY KEY,
        song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
        source_id TEXT REFERENCES sources(id) ON DELETE SET NULL,
        format TEXT NOT NULL,
        document_json TEXT NOT NULL,
        quality_score REAL NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tab_versions (
        id TEXT PRIMARY KEY,
        song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
        document_id TEXT REFERENCES tab_documents(id) ON DELETE SET NULL,
        version INTEGER NOT NULL,
        verified_json TEXT NOT NULL,
        confidence REAL NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(song_id, version)
      );

      CREATE TABLE IF NOT EXISTS sections (
        id TEXT PRIMARY KEY,
        song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        start_ms INTEGER NOT NULL,
        end_ms INTEGER NOT NULL,
        confidence REAL NOT NULL DEFAULT 0,
        metadata_json TEXT NOT NULL DEFAULT '{}'
      );

      CREATE TABLE IF NOT EXISTS lessons (
        id TEXT PRIMARY KEY,
        song_id TEXT REFERENCES songs(id) ON DELETE SET NULL,
        section_id TEXT REFERENCES sections(id) ON DELETE SET NULL,
        skill_id TEXT,
        title TEXT NOT NULL,
        lesson_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS attempts (
        id TEXT PRIMARY KEY,
        song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
        section_id TEXT REFERENCES sections(id) ON DELETE SET NULL,
        lesson_id TEXT REFERENCES lessons(id) ON DELETE SET NULL,
        tempo_percent REAL NOT NULL,
        accuracy REAL NOT NULL,
        timing_ms REAL,
        articulation REAL,
        memory_mode INTEGER NOT NULL DEFAULT 0,
        result_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS skill_mastery (
        skill_id TEXT PRIMARY KEY,
        mastery REAL NOT NULL,
        repetitions INTEGER NOT NULL DEFAULT 0,
        next_review_at TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS song_mastery (
        song_id TEXT PRIMARY KEY REFERENCES songs(id) ON DELETE CASCADE,
        passport_level TEXT,
        speed_step INTEGER NOT NULL DEFAULT 60,
        consecutive_passes INTEGER NOT NULL DEFAULT 0,
        consecutive_failures INTEGER NOT NULL DEFAULT 0,
        mastery_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tone_rigs (
        id TEXT PRIMARY KEY,
        song_id TEXT REFERENCES songs(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        confidence REAL NOT NULL DEFAULT 0,
        rig_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS identities_song_id ON identities(song_id);
      CREATE INDEX IF NOT EXISTS assets_song_id ON assets(song_id);
      CREATE INDEX IF NOT EXISTS assets_source_id ON assets(source_id);
      CREATE INDEX IF NOT EXISTS attempts_song_created ON attempts(song_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS sections_song_start ON sections(song_id, start_ms);
    `,
  },
]

function nowIso() { return new Date().toISOString() }

function safeJson(value, fallback = {}) {
  try { return JSON.stringify(value ?? fallback) } catch { return JSON.stringify(fallback) }
}

function fileDigest(filePath) {
  const hash = crypto.createHash('sha256'); const descriptor = fs.openSync(filePath, 'r'); const chunk = Buffer.allocUnsafe(1024 * 1024)
  try { let read = 0; do { read = fs.readSync(descriptor, chunk, 0, chunk.length, null); if (read) hash.update(chunk.subarray(0, read)) } while (read) } finally { fs.closeSync(descriptor) }
  return hash.digest('hex')
}

function createRiffPathDatabase(databasePath) {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true })
  const database = new DatabaseSync(databasePath)
  database.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  database.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);')
  const applied = new Set(database.prepare('SELECT version FROM schema_migrations').all().map((row) => Number(row.version)))
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue
    database.exec('BEGIN IMMEDIATE')
    try {
      database.exec(migration.sql)
      database.prepare('INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)').run(migration.version, nowIso())
      database.exec('COMMIT')
    } catch (error) {
      database.exec('ROLLBACK')
      throw error
    }
  }

  const queries = {
    insertSong: database.prepare(`INSERT INTO songs(id, canonical_artist, canonical_title, catalog_id, content_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET canonical_artist=COALESCE(excluded.canonical_artist, songs.canonical_artist), canonical_title=COALESCE(excluded.canonical_title, songs.canonical_title), catalog_id=COALESCE(excluded.catalog_id, songs.catalog_id), updated_at=excluded.updated_at`),
    insertIdentity: database.prepare(`INSERT OR REPLACE INTO identities(id, song_id, artist, title, version_kind, duration_ms, recording_mbid, release_group_mbid, acoustid, confidence, confirmation_status, evidence_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    insertSource: database.prepare(`INSERT INTO sources(id, provider, external_id, source_url, uploader, license_url, rights_text, rights_status, metadata_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(provider, external_id, source_url) DO UPDATE SET uploader=excluded.uploader, license_url=excluded.license_url, rights_text=excluded.rights_text, rights_status=excluded.rights_status, metadata_json=excluded.metadata_json`),
    sourceByNaturalKey: database.prepare('SELECT id FROM sources WHERE provider=? AND external_id IS ? AND source_url IS ?'),
    insertAsset: database.prepare(`INSERT INTO assets(id, song_id, source_id, kind, relative_path, original_name, mime_type, sha256, size_bytes, association_status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(relative_path) DO UPDATE SET song_id=COALESCE(excluded.song_id, assets.song_id), source_id=COALESCE(excluded.source_id, assets.source_id), sha256=excluded.sha256, size_bytes=excluded.size_bytes, association_status=excluded.association_status`),
    setSetting: database.prepare(`INSERT INTO settings(key, value_json, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at`),
    getSetting: database.prepare('SELECT value_json FROM settings WHERE key=?'),
  }

  return {
    database,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    close: () => database.close(),
    transaction(callback) {
      database.exec('BEGIN IMMEDIATE')
      try { const result = callback(); database.exec('COMMIT'); return result } catch (error) { database.exec('ROLLBACK'); throw error }
    },
    ensureSong(song = {}) {
      const id = song.id || crypto.randomUUID()
      const timestamp = nowIso()
      queries.insertSong.run(id, song.artist || null, song.title || null, song.catalogId || null, song.contentStatus || 'estimated', timestamp, timestamp)
      return id
    },
    saveIdentity(songId, identity) {
      const id = identity.id || crypto.randomUUID()
      queries.insertIdentity.run(id, songId, identity.artist || null, identity.title || null, identity.versionKind || 'unknown', identity.durationMs ?? null, identity.recordingMbid || null, identity.releaseGroupMbid || null, identity.acoustid || null, Number(identity.confidence || 0), identity.status || 'needs-confirmation', safeJson(identity.evidence, []), nowIso())
      return id
    },
    saveSource(source) {
      const provider = String(source.provider || 'unknown')
      const externalId = source.externalId || null
      const sourceUrl = source.sourceUrl || null
      const existing = queries.sourceByNaturalKey.get(provider, externalId, sourceUrl)
      const id = existing?.id || source.id || crypto.randomUUID()
      queries.insertSource.run(id, provider, externalId, sourceUrl, source.uploader || null, source.licenseUrl || null, source.rightsText || null, source.rightsStatus || 'unknown', safeJson(source.metadata), nowIso())
      return id
    },
    saveAsset(asset) {
      const id = asset.id || crypto.randomUUID()
      queries.insertAsset.run(id, asset.songId || null, asset.sourceId || null, asset.kind || 'audio', asset.relativePath, asset.originalName, asset.mimeType || 'application/octet-stream', asset.sha256, Number(asset.sizeBytes), asset.associationStatus || 'pending', nowIso())
      return id
    },
    setSetting(key, value) { queries.setSetting.run(key, safeJson(value, null), nowIso()) },
    getSetting(key, fallback = null) {
      const row = queries.getSetting.get(key)
      if (!row) return fallback
      try { return JSON.parse(row.value_json) } catch { return fallback }
    },
    importLegacyVault(records, audioRoot, userDataRoot) {
      if (!Array.isArray(records) || !records.length) return { imported: 0, skipped: 0 }
      let imported = 0; let skipped = 0
      this.transaction(() => {
        for (const record of records) {
          const fullPath = path.resolve(audioRoot, record.storedName || '')
          const relativeCheck = path.relative(audioRoot, fullPath)
          if (!record.id || !record.storedName || relativeCheck.startsWith('..') || path.isAbsolute(relativeCheck) || !fs.existsSync(fullPath)) { skipped += 1; continue }
          const stats = fs.statSync(fullPath)
          const songId = this.ensureSong({ id: record.catalogId || record.id, artist: record.artist, title: record.title, catalogId: record.catalogId, contentStatus: record.catalogId ? 'curated' : 'estimated' })
          this.saveAsset({ id: record.id, songId, kind: 'audio', relativePath: path.relative(userDataRoot, fullPath), originalName: record.originalName || record.storedName, mimeType: record.mimeType, sha256: fileDigest(fullPath), sizeBytes: stats.size, associationStatus: 'associated' })
          imported += 1
        }
      })
      return { imported, skipped }
    },
  }
}

module.exports = { CURRENT_SCHEMA_VERSION, createRiffPathDatabase }
