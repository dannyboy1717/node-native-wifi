// Checked by the compiler, never run: npm run test:types
import wifi, {
  connect,
  deleteConnection,
  disconnect,
  getCurrentConnections,
  init,
  requestLocationPermission,
  scan,
  type WiFiConnection,
  type WiFiNetwork
} from 'node-native-wifi';

init();
init({ iface: null });
wifi.init({ iface: 'en0' });
// @ts-expect-error not an interface name
init({ iface: 5 });

const networks: WiFiNetwork[] = await scan();
const isOpen: boolean = networks[0].security === 'none';
const usesAes: boolean = networks[0].security_flags.includes('CCMP');
// @ts-expect-error there is no such mode
const isInfra: boolean = networks[0].mode === 'Infra';

const connections: WiFiConnection[] = await getCurrentConnections();
const rate: number | null = connections[0].tx_rate;

await connect({ ssid: 'Home', password: 'secret' });
await connect({ ssid: 'Cafe', password: null });
// @ts-expect-error the ssid is missing
await connect({ password: 'secret' });
await disconnect();
await deleteConnection({ ssid: 'Home' });

const { status } = await requestLocationPermission();
if (status === 'authorized') await wifi.scan();

export { isInfra, isOpen, rate, usesAes };
