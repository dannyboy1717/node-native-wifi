const { execFile } = require('child_process');
const path = require('path');
const env = require('../env');

// Node's own errors repeat the whole command line (in message, stack, cmd and
// spawnargs), and for connect that includes the Wi-Fi password. Apps log
// errors, so build a new one that never mentions the arguments.
const safeError = (cmd, error, stdout = '', stderr = '') => {
  const name = path.basename(cmd);
  let reason = stderr.trim() || stdout.trim();
  if (!reason) {
    if (error.signal) reason = `stopped by ${error.signal}`;
    else if (typeof error.code === 'number') reason = `exit code ${error.code}`;
    else reason = error.code || 'unknown error';
  }
  const safe = new Error(`${name} failed: ${reason}`);
  safe.code = error.code;
  safe.signal = error.signal;
  safe.stdout = stdout;
  safe.stderr = stderr;
  return safe;
};

// Runs a command and resolves with its stdout. On failure the error also
// carries stdout and stderr, since some tools print their errors there.
module.exports = ({ cmd, args }) =>
  new Promise((resolve, reject) => {
    try {
      execFile(cmd, args, { env }, (error, stdout, stderr) => {
        if (error) reject(safeError(cmd, error, stdout, stderr));
        else resolve(stdout);
      });
    } catch (error) {
      // Thrown for arguments Node refuses, such as text with a null byte.
      reject(safeError(cmd, error));
    }
  });
