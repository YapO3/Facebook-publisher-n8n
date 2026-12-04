const mysql = require('mysql2/promise');
require('dotenv').config();

const SOURCE_DATABASE = String(process.env.SCHEDULE_COPY_SOURCE_DATABASE || 'fb_publisher_n8n_2').trim();
const TARGET_DATABASE = String(process.env.SCHEDULE_COPY_TARGET_DATABASE || process.env.MYSQL_DATABASE || 'fb_publisher_n8n_3').trim();
const TAG_TABLES = ['CaptionTag', 'CaptionTagTree', 'CaptionTagConnection'];
const FOREIGN_KEYS = [
  { table: 'CaptionActorFace', name: 'fk_caption_actor_face_actor', column: 'actor_id', refTable: 'CaptionActor', refColumn: 'id', onDelete: 'CASCADE' },
  { table: 'CaptionTagConnection', name: 'fk_caption_tag_connection_connected', column: 'connected_tag_id', refTable: 'CaptionTag', refColumn: 'id', onDelete: 'CASCADE' },
  { table: 'CaptionTagConnection', name: 'fk_caption_tag_connection_tag', column: 'tag_id', refTable: 'CaptionTag', refColumn: 'id', onDelete: 'CASCADE' },
  { table: 'CaptionTagTree', name: 'fk_caption_tag_tree_parent', column: 'parent_id', refTable: 'CaptionTag', refColumn: 'id', onDelete: 'SET NULL' },
  { table: 'CaptionTagTree', name: 'fk_caption_tag_tree_tag', column: 'tag_id', refTable: 'CaptionTag', refColumn: 'id', onDelete: 'CASCADE' },
];

function quoteIdentifier(value) {
  if (!/^[A-Za-z0-9_]+$/.test(value)) throw new Error(`Unsupported MySQL identifier: ${value}`);
  return `\`${value}\``;
}

async function tableNames(connection, database) {
  const [rows] = await connection.query(`SHOW TABLES FROM ${quoteIdentifier(database)}`);
  return rows.map(row => String(Object.values(row)[0]));
}

async function count(connection, database, table) {
  const [rows] = await connection.query(`SELECT COUNT(*) AS count FROM ${quoteIdentifier(database)}.${quoteIdentifier(table)}`);
  return Number(rows[0].count);
}

async function ensureForeignKeys(connection, database, targetTables) {
  for (const foreignKey of FOREIGN_KEYS) {
    const table = targetTables.find(candidate => candidate.toLowerCase() === foreignKey.table.toLowerCase());
    const refTable = targetTables.find(candidate => candidate.toLowerCase() === foreignKey.refTable.toLowerCase());
    if (!table || !refTable) throw new Error(`Target database is missing ${foreignKey.table} or ${foreignKey.refTable}.`);
    const [existing] = await connection.query(
      `SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = ? AND CONSTRAINT_TYPE = 'FOREIGN KEY' LIMIT 1`,
      [database, table, foreignKey.name],
    );
    if (existing.length) continue;
    await connection.query(
      `ALTER TABLE ${quoteIdentifier(database)}.${quoteIdentifier(table)} ADD CONSTRAINT ${quoteIdentifier(foreignKey.name)} FOREIGN KEY (${quoteIdentifier(foreignKey.column)}) REFERENCES ${quoteIdentifier(database)}.${quoteIdentifier(refTable)} (${quoteIdentifier(foreignKey.refColumn)}) ON DELETE ${foreignKey.onDelete}`,
    );
  }
}

async function main() {
  if (!SOURCE_DATABASE || !TARGET_DATABASE || SOURCE_DATABASE.toLowerCase() === TARGET_DATABASE.toLowerCase()) {
    throw new Error('Source and target databases must be distinct.');
  }

  const connection = await mysql.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
  });

  try {
    const sourceTables = await tableNames(connection, SOURCE_DATABASE);
    if (!sourceTables.length) throw new Error(`Source database ${SOURCE_DATABASE} has no tables.`);
    for (const required of TAG_TABLES) {
      if (!sourceTables.some(table => table.toLowerCase() === required.toLowerCase())) {
        throw new Error(`Source database is missing required tag table ${required}.`);
      }
    }

    await connection.query(`CREATE DATABASE IF NOT EXISTS ${quoteIdentifier(TARGET_DATABASE)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    const existingTargetTables = await tableNames(connection, TARGET_DATABASE);
    for (const sourceTable of sourceTables) {
      const targetTable = existingTargetTables.find(table => table.toLowerCase() === sourceTable.toLowerCase());
      if (targetTable) {
        const targetCount = await count(connection, TARGET_DATABASE, targetTable);
        if (!TAG_TABLES.some(table => table.toLowerCase() === targetTable.toLowerCase()) && targetCount > 0) {
          throw new Error(`Refusing to overwrite non-tag data in ${TARGET_DATABASE}.${targetTable} (${targetCount} rows).`);
        }
        continue;
      }
      await connection.query(`CREATE TABLE ${quoteIdentifier(TARGET_DATABASE)}.${quoteIdentifier(sourceTable)} LIKE ${quoteIdentifier(SOURCE_DATABASE)}.${quoteIdentifier(sourceTable)}`);
    }

    const targetTables = await tableNames(connection, TARGET_DATABASE);
    const resolve = name => targetTables.find(table => table.toLowerCase() === name.toLowerCase()) || name;
    const targetTag = resolve('CaptionTag');
    const targetTree = resolve('CaptionTagTree');
    const targetConnection = resolve('CaptionTagConnection');
    const sourceTag = sourceTables.find(table => table.toLowerCase() === 'captiontag') || 'CaptionTag';
    const sourceTree = sourceTables.find(table => table.toLowerCase() === 'captiontagtree') || 'CaptionTagTree';
    const sourceConnection = sourceTables.find(table => table.toLowerCase() === 'captiontagconnection') || 'CaptionTagConnection';

    await connection.query('SET FOREIGN_KEY_CHECKS=0');
    try {
      await connection.query(`DELETE FROM ${quoteIdentifier(TARGET_DATABASE)}.${quoteIdentifier(targetConnection)}`);
      await connection.query(`DELETE FROM ${quoteIdentifier(TARGET_DATABASE)}.${quoteIdentifier(targetTree)}`);
      await connection.query(`DELETE FROM ${quoteIdentifier(TARGET_DATABASE)}.${quoteIdentifier(targetTag)}`);
      await connection.query(`INSERT INTO ${quoteIdentifier(TARGET_DATABASE)}.${quoteIdentifier(targetTag)} SELECT * FROM ${quoteIdentifier(SOURCE_DATABASE)}.${quoteIdentifier(sourceTag)}`);
      await connection.query(`INSERT INTO ${quoteIdentifier(TARGET_DATABASE)}.${quoteIdentifier(targetTree)} SELECT * FROM ${quoteIdentifier(SOURCE_DATABASE)}.${quoteIdentifier(sourceTree)}`);
      await connection.query(`INSERT INTO ${quoteIdentifier(TARGET_DATABASE)}.${quoteIdentifier(targetConnection)} SELECT * FROM ${quoteIdentifier(SOURCE_DATABASE)}.${quoteIdentifier(sourceConnection)}`);
    } finally {
      await connection.query('SET FOREIGN_KEY_CHECKS=1');
    }

    await ensureForeignKeys(connection, TARGET_DATABASE, targetTables);

    const result = {};
    for (const table of sourceTables) result[table] = await count(connection, TARGET_DATABASE, resolve(table));
    console.log(JSON.stringify({ source: SOURCE_DATABASE, target: TARGET_DATABASE, tableCount: targetTables.length, counts: result }, null, 2));
  } finally {
    await connection.end();
  }
}

main().catch(error => {
  console.error(`Schedule database setup failed: ${error.message}`);
  process.exitCode = 1;
});
