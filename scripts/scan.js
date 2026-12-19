// Prints the raw output of the platform's scan command, to save as a parser
// fixture: node scripts/scan.js > src/<platform>/__logs__/scan-xx.log
// macOS scans through the native module, so there is no command to capture.
require('./capture')('scan');
