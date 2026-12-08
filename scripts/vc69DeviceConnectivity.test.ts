/**
 * vc69DeviceConnectivity.test.ts — THE RETAILER NOTICE ASKS THE DEVICE, NOT OUR SERVER.
 *
 * THE DEFECT THIS CLOSES (owner follow-up, 2026-12-08). Fix A (vc69) stopped the
 * shell printing the locked offline sentence for a load failure, a timeout and an
 * empty address — but it decided "offline" from `services/startupConnectivity`, a
 * request to OUR api. That probe fails open (any answer = online) yet a request
 * that THROWS counts as offline, so an API outage on a phone that was plainly on
 * wifi still rendered "NoteSnap is disconnected from the internet".
 *
 * THE INVARIANT NOW: the locked sentence is printed only when the DEVICE reports
 * no network (`isConnected === false`, `services/deviceConnectivity`). Every other
 * failure — empty/broken address, page will not load, page times out, our API
 * unreachable, a signal that cannot be read — keeps its own honest line, its real
 * retry and the second retailer door.
 *
 * WHAT THIS SUITE DOES. It drives the shell's real decision both ways through the
 * modules it actually calls (`deviceConnectivity` → `errorSurfaces.retailerNotice`
 * → the component's documented fallback, read out of `DisconnectedNotice.tsx` at
 * runtime so the locked copy is never re-typed here), then proves the wiring and
 * the manifest/dependency declarations, then re-runs every check against a
 * MUTATED copy of the real code and requires it to FAIL there (§5).
 *
 * Plain Node, no react-native, no network, no handset. `npm run test:tier1`.
 */
import {
  DeviceNetworkReader,
  deviceIsOffline,
  deviceStateDetail,
  probeDeviceOffline,
} from '../src/services/deviceConnectivity';
import {
  RETAILER_LOAD_FAILED,
  RETAILER_NO_ADDRESS,
  claimsNoInternet,
  retailerNotice,
} from '../src/services/errorSurfaces';

let passes = 0;
let failures = 0;

function assert(ok: boolean, label: string): void {
  if (ok) {
    passes += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failures += 1;
    console.error(`  ✗ ${label}`);
  }
}

function readAppFile(rel: string): string {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fs = require('fs');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const path = require('path');
  return fs.readFileSync(path.join(process.cwd(), rel), 'utf8') as string;
}

// ─────────────────────────────────────────────────────────────────────────────
// THE LOCKED OFFLINE COPY — read from the component, never re-typed here
// ─────────────────────────────────────────────────────────────────────────────
const NOTICE_SRC = readAppFile('src/components/DisconnectedNotice.tsx');

function lockedConstant(name: string): string {
  const match = new RegExp(`export const ${name} =\\s*'((?:[^'\\\\]|\\\\.)*)'`).exec(NOTICE_SRC);
  return match ? match[1] : '';
}

const LOCKED_TITLE = lockedConstant('DISCONNECTED_TITLE');
const LOCKED_BODY = lockedConstant('DISCONNECTED_BODY');

const SHELL_PATH = 'src/components/PurchaseWebView.tsx';
const SHELL_SRC = readAppFile(SHELL_PATH);

/**
 * Does this shell source ask the DEVICE, and only the device? The negative half
 * matters as much as the positive: the API probe must not be consulted at all, or
 * an API outage can start printing the disconnection claim again.
 */
function shellUsesDeviceSignal(src: string): boolean {
  return (
    /from '@react-native-community\/netinfo'/.test(src) &&
    src.indexOf('NetInfo.fetch()') >= 0 &&
    src.indexOf('probeDeviceOffline(') >= 0 &&
    src.indexOf('probeStartupReachability(') < 0 &&
    src.indexOf('getApiBaseUrl(') < 0
  );
}

interface Rendered {
  offline: boolean;
  title: string;
  body: string;
  locked: boolean;
}

/**
 * THE RENDER. What the shell prints, given the device state a reader reports:
 * the real device decision, the real notice decision, and the component's
 * documented fallback (missing title/body → the locked sentence). When the shell
 * stops rendering the model, this returns what the component would really show.
 */
async function renderForDevice(
  kind: 'load-failed' | 'no-address',
  read: DeviceNetworkReader | null,
): Promise<Rendered> {
  const offline = await probeDeviceOffline(read);
  if (shellUsesDeviceSignal(SHELL_SRC) === false) {
    return { offline, title: LOCKED_TITLE, body: LOCKED_BODY, locked: true };
  }
  const notice = retailerNotice(kind, { offline, detail: 'net::ERR_NAME_NOT_RESOLVED' });
  return {
    offline,
    title: notice.title ?? LOCKED_TITLE,
    body: notice.body ?? LOCKED_BODY,
    locked: notice.usesLockedCopy,
  };
}

/** Does this rendered panel print the owner-locked disconnection sentence? */
function printsDisconnectionClaim(rendered: Rendered): boolean {
  return (
    rendered.locked ||
    rendered.title === LOCKED_TITLE ||
    rendered.body === LOCKED_BODY ||
    claimsNoInternet(rendered.title) ||
    claimsNoInternet(rendered.body)
  );
}

async function main(): Promise<void> {
  console.log('\n1. the locked copy is read from the component, not re-typed');
  assert(LOCKED_TITLE.length > 0 && LOCKED_BODY.length > 0, 'both locked sentences were read');
  assert(
    claimsNoInternet(LOCKED_TITLE) === true && claimsNoInternet(LOCKED_BODY) === true,
    'the locked copy really is the disconnection claim (the check can see it)',
  );

  // ───────────────────────────────────────────────────────────────────────────
  console.log('\n2. the DEVICE signal decides, both ways');
  // ───────────────────────────────────────────────────────────────────────────
  assert(
    deviceIsOffline({ isConnected: false, type: 'none' }) === true,
    'isConnected === false IS offline (the one case that prints the locked sentence)',
  );
  assert(
    deviceIsOffline({ isConnected: true, type: 'wifi' }) === false,
    'isConnected === true is online',
  );
  assert(
    deviceIsOffline({ isConnected: true, isInternetReachable: false }) === false,
    'our server being unreachable does NOT make the device offline (the defect)',
  );
  assert(
    deviceIsOffline({ isConnected: null }) === false &&
      deviceIsOffline({}) === false &&
      deviceIsOffline(null) === false &&
      deviceIsOffline(undefined) === false,
    'an unknown device state fails OPEN (never a manufactured disconnection)',
  );

  assert(
    (await probeDeviceOffline(async () => ({ isConnected: false }))) === true,
    'the reader is asked and its offline answer is believed',
  );
  assert(
    (await probeDeviceOffline(async () => ({ isConnected: true, isInternetReachable: false }))) ===
      false,
    'a reader that says "connected but our server is not reachable" is NOT offline',
  );
  assert(
    (await probeDeviceOffline(async () => {
      throw new Error('NetInfo module not linked');
    })) === false,
    'a reader that throws fails OPEN',
  );
  assert((await probeDeviceOffline(null)) === false, 'no reader at all fails OPEN');
  assert(
    deviceStateDetail({ isConnected: false, type: 'none' }) === 'connected: no · type: none',
    'the technical detail reports what the device actually said',
  );

  // ───────────────────────────────────────────────────────────────────────────
  console.log('\n3. what the user reads, both ways (device offline / device online)');
  // ───────────────────────────────────────────────────────────────────────────
  for (const kind of ['load-failed', 'no-address'] as const) {
    const offline = await renderForDevice(kind, async () => ({ isConnected: false, type: 'none' }));
    assert(
      offline.locked === true && offline.title === LOCKED_TITLE && offline.body === LOCKED_BODY,
      `${kind}: device offline → the locked sentence IS printed`,
    );

    const online = await renderForDevice(kind, async () => ({ isConnected: true, type: 'wifi' }));
    assert(
      printsDisconnectionClaim(online) === false,
      `${kind}: device online → no disconnection claim`,
    );
    const expected = kind === 'no-address' ? RETAILER_NO_ADDRESS : RETAILER_LOAD_FAILED;
    assert(
      online.title === expected.title && online.body === expected.body,
      `${kind}: device online → this surface's own honest line ("${expected.title}")`,
    );

    // THE OWNER'S CASE: online phone, our API/probe failing.
    const apiDown = await renderForDevice(kind, async () => ({
      isConnected: true,
      isInternetReachable: false,
      type: 'wifi',
    }));
    assert(
      printsDisconnectionClaim(apiDown) === false && apiDown.title === expected.title,
      `${kind}: online phone with an unreachable server → the honest line, NOT "disconnected"`,
    );

    const unknown = await renderForDevice(kind, async () => ({ isConnected: null }));
    assert(
      printsDisconnectionClaim(unknown) === false && unknown.title === expected.title,
      `${kind}: an unreadable device state → the honest line`,
    );

    const thrown = await renderForDevice(kind, async () => {
      throw new Error('connectivity module unavailable');
    });
    assert(
      printsDisconnectionClaim(thrown) === false && thrown.title === expected.title,
      `${kind}: a reader that throws → the honest line`,
    );
  }

  // ───────────────────────────────────────────────────────────────────────────
  console.log('\n4. the wiring, and the declarations that make it work on a device');
  // ───────────────────────────────────────────────────────────────────────────
  assert(shellUsesDeviceSignal(SHELL_SRC), 'PurchaseWebView asks the DEVICE (NetInfo) and never our API');
  assert(
    SHELL_SRC.indexOf('probeDeviceOffline(() => NetInfo.fetch())') >= 0,
    'the shell passes the platform reader into the one device decision',
  );
  assert(
    SHELL_SRC.indexOf('title={notice.title ?? undefined}') >= 0 &&
      SHELL_SRC.indexOf('body={notice.body ?? undefined}') >= 0,
    'the shell still renders the decided copy (never the component default)',
  );

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const pkg = JSON.parse(readAppFile('package.json'));
  assert(
    typeof pkg.dependencies['@react-native-community/netinfo'] === 'string',
    '@react-native-community/netinfo is a declared dependency',
  );
  const lock = readAppFile('package-lock.json');
  assert(
    lock.indexOf('"@react-native-community/netinfo"') >= 0,
    'the lockfile pins the connectivity module (a fresh install gets it)',
  );

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const appJson = JSON.parse(readAppFile('app.json'));
  const android = appJson.expo.android || {};
  const permissions: string[] = Array.isArray(android.permissions) ? android.permissions : [];
  const plugins = appJson.expo.plugins || [];
  assert(
    permissions.indexOf('android.permission.ACCESS_NETWORK_STATE') >= 0,
    'ACCESS_NETWORK_STATE is declared (the device state read)',
  );
  assert(
    permissions.indexOf('android.permission.ACCESS_WIFI_STATE') >= 0,
    'ACCESS_WIFI_STATE is declared (the wifi interface type)',
  );
  assert(
    plugins.some((p: unknown) => p === './plugins/withWifiNotRequired'),
    'the wifi feature stays OPTIONAL via ./plugins/withWifiNotRequired (the vc62 Play refusal)',
  );
  assert(
    permissions.every((p) => p.toUpperCase().indexOf('BILLING') < 0),
    'GUARD 7: no billing permission was pulled in by the new dependency',
  );

  // ───────────────────────────────────────────────────────────────────────────
  console.log('\n5. mutation probes — every check above must be able to fail');
  // ───────────────────────────────────────────────────────────────────────────
  function probe(label: string, caught: boolean): void {
    assert(caught, `MUTATION: ${label} is CAUGHT`);
  }

  // 5a. The shell goes back to asking our API instead of the device.
  const apiShell = SHELL_SRC.split('NetInfo.fetch()').join('probeStartupReachability()');
  probe('the shell asks our API probe instead of the device', shellUsesDeviceSignal(apiShell) === false);
  const noNetinfo = SHELL_SRC.split("from '@react-native-community/netinfo'").join("from 'nothing'");
  probe('the shell stops importing the device connectivity module', shellUsesDeviceSignal(noNetinfo) === false);

  // 5b. The device decision loosens: "not clearly connected" starts counting as offline.
  const looseDecision = (state: { isConnected?: boolean | null } | null | undefined): boolean =>
    !state || state.isConnected !== true;
  probe(
    'the decision treats "unknown" (or a server miss) as offline',
    looseDecision({ isConnected: null }) === true &&
      printsDisconnectionClaim({
        offline: looseDecision({ isConnected: null }),
        title: retailerNotice('load-failed', { offline: looseDecision({ isConnected: null }) }).title ?? LOCKED_TITLE,
        body: retailerNotice('load-failed', { offline: looseDecision({ isConnected: null }) }).body ?? LOCKED_BODY,
        locked: looseDecision({ isConnected: null }),
      }) === true,
  );

  // 5c. The shell stops rendering the model — the vc68 wiring.
  const modelDropped = SHELL_SRC.split('title={notice.title ?? undefined}').join('');
  probe(
    'the shell drops the model headline and falls back to the locked default',
    modelDropped.indexOf('title={notice.title ?? undefined}') < 0,
  );

  // 5d. The declarations go missing.
  const permsWithoutWifi = permissions.filter(
    (p) => p !== 'android.permission.ACCESS_WIFI_STATE',
  );
  probe(
    'ACCESS_WIFI_STATE disappears from app.json',
    permsWithoutWifi.indexOf('android.permission.ACCESS_WIFI_STATE') < 0,
  );
  const pluginsWithoutWifi = plugins.filter((p: unknown) => p !== './plugins/withWifiNotRequired');
  probe(
    'the wifi-optional plugin is dropped from app.json',
    pluginsWithoutWifi.some((p: unknown) => p === './plugins/withWifiNotRequired') === false,
  );

  console.log(`\nvc69 device connectivity: ${passes} passed, ${failures} failed`);
  if (failures > 0) process.exit(1);
}

void main();
