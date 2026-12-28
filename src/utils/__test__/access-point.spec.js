const { toAccessPoint, toSavedNetwork } = require('../access-point');

const problem = run => {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error('It was accepted');
};

describe('access point arguments', () => {
  it.each([undefined, null, 'Home', {}, { ssid: '' }, { ssid: 5 }])(
    'needs an ssid: %j',
    argument => {
      expect(problem(() => toAccessPoint(argument))).toMatchObject({
        code: 'WIFI_INVALID_ARGUMENT'
      });
      expect(problem(() => toSavedNetwork(argument))).toMatchObject({
        code: 'WIFI_INVALID_ARGUMENT'
      });
    }
  );

  it('counts the length of an ssid in bytes', () => {
    expect(toSavedNetwork({ ssid: 'é'.repeat(16) }).ssid).toHaveLength(16);
    expect(
      problem(() => toSavedNetwork({ ssid: 'é'.repeat(17) }))
    ).toHaveProperty('code', 'WIFI_INVALID_ARGUMENT');
  });

  it.each([undefined, null, ''])('takes %j as no password', password => {
    expect(toAccessPoint({ ssid: 'Cafe', password })).toEqual({
      ssid: 'Cafe',
      password: undefined
    });
  });

  it.each([12345678, 'secret\nword'])(
    'refuses the password %j without repeating it',
    password => {
      const error = problem(() => toAccessPoint({ ssid: 'Home', password }));
      expect(error.code).toBe('WIFI_INVALID_ARGUMENT');
      expect(error.message).not.toContain('secret');
      expect(error.message).not.toContain('12345678');
    }
  );
});
