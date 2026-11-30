const fs = require('fs');
const path = require('path');

// [RULE: launcher.portable]
function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

function readLockPid(lockPath) {
  try {
    const pid = Number(fs.readFileSync(lockPath, 'utf8').trim());
    return Number.isSafeInteger(pid) && pid > 0 ? pid : null;
  } catch (_) {
    return null;
  }
}

function acquireStartupLock(lockPath, pid = process.pid, processExists = isProcessAlive) {
  const resolvedPath = path.resolve(lockPath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const handle = fs.openSync(resolvedPath, 'wx');
      fs.writeFileSync(handle, String(pid), 'utf8');
      let released = false;
      return {
        acquired: true,
        release() {
          if (released) return;
          released = true;
          try { fs.closeSync(handle); } catch (_) {}
          if (readLockPid(resolvedPath) === pid) {
            try { fs.unlinkSync(resolvedPath); } catch (_) {}
          }
        },
      };
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      const ownerPid = readLockPid(resolvedPath);
      if (ownerPid && ownerPid !== pid && processExists(ownerPid)) {
        const conflict = new Error(`Publisher server startup is already in progress (PID ${ownerPid}). Close that attempt before starting another.`);
        conflict.code = 'STARTUP_IN_PROGRESS';
        throw conflict;
      }
      try { fs.unlinkSync(resolvedPath); } catch (_) {}
    }
  }

  const conflict = new Error('Publisher server startup lock could not be acquired. Review logs/server-startup.lock.');
  conflict.code = 'STARTUP_LOCK_UNAVAILABLE';
  throw conflict;
}

module.exports = { acquireStartupLock, isProcessAlive };
