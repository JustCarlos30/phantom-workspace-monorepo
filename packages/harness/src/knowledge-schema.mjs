import { installIndex } from './source-index.mjs';

const memoryTable = name => `CREATE TABLE IF NOT EXISTS ${name}(
  rowid INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT UNIQUE NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES knowledge_workspaces(id),
  project_id TEXT REFERENCES knowledge_projects(id),namespace_id TEXT NOT NULL,
  space TEXT NOT NULL CHECK(space IN ('workspace','project')),
  key TEXT NOT NULL,revision INTEGER NOT NULL,kind TEXT NOT NULL,scope TEXT NOT NULL,
  title TEXT NOT NULL,body TEXT NOT NULL,active INTEGER NOT NULL,document TEXT NOT NULL,
  UNIQUE(namespace_id,key))`;

export function installKnowledge(db) {
  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (![0, 1, 2].includes(version)) throw new Error(`Versión de knowledge no soportada: ${version}`);
  const applicationId = 0x50484b4e;
  const existingId = db.prepare('PRAGMA application_id').get().application_id;
  if (existingId !== 0 && existingId !== applicationId) throw new Error('El archivo SQLite pertenece a otra aplicación');
  const has = name => Boolean(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name=?").get(name));
  const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
  if (existingId === 0 && tables.length && !has('knowledge_workspaces')) throw new Error('El archivo SQLite no es un almacén de conocimiento de Phantom');
  const oldMemory = has('memories');
  const migrate = oldMemory && !db.prepare('PRAGMA table_info(memories)').all().some(c => c.name === 'namespace_id');
  const memoryFtsExisted = has('memory_fts'), sourceFtsExisted = has('source_fts');
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE');
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS knowledge_projects(id TEXT PRIMARY KEY,common_dir TEXT UNIQUE NOT NULL);
      CREATE TABLE IF NOT EXISTS knowledge_workspaces(id TEXT PRIMARY KEY,root TEXT UNIQUE NOT NULL,
        project_id TEXT REFERENCES knowledge_projects(id),generation INTEGER NOT NULL DEFAULT 0,index_state TEXT NOT NULL);`);
    if (!db.prepare('PRAGMA table_info(knowledge_workspaces)').all().some(c => c.name === 'project_id')) {
      db.exec('ALTER TABLE knowledge_workspaces ADD COLUMN project_id TEXT REFERENCES knowledge_projects(id)');
    }
    if (migrate) {
      db.exec(`DROP TRIGGER IF EXISTS memory_ai; DROP TRIGGER IF EXISTS memory_ad; DROP TRIGGER IF EXISTS memory_au;
        DROP TABLE IF EXISTS memory_fts; ${memoryTable('memories_next')};
        INSERT INTO memories_next(rowid,id,workspace_id,project_id,namespace_id,space,key,revision,kind,scope,title,body,active,document)
          SELECT rowid,id,workspace_id,NULL,'workspace:' || workspace_id,'workspace',key,revision,kind,scope,title,body,active,document FROM memories;
        DROP TABLE memories; ALTER TABLE memories_next RENAME TO memories;`);
    } else db.exec(memoryTable('memories'));
    db.exec(`CREATE INDEX IF NOT EXISTS memories_project ON memories(project_id,space);
      CREATE INDEX IF NOT EXISTS memories_workspace ON memories(workspace_id,space);
      CREATE TABLE IF NOT EXISTS memory_revisions(memory_id TEXT NOT NULL REFERENCES memories(id),revision INTEGER NOT NULL,document TEXT NOT NULL,reason TEXT NOT NULL,at TEXT NOT NULL,PRIMARY KEY(memory_id,revision));
      CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(title,body,content='memories',content_rowid='rowid',tokenize='unicode61 remove_diacritics 2');
      CREATE TRIGGER IF NOT EXISTS memory_ai AFTER INSERT ON memories BEGIN
        INSERT INTO memory_fts(rowid,title,body) VALUES(new.rowid,new.title,new.body); END;
      CREATE TRIGGER IF NOT EXISTS memory_ad AFTER DELETE ON memories BEGIN
        INSERT INTO memory_fts(memory_fts,rowid,title,body) VALUES('delete',old.rowid,old.title,old.body); END;
      CREATE TRIGGER IF NOT EXISTS memory_au AFTER UPDATE ON memories BEGIN
        INSERT INTO memory_fts(memory_fts,rowid,title,body) VALUES('delete',old.rowid,old.title,old.body);
        INSERT INTO memory_fts(rowid,title,body) VALUES(new.rowid,new.title,new.body); END;`);
    if (migrate || !memoryFtsExisted) db.exec("INSERT INTO memory_fts(memory_fts) VALUES('rebuild')");
    installIndex(db);
    if (!sourceFtsExisted) db.exec("INSERT INTO source_fts(source_fts) VALUES('rebuild')");
    // El esquema sigue en 2 a propósito: las tablas por contenido son aditivas y un harness anterior debe poder abrir el archivo.
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('knowledge_integrity: referencias incompletas');
    db.exec(`PRAGMA application_id=${applicationId}; PRAGMA user_version=2; COMMIT`);
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  finally { db.exec('PRAGMA foreign_keys=ON'); }
}
