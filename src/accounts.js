// === src/accounts.js（精简版：单实例、无代理） ===
const fs = require("fs");
const path = require("path");

const BASE_DIR = typeof process.pkg !== "undefined" ? process.cwd() : path.join(__dirname, "..");
const FILE = path.join(BASE_DIR, "data", "accounts.json");
let runtimeDataSource = null;

const load = () => { try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch (e) { return null; } };
const save = a => fs.writeFileSync(FILE, JSON.stringify(a, null, 2));

function setRuntimeDataSource(source) {
  runtimeDataSource = source && typeof source.load === 'function' && typeof source.save === 'function' ? source : null;
}

function accountStatus(account) {
  const status = String(account?.status || 'Active').trim().toLowerCase();
  if (status === 'deleted') return 'Deleted';
  if (status === 'inactive') return 'Inactive';
  return 'Active';
}

function activeAccounts(value) {
  return (Array.isArray(value) ? value : []).filter(account => accountStatus(account) === 'Active');
}

function mergeAccountRegistry(registry, nextActiveAccounts) {
  const current = Array.isArray(registry) ? registry : [];
  const next = activeAccounts(nextActiveAccounts);
  const nextById = new Map(next.map(account => [String(account.id), account]));
  const seen = new Set();
  const merged = current.map(account => {
    const id = String(account?.id || '').trim();
    const replacement = nextById.get(id);
    seen.add(id);
    if (replacement) return { ...account, ...replacement, status: 'Active' };
    return accountStatus(account) === 'Inactive'
      ? { ...account, status: 'Inactive' }
      : { ...account, status: 'Deleted' };
  });
  next.forEach(account => {
    const id = String(account.id || '').trim();
    if (id && !seen.has(id)) merged.push({ ...account, status: 'Active' });
  });
  return merged;
}

function ensureSeed() {
  if (runtimeDataSource) return activeAccounts(runtimeDataSource.load());
  let a = load();
  if (!a) { a = []; save(a); }   // 🌟 没有账号文件时 = 空列表，不再硬塞 Account 1
  return activeAccounts(a);
}

function saveAccounts(value) {
  if (runtimeDataSource) return runtimeDataSource.save(value);
  return save(value);
}

module.exports = { accountStatus, activeAccounts, ensureSeed, mergeAccountRegistry, save: saveAccounts, setRuntimeDataSource };
