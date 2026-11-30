// [RULE: local-database.authority]

function cloneRecord(value) {
  if (!value || typeof value !== 'object') return value;
  return JSON.parse(JSON.stringify(value));
}

function parsePayload(value) {
  try {
    const parsed = JSON.parse(String(value || '{}'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

function createLocalDatabaseStore(db) {
  if (!db || typeof db.prepare !== 'function') throw new Error('A SQLite database handle is required');

  const replaceRows = ({ table, rows, insert }) => {
    const values = Array.isArray(rows) ? rows : [];
    const transaction = db.transaction(() => {
      db.prepare(`DELETE FROM ${table}`).run();
      const statement = db.prepare(insert);
      values.forEach(row => statement.run(row));
    });
    transaction();
  };

  const accounts = {
    load() {
      return db.prepare('SELECT payload FROM accounts ORDER BY rowid ASC').all()
        .map(row => parsePayload(row.payload))
        .filter(Boolean)
        .map(cloneRecord);
    },
    save(value) {
      const rows = (Array.isArray(value) ? value : []).map(account => ({
        id: String(account?.id ?? ''),
        fbAccount: String(account?.email || account?.fbName || account?.name || ''),
        password: String(account?.password || ''),
        notes: String(account?.notes || ''),
        proxyAgent: String(account?.proxy || account?.proxyAgent || ''),
        twoFaPasskey: String(account?.twoFA || account?.twoFaPasskey || ''),
        cookie: String(account?.cookie || ''),
        name: String(account?.name || ''),
        email: String(account?.email || ''),
        fbName: String(account?.fbName || ''),
        status: String(account?.status || 'Active'),
        payload: JSON.stringify(account || {}),
      })).filter(row => row.id);
      replaceRows({
        table: 'accounts',
        rows,
        insert: `INSERT INTO accounts
          (id, fb_account, password, notes, proxy_agent, two_fa_passkey, cookie,
           name, email, fb_name, status, payload, updatedAt)
          VALUES (@id, @fbAccount, @password, @notes, @proxyAgent, @twoFaPasskey,
                  @cookie, @name, @email, @fbName, @status, @payload, datetime('now'))`,
      });
    },
  };

  const groups = {
    load() {
      return db.prepare('SELECT payload FROM groups ORDER BY rowid ASC').all()
        .map(row => parsePayload(row.payload))
        .filter(Boolean)
        .map(group => ({ ...cloneRecord(group), accounts: Array.isArray(group.accounts) ? [...group.accounts] : [] }));
    },
    save(value) {
      const rows = (Array.isArray(value) ? value : []).map(group => ({
        id: String(group?.id ?? ''),
        name: String(group?.name || ''),
        url: String(group?.url || ''),
        gid: String(group?.gid || ''),
        accounts: Array.isArray(group?.accounts) ? group.accounts : [],
        sectionId: group?.sectionId == null ? null : String(group.sectionId),
        folderId: group?.folderId == null ? null : String(group.folderId),
        status: String(group?.status || 'Active'),
        type: String(group?.type || 'group'),
        members: group?.members == null ? null : String(group.members),
        privateValue: group?.private == null ? null : Number(Boolean(group.private)),
        payload: JSON.stringify(group || {}),
      })).map(row => ({
        ...row,
        accountIds: JSON.stringify(row.accounts),
        linkedAccountNames: row.accounts.map(value => String(value)).join('\n'),
      })).filter(row => row.id);
      replaceRows({
        table: 'groups',
        rows,
        insert: `INSERT INTO groups
          (id, group_name, group_url, gid, account, groups_list, linked_account_name,
           status, members, private, type, sectionId, folderId, payload, updatedAt)
          VALUES (@id, @name, @url, @gid, @accountIds, @name, @linkedAccountNames, @status, @members,
                  @privateValue, @type, @sectionId, @folderId, @payload, datetime('now'))`,
      });
    },
  };

  return { accounts, groups };
}

module.exports = { createLocalDatabaseStore };
