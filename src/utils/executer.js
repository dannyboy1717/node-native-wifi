const { execFile } = require('child_process');
const env = require('../env');

// Runs a command and resolves with its stdout. On failure the error also
// carries stdout and stderr, since some tools print their errors there.
module.exports = ({ cmd, args }) =>
  new Promise((resolve, reject) => {
    execFile(cmd, args, { env }, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
      } else {
        resolve(stdout);
      }
    });
  });
