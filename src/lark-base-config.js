const fs = require('fs');
const os = require('os');
const path = require('path');

const CONFIG_RELATIVE_PATH = path.join('data', 'lark-base.json');
const DEFAULT_LARK_CHANNEL_PROFILE = 'Friday_GuanJia';

const DEFAULT_TABLES = Object.freeze({
  draft: '',
  schedule: '',
  groups: '',
  account: '',
  history: '',
});

function parseBoolean(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  return !/^(0|false|off|no|disabled)$/i.test(String(value).trim());
}

function parsePositiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function loadFileConfig(configPath) {
  try {
    const value = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch (error) {
    return {};
  }
}

function resolveLarkChannelEnvironment({ env = process.env } = {}) {
  const home = String(env.LARK_CHANNEL_HOME || path.join(os.homedir(), '.lark-channel')).trim();
  const profile = String(env.LARK_CHANNEL_PROFILE || DEFAULT_LARK_CHANNEL_PROFILE).trim();
  const profileRoot = path.join(home, 'profiles', profile);
  return {
    LARK_CHANNEL: String(env.LARK_CHANNEL || '1').trim() || '1',
    LARK_CHANNEL_PROFILE: profile,
    LARK_CHANNEL_HOME: home,
    LARK_CHANNEL_CONFIG: String(env.LARK_CHANNEL_CONFIG || path.join(profileRoot, 'lark-cli-source', 'config.json')).trim(),
    LARKSUITE_CLI_CONFIG_DIR: String(env.LARKSUITE_CLI_CONFIG_DIR || path.join(profileRoot, 'lark-cli')).trim(),
  };
}

function defaultCliPath(env) {
  if (process.platform !== 'win32') return 'lark-cli';
  const appData = String(env.APPDATA || '').trim();
  const candidates = [
    appData ? path.join(appData, 'npm', 'lark-cli.cmd') : '',
    path.join(os.homedir(), 'AppData', 'Roaming', 'npm', 'lark-cli.cmd'),
  ].filter(Boolean);
  return candidates.find(candidate => fs.existsSync(candidate)) || 'lark-cli.cmd';
}

function loadLarkBaseConfig({ baseDir = process.cwd(), env = process.env } = {}) {
  const configPath = path.join(baseDir, CONFIG_RELATIVE_PATH);
  const fileConfig = loadFileConfig(configPath);
  const fileTables = fileConfig.tables && typeof fileConfig.tables === 'object' ? fileConfig.tables : {};
  const tables = { ...DEFAULT_TABLES, ...fileTables };
  const larkChannel = resolveLarkChannelEnvironment({ env: { ...env, LARK_CHANNEL_PROFILE: env.LARK_CHANNEL_PROFILE || fileConfig.larkChannelProfile } });

  return {
    enabled: parseBoolean(env.LARK_BASE_ENABLED, fileConfig.enabled === true),
    autoSyncEnabled: parseBoolean(env.LARK_BASE_AUTO_SYNC_ENABLED, fileConfig.autoSyncEnabled !== false),
    remotePullEnabled: parseBoolean(env.LARK_BASE_REMOTE_PULL_ENABLED, fileConfig.remotePullEnabled !== false),
    remotePullIntervalMs: parsePositiveInteger(env.LARK_BASE_REMOTE_PULL_INTERVAL_MS || fileConfig.remotePullIntervalMs, 30000),
    autoSyncDebounceMs: parsePositiveInteger(env.LARK_BASE_AUTO_SYNC_DEBOUNCE_MS || fileConfig.autoSyncDebounceMs, 2000),
    autoSyncRetryMs: parsePositiveInteger(env.LARK_BASE_AUTO_SYNC_RETRY_MS || fileConfig.autoSyncRetryMs, 30000),
    baseToken: String(env.LARK_BASE_TOKEN || fileConfig.baseToken || '').trim(),
    as: 'user',
    cliPath: String(env.LARK_CLI_PATH || fileConfig.cliPath || defaultCliPath(env)).trim(),
    larkChannel,
    larkChannelProfile: larkChannel.LARK_CHANNEL_PROFILE,
    larkChannelHome: larkChannel.LARK_CHANNEL_HOME,
    larkCliConfigDir: larkChannel.LARKSUITE_CLI_CONFIG_DIR,
    cliConfigPath: String(env.LARK_CHANNEL_CONFIG || env.LARK_BASE_CLI_CONFIG || fileConfig.cliConfigPath || larkChannel.LARK_CHANNEL_CONFIG).trim(),
    timeoutMs: parsePositiveInteger(env.LARK_BASE_TIMEOUT_MS || fileConfig.timeoutMs, 120000),
    tables,
    configPath,
  };
}

module.exports = {
  CONFIG_RELATIVE_PATH,
  DEFAULT_LARK_CHANNEL_PROFILE,
  DEFAULT_TABLES,
  loadLarkBaseConfig,
  resolveLarkChannelEnvironment,
};
