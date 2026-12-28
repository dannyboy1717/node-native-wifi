// Checked by the compiler, never run: npm run test:types
import wifi = require('node-native-wifi');

const errorText = (error: wifi.WiFiError): string => {
  switch (error.code) {
    case 'WIFI_OFF':
      return 'Turn Wi-Fi on';
    case 'WIFI_LOCATION_PERMISSION':
      return `${error.locationAuthorization?.status} ${error.networks?.length}`;
    // @ts-expect-error there is no such code
    case 'WIFI_BROKEN':
      return '';
    default:
      return error.message;
  }
};

wifi.scan((error, networks) => {
  if (error) return errorText(error);
  const strongest: number = Math.max(...networks.map(net => net.signal_level));
  // @ts-expect-error it can be null
  const channel: number = networks[0].channel;
  return [strongest, channel];
});
wifi.connect({ ssid: 'Home' }, error => error && errorText(error));
wifi.disconnect(error => error?.code);
wifi.deleteConnection({ ssid: 'Home' }, error => error?.code);
wifi.getCurrentConnections((error, connections) =>
  error ? error.code : connections[0].iface
);
wifi.requestLocationPermission((error, answer) =>
  error ? error.code : answer.status
);
