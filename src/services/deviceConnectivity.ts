/**
 * deviceConnectivity.ts — IS THE DEVICE ITSELF OFFLINE? (vc69 follow-up, owner 2026-12-08)
 *
 * WHY THIS MODULE EXISTS. Until vc69 the retailer shell answered "is the user
 * offline?" with the app's own reachability probe (`services/startupConnectivity`
 * — a request to OUR api). That probe is honest about *our server*, but it is not
 * honest about the *device*: when our API is unreachable while the phone is on
 * wifi or mobile data, the probe throws and the shell printed the owner-locked
 * sentence "NoteSnap is disconnected from the internet" on a phone that was
 * plainly connected. Fix A (vc69) removed the load-failure, timeout and
 * empty-address false positives; this removes the last one, by asking the DEVICE
 * instead of our server.
 *
 * THE RULE (follow-up doc, rules 1 and 2):
 *   1. The locked offline sentence is printed ONLY when the device itself has no
 *      network — i.e. the platform's own connectivity API reports
 *      `isConnected === false`.
 *   2. Every other failure — an empty/broken retailer URL, a page that will not
 *      load, a page that times out — keeps its own honest line and its real
 *      retry, whether or not our server can be reached.
 *
 * WHY `isInternetReachable` IS DELIBERATELY IGNORED. NetInfo's
 * `isInternetReachable` is a REACHABILITY probe (it asks a well-known host). It is
 * the same kind of signal that caused this defect: a false there means "a server
 * did not answer", not "the phone has no network". Reading it would re-introduce
 * the very false positive this module exists to remove, so only `isConnected` —
 * the device's own interface state — may answer.
 *
 * FAIL OPEN, ALWAYS. A missing reader, a rejected promise, a null state or an
 * unknown `isConnected` answers "not offline". The locked sentence is the one
 * claim the app must never make wrongly; a missing signal can never manufacture
 * it.
 *
 * PURE: no react, no react-native, no expo, no network. The caller hands in the
 * reader (the shell passes `NetInfo.fetch`), so the gate can drive every branch
 * without a handset — `scripts/vc69DeviceConnectivity.test.ts`.
 */

/** The parts of NetInfo's state this decision is allowed to read. */
export interface DeviceNetworkState {
  /** The platform's own answer: is there a network interface up? */
  isConnected?: boolean | null;
  /** Reachability of a server — recorded for the error detail, NEVER decisive. */
  isInternetReachable?: boolean | null;
  /** The interface kind ('wifi', 'cellular', 'none', …), for the detail line. */
  type?: string | null;
}

/** The injected reader (the app passes `NetInfo.fetch`). */
export type DeviceNetworkReader = () => Promise<DeviceNetworkState | null | undefined>;

/**
 * TRUE only when the device says it has no network. Anything else — including a
 * state we could not read — is NOT a disconnection.
 */
export function deviceIsOffline(state: DeviceNetworkState | null | undefined): boolean {
  if (!state || typeof state !== 'object') return false;
  return state.isConnected === false;
}

/**
 * Ask the device, once. Resolves TRUE only on a strict `isConnected === false`;
 * a reader that is missing, throws, or answers nothing resolves FALSE (fail open).
 * Never rejects.
 */
export async function probeDeviceOffline(
  read: DeviceNetworkReader | null | undefined,
): Promise<boolean> {
  if (typeof read !== 'function') return false;
  try {
    return deviceIsOffline(await read());
  } catch {
    return false;
  }
}

/**
 * One technical line for the notice's "Error details" reveal, built from the
 * device state — so a genuine offline shows what the platform actually reported.
 * Null when there is nothing worth showing.
 */
export function deviceStateDetail(state: DeviceNetworkState | null | undefined): string | null {
  if (!state || typeof state !== 'object') return null;
  const parts: string[] = [];
  if (typeof state.isConnected === 'boolean') {
    parts.push(`connected: ${state.isConnected ? 'yes' : 'no'}`);
  }
  if (typeof state.type === 'string' && state.type.trim().length > 0) {
    parts.push(`type: ${state.type.trim()}`);
  }
  if (typeof state.isInternetReachable === 'boolean') {
    parts.push(`reachable: ${state.isInternetReachable ? 'yes' : 'no'}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}
