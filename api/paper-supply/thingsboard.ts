import type { IncomingMessage, ServerResponse } from 'node:http';
import { normalizeThingsBoardPayload } from '../../src/services/paperSupplyService';
import { DEFAULT_PAPER_SUPPLY_THRESHOLDS } from '../../src/types/paperSupply';
import {
  readJsonBody,
  recordToBridgeStore,
  sendJson,
  validateBranchAndDeviceIds,
  verifyWebhookSecret,
} from './_shared';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === 'GET') {
    sendJson(res, 200, {
      endpoint: '/api/paper-supply/thingsboard',
      integration: 'ThingsBoard Rule Engine Telemetry Webhook',
      acceptedMethods: ['POST'],
      authHeader: 'x-branchconnect-secret (enforced when IOT_WEBHOOK_SECRET is configured)',
      examplePayload: {
        deviceId: 'TB-ESP32-DEL01',
        branchId: 'DEL-01',
        ts: Date.now(),
        values: {
          paper_sheets: 1920,
          ultrasonic_cm: 15.4,
          wifi_rssi: -61,
          device_online: true,
        },
        simulated: false,
      },
    });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST for ThingsBoard telemetry.' });
    return;
  }

  const auth = verifyWebhookSecret(req);
  if (!auth.authorized) {
    sendJson(res, 401, { error: 'Unauthorized webhook secret.' });
    return;
  }

  const parsedBody = await readJsonBody(req);
  if (!parsedBody.ok) {
    sendJson(res, parsedBody.status, { error: parsedBody.error });
    return;
  }

  const idCheck = validateBranchAndDeviceIds(parsedBody.data.branchId, parsedBody.data.deviceId);
  if (!idCheck.ok) {
    sendJson(res, 400, { error: idCheck.error });
    return;
  }

  const rawValues = parsedBody.data.values;
  if (!rawValues || typeof rawValues !== 'object' || Array.isArray(rawValues)) {
    sendJson(res, 400, { error: 'ThingsBoard telemetry requires a values object.' });
    return;
  }

  const valuesObj = rawValues as Record<string, unknown>;

  try {
    const reading = normalizeThingsBoardPayload(
      {
        deviceId: idCheck.deviceId,
        branchId: idCheck.branchId,
        ts: typeof parsedBody.data.ts === 'number' ? parsedBody.data.ts : undefined,
        values: {
          paper_sheets:
            typeof valuesObj.paper_sheets === 'number' ? valuesObj.paper_sheets : undefined,
          paper_percent:
            typeof valuesObj.paper_percent === 'number' ? valuesObj.paper_percent : undefined,
          ultrasonic_cm:
            typeof valuesObj.ultrasonic_cm === 'number' ? valuesObj.ultrasonic_cm : undefined,
          wifi_rssi: typeof valuesObj.wifi_rssi === 'number' ? valuesObj.wifi_rssi : undefined,
          device_online:
            typeof valuesObj.device_online === 'boolean' ? valuesObj.device_online : undefined,
        },
        simulated: Boolean(parsedBody.data.simulated),
      },
      DEFAULT_PAPER_SUPPLY_THRESHOLDS
    );

    const bridgeResult = recordToBridgeStore(reading);

    sendJson(res, 200, {
      ok: true,
      authMode: auth.authMode,
      reading,
      inventory: bridgeResult.inventory ?? null,
      activeAlerts: bridgeResult.activeAlerts,
    });
  } catch (err) {
    sendJson(res, 400, {
      error: err instanceof Error ? err.message : 'Invalid ThingsBoard telemetry payload.',
    });
  }
}
