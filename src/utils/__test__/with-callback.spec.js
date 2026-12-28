const withCallback = require('../with-callback');

const works = jest.fn(async (...args) => args);
const fails = async () => {
  throw new Error('no');
};

describe('withCallback', () => {
  it('returns a promise without a callback', async () => {
    await expect(withCallback(works)('a')).resolves.toEqual(['a']);
    await expect(withCallback(fails)()).rejects.toThrow('no');
  });

  it('calls the callback with the result, and keeps it to itself', done => {
    const returned = withCallback(works)('a', (error, result) => {
      expect(error).toBeNull();
      expect(result).toEqual(['a']);
      done();
    });
    expect(returned).toBeUndefined();
  });

  it('calls the callback with the error', done => {
    withCallback(fails)(error => {
      expect(error.message).toBe('no');
      done();
    });
  });

  it('calls it once, even when the callback itself throws', async () => {
    const thrown = [];
    const later = jest.spyOn(global, 'setImmediate').mockImplementation(run => {
      try {
        run();
      } catch (error) {
        thrown.push(error.message);
      }
    });
    const callback = jest.fn(() => {
      throw new Error('a bug in the app');
    });

    withCallback(works)(callback);
    await new Promise(resolve => setTimeout(resolve, 10));
    later.mockRestore();

    expect(callback).toHaveBeenCalledTimes(1);
    expect(thrown).toEqual(['a bug in the app']);
  });
});
