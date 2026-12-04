const mysql = require('mysql2/promise');

// [RULE: local-database.authority]
// [RULE: drafts.schema]

function parseJson(value, fallback) {
  try {
    const parsed = JSON.parse(String(value || ''));
    return parsed === undefined || parsed === null ? fallback : parsed;
  } catch (_) {
    return fallback;
  }
}

function text(value) {
  return value === undefined || value === null ? '' : String(value);
}

const UNKNOWN_CAPTION_ACTOR_NAME = 'unknown';
const UNKNOWN_CAPTION_ACTOR_CONTACT = '011-1670 8816';

function sqliteBindings(row) {
  return Object.fromEntries(Object.entries(row || {}).map(([key, value]) => [
    key,
    value === undefined ? null : value instanceof Date ? value.toISOString() : value,
  ]));
}

function numberOrNull(value, integer = false) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return integer ? Math.trunc(parsed) : parsed;
}

function draftExtraFields(extra) {
  const source = extra && typeof extra === 'object' && !Array.isArray(extra) ? extra : {};
  return {
    listing_type: text(source.listingType),
    price: numberOrNull(source.price),
    brand: text(source.make || source.brand),
    model: text(source.model),
    year: numberOrNull(source.year, true),
    mileage: numberOrNull(source.mileage, true),
    fuel_type: text(source.fuelType),
    transmission: text(source.transmission),
    location: text(source.location),
  };
}

function normalizedDraftRow(row) {
  const extra = parseJson(row.extra, {});
  const fields = draftExtraFields(extra);
  // [RULE: drafts.social-mode]
  const rawMode = text(row.mode).trim().toLowerCase();
  const mode = ['marketplace', 'social'].includes(rawMode) ? rawMode : 'group';
  if (mode === 'marketplace' && !fields.listing_type) fields.listing_type = 'vehicle';
  const description = mode === 'marketplace'
    ? text(extra.description || row.message)
    : text(row.message || extra.description);
  return {
    draft_id: row.id,
    title: text(row.name),
    mode,
    description,
    image: text(row.images || '[]'),
    ...fields,
    upload_date: text(row.savedAt) || null,
    status: text(row.status || 'Active') || 'Active',
  };
}

function runtimeDraftRow(row, runtime) {
  const savedExtra = parseJson(runtime?.extra, {});
  const mode = text(row.mode || 'group');
  const defaultListingType = mode === 'marketplace' ? 'vehicle' : '';
  const listingType = text(row.listing_type || savedExtra.listingType || defaultListingType);
  const defaultVehicleType = mode === 'marketplace' && listingType !== 'item' ? 'Motorcycle' : '';
  const extra = {
    ...savedExtra,
    listingType,
    vehicleType: text(savedExtra.vehicleType || defaultVehicleType),
    price: row.price === null || row.price === undefined ? savedExtra.price || '' : row.price,
    make: text(row.brand || savedExtra.make || savedExtra.brand),
    brand: text(row.brand || savedExtra.brand || savedExtra.make),
    model: text(row.model || savedExtra.model),
    year: row.year === null || row.year === undefined ? savedExtra.year || '' : row.year,
    mileage: row.mileage === null || row.mileage === undefined ? savedExtra.mileage || '' : row.mileage,
    fuelType: text(row.fuel_type || savedExtra.fuelType),
    transmission: text(row.transmission || savedExtra.transmission),
    location: text(row.location || savedExtra.location),
    description: text(row.description || savedExtra.description),
  };
  return {
    id: row.draft_id,
    savedAt: text(row.upload_date),
    name: text(row.title),
    account: runtime?.account || 'null',
    message: text(row.description),
    messageHtml: runtime?.messageHtml || '',
    images: text(row.image || '[]'),
    photoSource: runtime?.photoSource || '[]',
    groups: runtime?.groups || '[]',
    mode,
    extra: JSON.stringify(extra),
    status: text(row.status || 'Active'),
  };
}

function aiSocialContentRow(row) {
  const extra = parseJson(row.extra, {});
  const metadata = { ...extra };
  delete metadata.script;
  return {
    content_id: row.id,
    draft_id: row.id,
    title: text(row.name),
    caption: text(row.message),
    script: text(extra.script),
    asset_paths: text(row.images || '[]'),
    metadata: JSON.stringify(metadata),
    createdAt: text(row.savedAt),
    updatedAt: text(row.savedAt),
  };
}

function createMySqlLocalDatabase({
  db,
  host = process.env.MYSQL_HOST || '127.0.0.1',
  port = Number(process.env.MYSQL_PORT || 3306),
  user = process.env.MYSQL_USER || 'root',
  password = process.env.MYSQL_PASSWORD || '',
  database = process.env.MYSQL_DATABASE || 'fb_publisher',
} = {}) {
  if (!db || typeof db.prepare !== 'function') throw new Error('A runtime SQLite handle is required');
  if (!/^[A-Za-z0-9_]+$/.test(database)) throw new Error('MYSQL_DATABASE contains unsupported characters');

  let pool = null;

  async function createDraftRuntimeTable() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`DraftRuntime\` (
        draft_id BIGINT PRIMARY KEY,
        account LONGTEXT,
        groups LONGTEXT,
        messageHtml LONGTEXT,
        photoSource LONGTEXT,
        extra LONGTEXT,
        updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  }

  async function createAiSocialContentTable() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`AiSocialContent\` (
        content_id BIGINT PRIMARY KEY,
        draft_id BIGINT NOT NULL UNIQUE,
        title VARCHAR(100) NOT NULL,
        caption LONGTEXT NOT NULL,
        script LONGTEXT NOT NULL,
        asset_paths LONGTEXT NOT NULL,
        metadata LONGTEXT NOT NULL,
        createdAt VARCHAR(40) NOT NULL,
        updatedAt VARCHAR(40) NOT NULL,
        KEY idx_ai_social_updatedAt (updatedAt)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  }

  // [RULE: ai-caption.actors]
  async function createCaptionActorTable() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`CaptionActor\` (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        name VARCHAR(100) NOT NULL,
        whatsapp_url VARCHAR(2048) NOT NULL,
        createdAt VARCHAR(40) NOT NULL,
        updatedAt VARCHAR(40) NOT NULL,
        KEY idx_caption_actor_name (name)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  }

  // [RULE: ai-caption.actors]
  async function ensureUnknownCaptionActor() {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const [rows] = await pool.query('SELECT id FROM `CaptionActor` WHERE name=? ORDER BY id ASC LIMIT 1', [UNKNOWN_CAPTION_ACTOR_NAME]);
    if (rows.length) return getCaptionActor(rows[0].id);
    const now = new Date().toISOString();
    const [result] = await pool.query(
      'INSERT INTO `CaptionActor` (name, whatsapp_url, createdAt, updatedAt) VALUES (?, ?, ?, ?)',
      [UNKNOWN_CAPTION_ACTOR_NAME, UNKNOWN_CAPTION_ACTOR_CONTACT, now, now],
    );
    return getCaptionActor(result.insertId);
  }

  // [RULE: ai-caption.face-recognition]
  async function createCaptionActorFaceTable() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`CaptionActorFace\` (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        actor_id BIGINT NOT NULL,
        image_path VARCHAR(1024) NOT NULL,
        createdAt VARCHAR(40) NOT NULL,
        updatedAt VARCHAR(40) NOT NULL,
        UNIQUE KEY uq_caption_actor_face_path (actor_id, image_path),
        KEY idx_caption_actor_face_actor (actor_id),
        CONSTRAINT fk_caption_actor_face_actor FOREIGN KEY (actor_id) REFERENCES \`CaptionActor\` (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  }

  // [RULE: ai-caption.tags]
  async function createCaptionTagTable() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`CaptionTag\` (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        tag VARCHAR(100) NOT NULL,
        createdAt VARCHAR(40) NOT NULL,
        updatedAt VARCHAR(40) NOT NULL,
        KEY idx_caption_tag_tag (tag)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  }

  // [RULE: ai-caption.tags]
  async function ensureCaptionTagDuplicatesAllowed() {
    const [indexes] = await pool.query('SHOW INDEX FROM `CaptionTag`');
    const uniqueTagIndexes = indexes.filter(index => Number(index.Non_unique) === 0 && String(index.Key_name) !== 'PRIMARY' && String(index.Column_name) === 'tag');
    for (const index of uniqueTagIndexes) {
      const keyName = String(index.Key_name);
      if (!/^[A-Za-z0-9_]+$/.test(keyName)) continue;
      await pool.query(`ALTER TABLE \`CaptionTag\` DROP INDEX \`${keyName}\``);
    }
  }

  // [RULE: ai-caption.tag-connections]
  async function createCaptionTagConnectionTable() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`CaptionTagConnection\` (
        tag_id BIGINT NOT NULL,
        connected_tag_id BIGINT NOT NULL,
        PRIMARY KEY (tag_id, connected_tag_id),
        CONSTRAINT fk_caption_tag_connection_tag FOREIGN KEY (tag_id) REFERENCES \`CaptionTag\` (id) ON DELETE CASCADE,
        CONSTRAINT fk_caption_tag_connection_connected FOREIGN KEY (connected_tag_id) REFERENCES \`CaptionTag\` (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  }

  // [RULE: ai-caption.tag-tree]
  async function createCaptionTagTreeTable() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`CaptionTagTree\` (
        tag_id BIGINT PRIMARY KEY,
        parent_id BIGINT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        CONSTRAINT fk_caption_tag_tree_tag FOREIGN KEY (tag_id) REFERENCES \`CaptionTag\` (id) ON DELETE CASCADE,
        CONSTRAINT fk_caption_tag_tree_parent FOREIGN KEY (parent_id) REFERENCES \`CaptionTag\` (id) ON DELETE SET NULL,
        KEY idx_caption_tag_tree_parent (parent_id, sort_order)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  }

  async function listCaptionActors() {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const [rows] = await pool.query("SELECT a.id, a.name, a.whatsapp_url AS whatsappUrl, COUNT(f.id) AS faceCount FROM `CaptionActor` a LEFT JOIN `CaptionActorFace` f ON f.actor_id=a.id GROUP BY a.id, a.name, a.whatsapp_url ORDER BY CASE WHEN a.name='unknown' THEN 0 ELSE 1 END, a.name ASC, a.id ASC");
    return rows.map(row => ({ id: Number(row.id), name: text(row.name), whatsappUrl: text(row.whatsappUrl), faceCount: Number(row.faceCount) || 0 }));
  }

  // [RULE: ai-caption.actors]
  async function getUnknownCaptionActor() {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const [rows] = await pool.query('SELECT id, name, whatsapp_url AS whatsappUrl FROM `CaptionActor` WHERE name=? ORDER BY id ASC LIMIT 1', [UNKNOWN_CAPTION_ACTOR_NAME]);
    if (!rows.length) return null;
    return { id: Number(rows[0].id), name: text(rows[0].name), whatsappUrl: text(rows[0].whatsappUrl) };
  }

  // [RULE: ai-caption.face-recognition]
  async function listCaptionActorFaces(actorId) {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const normalizedActorId = Number(actorId);
    if (!Number.isSafeInteger(normalizedActorId) || normalizedActorId < 1) return [];
    const [rows] = await pool.query('SELECT id, actor_id AS actorId, image_path AS imagePath, createdAt, updatedAt FROM `CaptionActorFace` WHERE actor_id=? ORDER BY id ASC', [normalizedActorId]);
    return rows.map(row => ({
      id: Number(row.id),
      actorId: Number(row.actorId),
      imagePath: text(row.imagePath),
      createdAt: text(row.createdAt),
      updatedAt: text(row.updatedAt),
    }));
  }

  // [RULE: ai-caption.face-recognition]
  async function saveCaptionActorFace({ actorId, imagePath }) {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const normalizedActorId = Number(actorId);
    if (!Number.isSafeInteger(normalizedActorId) || normalizedActorId < 1) return null;
    const now = new Date().toISOString();
    await pool.query(
      'INSERT INTO `CaptionActorFace` (actor_id, image_path, createdAt, updatedAt) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE updatedAt=VALUES(updatedAt)',
      [normalizedActorId, imagePath, now, now],
    );
    const [rows] = await pool.query('SELECT id, actor_id AS actorId, image_path AS imagePath, createdAt, updatedAt FROM `CaptionActorFace` WHERE actor_id=? AND image_path=? LIMIT 1', [normalizedActorId, imagePath]);
    if (!rows.length) return null;
    return {
      id: Number(rows[0].id),
      actorId: Number(rows[0].actorId),
      imagePath: text(rows[0].imagePath),
      createdAt: text(rows[0].createdAt),
      updatedAt: text(rows[0].updatedAt),
    };
  }

  // [RULE: ai-caption.face-recognition]
  async function getCaptionActorFace(id) {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const faceId = Number(id);
    if (!Number.isSafeInteger(faceId) || faceId < 1) return null;
    const [rows] = await pool.query('SELECT id, actor_id AS actorId, image_path AS imagePath FROM `CaptionActorFace` WHERE id=? LIMIT 1', [faceId]);
    if (!rows.length) return null;
    return { id: faceId, actorId: Number(rows[0].actorId), imagePath: text(rows[0].imagePath) };
  }

  // [RULE: ai-caption.face-recognition]
  async function deleteCaptionActorFace(id) {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const faceId = Number(id);
    if (!Number.isSafeInteger(faceId) || faceId < 1) return null;
    const [rows] = await pool.query('SELECT id, actor_id AS actorId, image_path AS imagePath FROM `CaptionActorFace` WHERE id=? LIMIT 1', [faceId]);
    if (!rows.length) return null;
    const [result] = await pool.query('DELETE FROM `CaptionActorFace` WHERE id=?', [faceId]);
    return result.affectedRows ? { id: faceId, actorId: Number(rows[0].actorId), imagePath: text(rows[0].imagePath) } : null;
  }

  async function getCaptionActor(id) {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const actorId = Number(id);
    if (!Number.isSafeInteger(actorId) || actorId < 1) return null;
    const [rows] = await pool.query('SELECT id, name, whatsapp_url AS whatsappUrl FROM `CaptionActor` WHERE id=? LIMIT 1', [actorId]);
    if (!rows.length) return null;
    return { id: Number(rows[0].id), name: text(rows[0].name), whatsappUrl: text(rows[0].whatsappUrl) };
  }

  async function saveCaptionActor({ id, name, whatsappUrl }) {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const now = new Date().toISOString();
    const actorId = Number(id);
    if (Number.isSafeInteger(actorId) && actorId > 0) {
      const [result] = await pool.query('UPDATE `CaptionActor` SET name=?, whatsapp_url=?, updatedAt=? WHERE id=?', [name, whatsappUrl, now, actorId]);
      if (!result.affectedRows) return null;
      return getCaptionActor(actorId);
    }
    const [result] = await pool.query('INSERT INTO `CaptionActor` (name, whatsapp_url, createdAt, updatedAt) VALUES (?, ?, ?, ?)', [name, whatsappUrl, now, now]);
    return getCaptionActor(result.insertId);
  }

  async function deleteCaptionActor(id) {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const actorId = Number(id);
    if (!Number.isSafeInteger(actorId) || actorId < 1) return false;
    const [result] = await pool.query('DELETE FROM `CaptionActor` WHERE id=?', [actorId]);
    return Boolean(result.affectedRows);
  }

  // [RULE: ai-caption.tags]
  async function listCaptionTags() {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const [rows] = await pool.query('SELECT id, tag FROM `CaptionTag` ORDER BY tag ASC, id ASC');
    return rows.map(row => ({ id: Number(row.id), tag: text(row.tag) }));
  }

  // [RULE: ai-caption.tags]
  async function saveCaptionTag({ id, tag }) {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const now = new Date().toISOString();
    const tagId = Number(id);
    if (Number.isSafeInteger(tagId) && tagId > 0) {
      const [result] = await pool.query('UPDATE `CaptionTag` SET tag=?, updatedAt=? WHERE id=?', [tag, now, tagId]);
      if (!result.affectedRows) return null;
      const [rows] = await pool.query('SELECT id, tag FROM `CaptionTag` WHERE id=? LIMIT 1', [tagId]);
      return rows.length ? { id: Number(rows[0].id), tag: text(rows[0].tag) } : null;
    }
    const [result] = await pool.query('INSERT INTO `CaptionTag` (tag, createdAt, updatedAt) VALUES (?, ?, ?)', [tag, now, now]);
    await pool.query('INSERT IGNORE INTO `CaptionTagTree` (tag_id, parent_id, sort_order) VALUES (?, NULL, 0)', [result.insertId]);
    const [rows] = await pool.query('SELECT id, tag FROM `CaptionTag` WHERE id=? LIMIT 1', [result.insertId]);
    return rows.length ? { id: Number(rows[0].id), tag: text(rows[0].tag) } : null;
  }

  // [RULE: ai-caption.tags]
  async function deleteCaptionTag(id) {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const tagId = Number(id);
    if (!Number.isSafeInteger(tagId) || tagId < 1) return false;
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [tagRows] = await connection.query('SELECT id FROM `CaptionTag` WHERE id=? LIMIT 1', [tagId]);
      if (!tagRows.length) { await connection.rollback(); return false; }
      const [[treeRow]] = await connection.query('SELECT parent_id AS parentId FROM `CaptionTagTree` WHERE tag_id=? LIMIT 1', [tagId]);
      await connection.query('UPDATE `CaptionTagTree` SET parent_id=? WHERE parent_id=?', [treeRow?.parentId ?? null, tagId]);
      const [result] = await connection.query('DELETE FROM `CaptionTag` WHERE id=?', [tagId]);
      await connection.commit();
      return Boolean(result.affectedRows);
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  // [RULE: ai-caption.tag-tree]
  async function listCaptionTagTree() {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const [rows] = await pool.query('SELECT tag_id AS tagId, parent_id AS parentId, sort_order AS `order` FROM `CaptionTagTree` ORDER BY parent_id IS NOT NULL ASC, parent_id ASC, sort_order ASC, tag_id ASC');
    return rows.map(row => ({ tagId: Number(row.tagId), parentId: row.parentId === null ? null : Number(row.parentId), order: Number(row.order) || 0 }));
  }

  // [RULE: ai-caption.tag-tree]
  async function saveCaptionTagTree(nodes) {
    if (!pool) throw new Error('MySQL local database is not initialized');
    if (!Array.isArray(nodes)) throw new Error('Tree nodes must be an array');
    const normalized = nodes.map(node => ({
      tagId: Number(node?.tagId),
      parentId: node?.parentId === null || node?.parentId === undefined || node?.parentId === '' ? null : Number(node.parentId),
      order: Number.isSafeInteger(Number(node?.order)) && Number(node.order) >= 0 ? Number(node.order) : 0,
    }));
    const ids = new Set(normalized.map(node => node.tagId));
    if (normalized.some(node => !Number.isSafeInteger(node.tagId) || node.tagId < 1 || (node.parentId !== null && (!Number.isSafeInteger(node.parentId) || node.parentId < 1 || node.parentId === node.tagId))) || ids.size !== normalized.length) throw new Error('Tree nodes contain invalid or duplicate tag IDs');
    const parentById = new Map(normalized.map(node => [node.tagId, node.parentId]));
    normalized.forEach(node => {
      const seen = new Set([node.tagId]);
      let current = node.parentId;
      while (current !== null) {
        if (seen.has(current)) throw new Error('Tag tree contains a cycle');
        seen.add(current);
        current = parentById.get(current) ?? null;
      }
    });
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      if (normalized.length) {
        const placeholders = normalized.map(() => '?').join(',');
        const [tags] = await connection.query('SELECT id FROM `CaptionTag` WHERE id IN (' + placeholders + ')', normalized.map(node => node.tagId));
        if (tags.length !== normalized.length) throw new Error('Tree nodes must reference existing tags');
      }
      for (const node of normalized) await connection.query('INSERT INTO `CaptionTagTree` (tag_id, parent_id, sort_order) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE parent_id=VALUES(parent_id), sort_order=VALUES(sort_order)', [node.tagId, node.parentId, node.order]);
      await connection.commit();
      return listCaptionTagTree();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  function captionTagConnectionPair(tagId, connectedTagId) {
    const left = Number(tagId);
    const right = Number(connectedTagId);
    if (!Number.isSafeInteger(left) || left < 1 || !Number.isSafeInteger(right) || right < 1 || left === right) return null;
    return left < right ? [left, right] : [right, left];
  }

  // [RULE: ai-caption.tag-connections]
  async function listCaptionTagConnections() {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const [rows] = await pool.query('SELECT tag_id AS tagId, connected_tag_id AS connectedTagId FROM `CaptionTagConnection` ORDER BY tag_id ASC, connected_tag_id ASC');
    return rows.map(row => ({ tagId: Number(row.tagId), connectedTagId: Number(row.connectedTagId) }));
  }

  // [RULE: ai-caption.tag-connections]
  async function saveCaptionTagConnection({ tagId, connectedTagId }) {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const pair = captionTagConnectionPair(tagId, connectedTagId);
    if (!pair) throw new Error('Two different valid tag IDs are required');
    const [tags] = await pool.query('SELECT id FROM `CaptionTag` WHERE id IN (?, ?)', pair);
    if (tags.length !== 2) throw new Error('Both tags must exist before they can be connected');
    await pool.query('INSERT IGNORE INTO `CaptionTagConnection` (tag_id, connected_tag_id) VALUES (?, ?)', pair);
    return { tagId: pair[0], connectedTagId: pair[1] };
  }

  // [RULE: ai-caption.tag-connections]
  async function deleteCaptionTagConnection({ tagId, connectedTagId }) {
    if (!pool) throw new Error('MySQL local database is not initialized');
    const pair = captionTagConnectionPair(tagId, connectedTagId);
    if (!pair) return false;
    const [result] = await pool.query('DELETE FROM `CaptionTagConnection` WHERE tag_id=? AND connected_tag_id=?', pair);
    return Boolean(result.affectedRows);
  }

  async function createNormalizedDraftTable(tableName = 'Draft') {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`${tableName}\` (
        draft_id BIGINT PRIMARY KEY,
        title TEXT,
        mode VARCHAR(32),
        description LONGTEXT,
        image LONGTEXT,
        listing_type VARCHAR(64),
        price DECIMAL(12,2) NULL,
        brand VARCHAR(191),
        model VARCHAR(191),
        year INT NULL,
        mileage INT NULL,
        fuel_type VARCHAR(64) NULL,
        transmission VARCHAR(64) NULL,
        location TEXT,
        upload_date TEXT,
        status VARCHAR(32)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  }

  async function ensureDraftSchema() {
    const [existingTables] = await pool.query("SHOW TABLES LIKE 'Draft'");
    if (!existingTables.length) {
      await createNormalizedDraftTable();
      await createDraftRuntimeTable();
      return;
    }

    const [columns] = await pool.query('SHOW COLUMNS FROM `Draft`');
    const columnNames = new Set(columns.map(column => String(column.Field).toLowerCase()));
    const normalizedCore = ['draft_id', 'title', 'mode', 'description', 'image', 'listing_type', 'price', 'brand', 'model', 'year', 'mileage', 'location', 'upload_date', 'status'];
    await createDraftRuntimeTable();
    if (normalizedCore.every(column => columnNames.has(column))) {
      if (!columnNames.has('fuel_type')) await pool.query('ALTER TABLE `Draft` ADD COLUMN fuel_type VARCHAR(64) NULL AFTER mileage');
      if (!columnNames.has('transmission')) await pool.query('ALTER TABLE `Draft` ADD COLUMN transmission VARCHAR(64) NULL AFTER fuel_type');
      await pool.query("UPDATE `Draft` SET listing_type='vehicle' WHERE mode='marketplace' AND COALESCE(listing_type, '')=''");
      const [rows] = await pool.query(`SELECT d.draft_id, d.fuel_type, d.transmission, r.extra
        FROM \`Draft\` d LEFT JOIN \`DraftRuntime\` r ON r.draft_id = d.draft_id
        WHERE d.fuel_type IS NULL OR d.fuel_type='' OR d.transmission IS NULL OR d.transmission=''`);
      for (const row of rows) {
        const extra = parseJson(row.extra, {});
        await pool.query('UPDATE `Draft` SET fuel_type=?, transmission=? WHERE draft_id=?', [
          row.fuel_type || text(extra.fuelType) || null,
          row.transmission || text(extra.transmission) || null,
          row.draft_id,
        ]);
      }
      return;
    }

    const [legacyRows] = await pool.query('SELECT * FROM `Draft` ORDER BY id ASC');
    const legacyName = `Draft_legacy_${new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14)}`;
    await pool.query(`RENAME TABLE \`Draft\` TO \`${legacyName}\``);

    for (const row of legacyRows) {
      const normalized = normalizedDraftRow(row);
      await pool.query(`INSERT INTO \`DraftRuntime\`
        (draft_id, account, groups, messageHtml, photoSource, extra)
        VALUES (?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE account=VALUES(account), groups=VALUES(groups), messageHtml=VALUES(messageHtml), photoSource=VALUES(photoSource), extra=VALUES(extra)`, [
        row.id,
        row.account || 'null',
        row.groups || '[]',
        row.messageHtml || '',
        row.photoSource || '[]',
        row.extra || '{}',
      ]);
    }

    const rebuiltName = `Draft_rebuilt_${Date.now()}`;
    await createNormalizedDraftTable(rebuiltName);
    for (const row of legacyRows) {
      const normalized = normalizedDraftRow(row);
      await pool.query(`INSERT INTO \`${rebuiltName}\`
        (draft_id, title, mode, description, image, listing_type, price, brand, model, year, mileage, fuel_type, transmission, location, upload_date, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
        normalized.draft_id,
        normalized.title,
        normalized.mode,
        normalized.description,
        normalized.image,
        normalized.listing_type,
        normalized.price,
        normalized.brand,
        normalized.model,
        normalized.year,
        normalized.mileage,
        normalized.fuel_type || null,
        normalized.transmission || null,
        normalized.location,
        normalized.upload_date,
        normalized.status,
      ]);
    }
    await pool.query(`RENAME TABLE \`${rebuiltName}\` TO \`Draft\``);
  }

  async function repairMarketplaceRuntimeDefaults() {
    const [rows] = await pool.query(`SELECT d.draft_id, d.mode, d.listing_type, d.fuel_type, d.transmission,
      r.draft_id AS runtime_id, r.extra
      FROM \`Draft\` d LEFT JOIN \`DraftRuntime\` r ON r.draft_id = d.draft_id
      WHERE d.mode='marketplace'`);
    for (const row of rows) {
      const extra = parseJson(row.extra, {});
      const listingType = text(row.listing_type || extra.listingType || 'vehicle').toLowerCase() === 'item' ? 'item' : 'vehicle';
      const vehicleType = listingType === 'vehicle' ? text(extra.vehicleType || 'Motorcycle') : '';
      const nextExtra = {
        ...extra,
        listingType,
        vehicleType,
        fuelType: text(row.fuel_type || extra.fuelType),
        transmission: text(row.transmission || extra.transmission),
      };
      if (!row.fuel_type && nextExtra.fuelType) {
        await pool.query('UPDATE `Draft` SET fuel_type=? WHERE draft_id=?', [nextExtra.fuelType, row.draft_id]);
      }
      if (!row.transmission && nextExtra.transmission) {
        await pool.query('UPDATE `Draft` SET transmission=? WHERE draft_id=?', [nextExtra.transmission, row.draft_id]);
      }
      if (row.runtime_id === null) {
        await pool.query(`INSERT INTO \`DraftRuntime\`
          (draft_id, account, groups, messageHtml, photoSource, extra)
          VALUES (?, 'null', '[]', '', '[]', ?)`, [row.draft_id, JSON.stringify(nextExtra)]);
      } else if (JSON.stringify(extra) !== JSON.stringify(nextExtra)) {
        await pool.query('UPDATE `DraftRuntime` SET extra=? WHERE draft_id=?', [JSON.stringify(nextExtra), row.draft_id]);
      }
    }
  }

  async function initialize() {
    const bootstrap = await mysql.createConnection({ host, port, user, password });
    await bootstrap.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await bootstrap.end();
    pool = mysql.createPool({
      host,
      port,
      user,
      password,
      database,
      waitForConnections: true,
      connectionLimit: 4,
      charset: 'utf8mb4',
      multipleStatements: true,
    });
    await ensureDraftSchema();
    await createAiSocialContentTable();
    await createCaptionActorTable();
    await ensureUnknownCaptionActor();
    await createCaptionActorFaceTable();
    await createCaptionTagTable();
    await ensureCaptionTagDuplicatesAllowed();
    await createCaptionTagConnectionTable();
    await createCaptionTagTreeTable();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`Schedule\` (
        id BIGINT PRIMARY KEY,
        retryOf BIGINT NULL,
        draftId BIGINT,
        runAt BIGINT,
        status VARCHAR(32),
        createdAt TEXT,
        snapshot LONGTEXT,
        waitSec INT,
        recoveryState VARCHAR(128),
        recoveryAt BIGINT,
        finishedAt BIGINT,
        updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      CREATE TABLE IF NOT EXISTS \`Groups\` (
        id VARCHAR(191) PRIMARY KEY,
        group_name TEXT,
        group_url TEXT,
        gid VARCHAR(191),
        account LONGTEXT,
        groups_list TEXT,
        linked_account_name TEXT,
        status VARCHAR(32),
        members TEXT,
        private TINYINT,
        type VARCHAR(64),
        sectionId VARCHAR(191),
        folderId VARCHAR(191),
        payload LONGTEXT,
        updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      CREATE TABLE IF NOT EXISTS \`Account\` (
        id VARCHAR(191) PRIMARY KEY,
        fb_account TEXT,
        password TEXT,
        notes TEXT,
        proxy_agent TEXT,
        two_fa_passkey TEXT,
        cookie LONGTEXT,
        name TEXT,
        email TEXT,
        fb_name TEXT,
        status VARCHAR(32),
        payload LONGTEXT,
        updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      CREATE TABLE IF NOT EXISTS \`History\` (
        id BIGINT PRIMARY KEY,
        at TEXT,
        source VARCHAR(64),
        mode VARCHAR(32),
        name TEXT,
        account TEXT,
        excerpt TEXT,
        message LONGTEXT,
        images LONGTEXT,
        photoSource LONGTEXT,
        extra LONGTEXT,
        status VARCHAR(32),
        dryRun TINYINT,
        waitSec INT,
        error TEXT,
        groups LONGTEXT,
        updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      CREATE TABLE IF NOT EXISTS \`PublishPlan\` (
        id VARCHAR(64) PRIMARY KEY, sourceDraftId BIGINT NULL UNIQUE, name TEXT,
        createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, currentVersionId VARCHAR(64) NOT NULL DEFAULT '',
        status VARCHAR(32) NOT NULL DEFAULT 'Active'
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      CREATE TABLE IF NOT EXISTS \`PublishPlanVersion\` (
        id VARCHAR(64) PRIMARY KEY, planId VARCHAR(64) NOT NULL, versionNo INT NOT NULL,
        createdAt TEXT NOT NULL, snapshot LONGTEXT NOT NULL, UNIQUE KEY uq_plan_version (planId, versionNo),
        KEY idx_plan_version_plan (planId, versionNo)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      CREATE TABLE IF NOT EXISTS \`PublishResult\` (
        id VARCHAR(64) PRIMARY KEY, planId VARCHAR(64) NOT NULL, versionId VARCHAR(64) NOT NULL,
        historyId BIGINT NULL, scheduleId BIGINT NULL, accountId VARCHAR(191) NOT NULL DEFAULT '',
        accountName TEXT, publishedAt VARCHAR(40) NOT NULL, mode VARCHAR(32) NOT NULL DEFAULT 'group',
        targetName TEXT, targetUrl TEXT, postUrl TEXT, linkStatus VARCHAR(32) NOT NULL DEFAULT 'not_captured',
        status VARCHAR(32) NOT NULL DEFAULT 'unknown', error TEXT, snapshot LONGTEXT,
        KEY idx_publish_result_plan (planId, publishedAt), KEY idx_publish_result_history (historyId)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      CREATE TABLE IF NOT EXISTS \`PublishMetricSnapshot\` (
        id VARCHAR(64) PRIMARY KEY, publicationId VARCHAR(64) NOT NULL, fetchedAt VARCHAR(40) NOT NULL,
        source VARCHAR(64) NOT NULL DEFAULT 'account-window', status VARCHAR(32) NOT NULL DEFAULT 'not_available',
        reactions BIGINT NULL, comments BIGINT NULL, shares BIGINT NULL, views BIGINT NULL, error TEXT,
        KEY idx_publish_metric_publication (publicationId, fetchedAt)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    const [scheduleColumns] = await pool.query('SHOW COLUMNS FROM `Schedule`');
    if (!scheduleColumns.some(column => String(column.Field).toLowerCase() === 'retryof')) {
      await pool.query('ALTER TABLE `Schedule` ADD COLUMN retryOf BIGINT NULL AFTER id');
    }
    await pool.query(`
      -- [RULE: publisher.group-lists]
      CREATE TABLE IF NOT EXISTS \`GroupLists\` (
        id VARCHAR(64) PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        createdAt VARCHAR(40) NOT NULL,
        updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      CREATE TABLE IF NOT EXISTS \`GroupListGroups\` (
        listId VARCHAR(64) NOT NULL,
        groupId VARCHAR(191) NOT NULL,
        position INT NOT NULL DEFAULT 0,
        PRIMARY KEY (listId, groupId),
        KEY idx_group_list_groups_group (groupId)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    return { database, host, port };
  }

  function loadRuntime() {
    const drafts = db.prepare('SELECT * FROM drafts').all();
    const schedules = db.prepare('SELECT * FROM schedules').all();
    const groups = db.prepare('SELECT * FROM groups').all();
    const groupLists = db.prepare('SELECT * FROM group_lists ORDER BY createdAt, id').all();
    const groupListGroups = db.prepare('SELECT * FROM group_list_groups ORDER BY listId, position, groupId').all();
    const accounts = db.prepare('SELECT * FROM accounts').all();
    const history = db.prepare('SELECT * FROM history').all();
    const publishPlans = db.prepare('SELECT * FROM publish_plans').all();
    const publishPlanVersions = db.prepare('SELECT * FROM publish_plan_versions').all();
    const publishResults = db.prepare('SELECT * FROM publish_results').all();
    const publishMetricSnapshots = db.prepare('SELECT * FROM publish_metric_snapshots').all();
    return { drafts, schedules, groups, groupLists, groupListGroups, accounts, history, publishPlans, publishPlanVersions, publishResults, publishMetricSnapshots };
  }

  async function loadIntoRuntime() {
    if (!pool) throw new Error('MySQL local database is not initialized');
    await repairMarketplaceRuntimeDefaults();
    const [drafts] = await pool.query(`SELECT d.*, r.account, r.groups, r.messageHtml, r.photoSource, r.extra
      FROM \`Draft\` d LEFT JOIN \`DraftRuntime\` r ON r.draft_id = d.draft_id ORDER BY d.draft_id ASC`);
    const [schedules] = await pool.query('SELECT * FROM `Schedule` ORDER BY id ASC');
    const [groups] = await pool.query('SELECT * FROM `Groups` ORDER BY updatedAt ASC, id ASC');
    const [groupLists] = await pool.query('SELECT id, name, createdAt FROM `GroupLists` ORDER BY createdAt, id');
    const [groupListGroups] = await pool.query('SELECT listId, groupId, position FROM `GroupListGroups` ORDER BY listId, position, groupId');
    const [accounts] = await pool.query('SELECT * FROM `Account` ORDER BY updatedAt ASC, id ASC');
    const [history] = await pool.query('SELECT * FROM `History` ORDER BY id ASC');
    const [publishPlans] = await pool.query('SELECT * FROM `PublishPlan` ORDER BY createdAt, id');
    const [publishPlanVersions] = await pool.query('SELECT * FROM `PublishPlanVersion` ORDER BY planId, versionNo');
    const [publishResults] = await pool.query('SELECT * FROM `PublishResult` ORDER BY publishedAt, id');
    const [publishMetricSnapshots] = await pool.query('SELECT * FROM `PublishMetricSnapshot` ORDER BY fetchedAt, id');
    const replace = db.transaction(() => {
      ['drafts', 'schedules', 'groups', 'group_lists', 'group_list_groups', 'accounts', 'history', 'publish_plans', 'publish_plan_versions', 'publish_results', 'publish_metric_snapshots'].forEach(table => db.prepare(`DELETE FROM ${table}`).run());
      const draftInsert = db.prepare(`INSERT OR REPLACE INTO drafts
        (id, savedAt, name, account, message, messageHtml, images, photoSource, groups, mode, extra, status)
        VALUES (@id, @savedAt, @name, @account, @message, @messageHtml, @images, @photoSource, @groups, @mode, @extra, @status)`);
      drafts.forEach(row => draftInsert.run(sqliteBindings(runtimeDraftRow(row, row))));
      const scheduleInsert = db.prepare(`INSERT OR REPLACE INTO schedules
        (id, retryOf, draftId, runAt, status, createdAt, snapshot, waitSec, recoveryState, recoveryAt, finishedAt)
        VALUES (@id, @retryOf, @draftId, @runAt, @status, @createdAt, @snapshot, @waitSec, @recoveryState, @recoveryAt, @finishedAt)`);
      schedules.forEach(row => scheduleInsert.run(sqliteBindings(row)));
      const groupInsert = db.prepare(`INSERT OR REPLACE INTO groups
        (id, group_name, group_url, gid, account, groups_list, linked_account_name, status, members, private, type, sectionId, folderId, payload, updatedAt)
        VALUES (@id, @group_name, @group_url, @gid, @account, @groups_list, @linked_account_name, @status, @members, @private, @type, @sectionId, @folderId, @payload, @updatedAt)`);
      groups.forEach(row => groupInsert.run(sqliteBindings({ ...row, payload: row.payload || JSON.stringify({ id: row.id, name: row.group_name, url: row.group_url, gid: row.gid, accounts: parseJson(row.account, []) }) })));
      const groupListInsert = db.prepare('INSERT OR REPLACE INTO group_lists (id, name, createdAt) VALUES (@id, @name, @createdAt)');
      groupLists.forEach(row => groupListInsert.run(sqliteBindings(row)));
      const groupListGroupInsert = db.prepare('INSERT OR REPLACE INTO group_list_groups (listId, groupId, position) VALUES (@listId, @groupId, @position)');
      groupListGroups.forEach(row => groupListGroupInsert.run(sqliteBindings(row)));
      const accountInsert = db.prepare(`INSERT OR REPLACE INTO accounts
        (id, fb_account, password, notes, proxy_agent, two_fa_passkey, cookie, name, email, fb_name, status, payload, updatedAt)
        VALUES (@id, @fb_account, @password, @notes, @proxy_agent, @two_fa_passkey, @cookie, @name, @email, @fb_name, @status, @payload, @updatedAt)`);
      accounts.forEach(row => accountInsert.run(sqliteBindings({ ...row, payload: row.payload || JSON.stringify({ id: row.id, name: row.name, email: row.email, fbName: row.fb_name, status: row.status }) })));
      const historyInsert = db.prepare(`INSERT OR REPLACE INTO history
        (id, at, source, mode, name, account, excerpt, message, images, photoSource, extra, status, dryRun, waitSec, error, groups)
        VALUES (@id, @at, @source, @mode, @name, @account, @excerpt, @message, @images, @photoSource, @extra, @status, @dryRun, @waitSec, @error, @groups)`);
      history.forEach(row => historyInsert.run(sqliteBindings({ ...row, photoSource: row.photoSource || '[]' })));
      const planInsert = db.prepare(`INSERT OR REPLACE INTO publish_plans
        (id, sourceDraftId, name, createdAt, updatedAt, currentVersionId, status)
        VALUES (@id, @sourceDraftId, @name, @createdAt, @updatedAt, @currentVersionId, @status)`);
      publishPlans.forEach(row => planInsert.run(sqliteBindings(row)));
      const versionInsert = db.prepare(`INSERT OR REPLACE INTO publish_plan_versions
        (id, planId, versionNo, createdAt, snapshot) VALUES (@id, @planId, @versionNo, @createdAt, @snapshot)`);
      publishPlanVersions.forEach(row => versionInsert.run(sqliteBindings(row)));
      const resultInsert = db.prepare(`INSERT OR REPLACE INTO publish_results
        (id, planId, versionId, historyId, scheduleId, accountId, accountName, publishedAt, mode, targetName, targetUrl, postUrl, linkStatus, status, error, snapshot)
        VALUES (@id, @planId, @versionId, @historyId, @scheduleId, @accountId, @accountName, @publishedAt, @mode, @targetName, @targetUrl, @postUrl, @linkStatus, @status, @error, @snapshot)`);
      publishResults.forEach(row => resultInsert.run(sqliteBindings(row)));
      const metricInsert = db.prepare(`INSERT OR REPLACE INTO publish_metric_snapshots
        (id, publicationId, fetchedAt, source, status, reactions, comments, shares, views, error)
        VALUES (@id, @publicationId, @fetchedAt, @source, @status, @reactions, @comments, @shares, @views, @error)`);
      publishMetricSnapshots.forEach(row => metricInsert.run(sqliteBindings(row)));
    });
    replace();
    return { drafts: drafts.length, schedules: schedules.length, groups: groups.length, groupLists: groupLists.length, groupListGroups: groupListGroups.length, accounts: accounts.length, history: history.length, publishPlans: publishPlans.length, publishPlanVersions: publishPlanVersions.length, publishResults: publishResults.length, publishMetricSnapshots: publishMetricSnapshots.length };
  }

  async function syncAll() {
    if (!pool) return;
      const runtime = loadRuntime();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query('DELETE FROM `DraftRuntime`');
      await connection.query('DELETE FROM `Draft`');
      await connection.query('DELETE FROM `AiSocialContent`');
      for (const row of runtime.drafts) {
        const normalized = normalizedDraftRow(row);
        await connection.query(`INSERT INTO \`Draft\`
          (draft_id, title, mode, description, image, listing_type, price, brand, model, year, mileage, fuel_type, transmission, location, upload_date, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
          normalized.draft_id,
          normalized.title,
          normalized.mode,
          normalized.description,
          normalized.image,
          normalized.listing_type,
          normalized.price,
          normalized.brand,
          normalized.model,
          normalized.year,
          normalized.mileage,
          normalized.fuel_type || null,
          normalized.transmission || null,
          normalized.location,
          normalized.upload_date,
          normalized.status,
        ]);
        await connection.query(`INSERT INTO \`DraftRuntime\`
          (draft_id, account, groups, messageHtml, photoSource, extra)
          VALUES (?, ?, ?, ?, ?, ?)`, [row.id, row.account || 'null', row.groups || '[]', row.messageHtml || '', row.photoSource || '[]', row.extra || '{}']);
        if (row.mode === 'social') {
          const content = aiSocialContentRow(row);
          await connection.query(`INSERT INTO \`AiSocialContent\`
            (content_id, draft_id, title, caption, script, asset_paths, metadata, createdAt, updatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
            content.content_id,
            content.draft_id,
            content.title,
            content.caption,
            content.script,
            content.asset_paths,
            content.metadata,
            content.createdAt,
            content.updatedAt,
          ]);
        }
      }
      await connection.query('DELETE FROM `Schedule`');
      for (const row of runtime.schedules) await connection.query(`INSERT INTO \`Schedule\`
        (id, retryOf, draftId, runAt, status, createdAt, snapshot, waitSec, recoveryState, recoveryAt, finishedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [row.id, row.retryOf, row.draftId, row.runAt, row.status, row.createdAt, row.snapshot, row.waitSec, row.recoveryState, row.recoveryAt, row.finishedAt]);
      await connection.query('DELETE FROM `Groups`');
      for (const row of runtime.groups) await connection.query(`INSERT INTO \`Groups\`
        (id, group_name, group_url, gid, account, groups_list, linked_account_name, status, members, private, type, sectionId, folderId, payload)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [row.id, row.group_name, row.group_url, row.gid, row.account, row.groups_list, row.linked_account_name, row.status, row.members, row.private, row.type, row.sectionId, row.folderId, row.payload]);
      await connection.query('DELETE FROM `GroupListGroups`');
      await connection.query('DELETE FROM `GroupLists`');
      for (const row of runtime.groupLists) await connection.query('INSERT INTO `GroupLists` (id, name, createdAt) VALUES (?, ?, ?)', [row.id, row.name, row.createdAt]);
      for (const row of runtime.groupListGroups) await connection.query('INSERT INTO `GroupListGroups` (listId, groupId, position) VALUES (?, ?, ?)', [row.listId, row.groupId, row.position]);
      await connection.query('DELETE FROM `Account`');
      for (const row of runtime.accounts) await connection.query(`INSERT INTO \`Account\`
        (id, fb_account, password, notes, proxy_agent, two_fa_passkey, cookie, name, email, fb_name, status, payload)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [row.id, row.fb_account, row.password, row.notes, row.proxy_agent, row.two_fa_passkey, row.cookie, row.name, row.email, row.fb_name, row.status, row.payload]);
      await connection.query('DELETE FROM `History`');
      for (const row of runtime.history) await connection.query(`INSERT INTO \`History\`
        (id, at, source, mode, name, account, excerpt, message, images, photoSource, extra, status, dryRun, waitSec, error, groups)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [row.id, row.at, row.source, row.mode, row.name, row.account, row.excerpt, row.message, row.images, row.photoSource || '[]', row.extra, row.status, row.dryRun, row.waitSec, row.error, row.groups]);
      for (const row of runtime.publishMetricSnapshots) await connection.query(`INSERT INTO \`PublishMetricSnapshot\`
        (id, publicationId, fetchedAt, source, status, reactions, comments, shares, views, error)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE id=VALUES(id)`, [row.id, row.publicationId, row.fetchedAt, row.source, row.status, row.reactions, row.comments, row.shares, row.views, row.error]);
      for (const row of runtime.publishResults) await connection.query(`INSERT INTO \`PublishResult\`
        (id, planId, versionId, historyId, scheduleId, accountId, accountName, publishedAt, mode, targetName, targetUrl, postUrl, linkStatus, status, error, snapshot)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE postUrl=VALUES(postUrl), linkStatus=VALUES(linkStatus)`, [row.id, row.planId, row.versionId, row.historyId, row.scheduleId, row.accountId, row.accountName, row.publishedAt, row.mode, row.targetName, row.targetUrl, row.postUrl, row.linkStatus, row.status, row.error, row.snapshot]);
      for (const row of runtime.publishPlanVersions) await connection.query(`INSERT INTO \`PublishPlanVersion\`
        (id, planId, versionNo, createdAt, snapshot) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE id=VALUES(id)`, [row.id, row.planId, row.versionNo, row.createdAt, row.snapshot]);
      for (const row of runtime.publishPlans) await connection.query(`INSERT INTO \`PublishPlan\`
        (id, sourceDraftId, name, createdAt, updatedAt, currentVersionId, status) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE name=VALUES(name), updatedAt=VALUES(updatedAt), currentVersionId=VALUES(currentVersionId), status=VALUES(status)`, [row.id, row.sourceDraftId, row.name, row.createdAt, row.updatedAt, row.currentVersionId, row.status]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  let pending = Promise.resolve();
  function queueSync() {
    pending = pending.then(() => syncAll()).catch(error => {
      console.error('❌ MySQL local database sync failed:', error.message);
    });
    return pending;
  }

  return { initialize, loadIntoRuntime, queueSync, syncAll, listCaptionActors, getCaptionActor, getUnknownCaptionActor, saveCaptionActor, deleteCaptionActor, listCaptionActorFaces, getCaptionActorFace, saveCaptionActorFace, deleteCaptionActorFace, listCaptionTags, saveCaptionTag, deleteCaptionTag, listCaptionTagConnections, saveCaptionTagConnection, deleteCaptionTagConnection, listCaptionTagTree, saveCaptionTagTree, database };
}

module.exports = { createMySqlLocalDatabase };
