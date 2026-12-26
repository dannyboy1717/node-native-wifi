const { inspect } = require('util');
const execute = require('../executer');

const PASSWORD = 'hunter2-secret';

const run = (script, ...args) =>
  execute({ cmd: process.execPath, args: ['-e', script, ...args] });

const failure = promise =>
  promise.then(
    () => {
      throw new Error('expected a failure');
    },
    error => error
  );

const everythingIn = error =>
  [error.message, error.stack, inspect(error, { showHidden: true })].join('\n');

describe('executer', () => {
  it('resolves with stdout', async () => {
    await expect(run('console.log("hello")')).resolves.toBe('hello\n');
  });

  it('keeps the output and exit code of a failed command', async () => {
    const error = await failure(
      run('console.log("out"); console.error("boom"); process.exitCode = 3')
    );
    expect(error.message).toMatch(/failed: boom$/);
    expect(error).toMatchObject({ code: 3, stdout: 'out\n', stderr: 'boom\n' });
  });

  it('gives the exit code when the command printed nothing', async () => {
    const error = await failure(run('process.exitCode = 3'));
    expect(error.message).toMatch(/failed: exit code 3$/);
  });

  it('leaves the arguments out when the command fails', async () => {
    const error = await failure(run('process.exitCode = 1', PASSWORD));
    expect(everythingIn(error)).not.toContain(PASSWORD);
  });

  it('leaves the arguments out when the command does not exist', async () => {
    const error = await failure(
      execute({ cmd: 'no-such-command-here', args: [PASSWORD] })
    );
    expect(error.code).toBe('ENOENT');
    expect(everythingIn(error)).not.toContain(PASSWORD);
  });

  it('leaves the arguments out when Node refuses them', async () => {
    const error = await failure(run('', `${PASSWORD}\0`));
    expect(everythingIn(error)).not.toContain(PASSWORD);
  });
});
