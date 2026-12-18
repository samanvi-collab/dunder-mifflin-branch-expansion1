import type { IncomingMessage, ServerResponse } from 'node:http';
import { normalizeEsp32MqttPayload } from '../../src/services/paperSupplyService';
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
      endpoint: '/api/paper-supply/ingest',
      protocol: 'ESP32 -> MQTT Broker -> HTTP Bridge',
      acceptedMethods: ['POST'],
      authHeader: 'x-branchconnect-secret (enforced when IOT_WEBHOOK_SECRET is configured)',
      examplePayload: {
        branchId: 'BLR-01',
        deviceId: 'ESP32-HC-SR04-BLR01',
        distanceCm: 14.5,
        trayDepthCm: 25,
        mqttTopic: 'branchconnect/BLR-01/paper/telemetry',
        simulated: false,
      },
    });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST for telemetry ingestion.' });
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

  try {
    const reading = normalizeEsp32MqttPayload(
      {
        branchId: idCheck.branchId,
        deviceId: idCheck.deviceId,
        sheetsRemaining:
          typeof parsedBody.data.sheetsRemaining === 'number'
            ? parsedBody.data.sheetsRemaining
            : undefined,
        distanceCm:
          typeof parsedBody.data.distanceCm === 'number' ? parsedBody.data.distanceCm : undefined,
        trayDepthCm:
          typeof parsedBody.data.trayDepthCm === 'number'
            ? parsedBody.data.trayDepthCm
            : undefined,
        mqttTopic:
          typeof parsedBody.data.mqttTopic === 'string' ? parsedBody.data.mqttTopic : undefined,
        firmwareVersion:
          typeof parsedBody.data.firmwareVersion === 'string'
            ? parsedBody.data.firmwareVersion
            : undefined,
        recordedAtMs:
          typeof parsedBody.data.recordedAtMs === 'number'
            ? parsedBody.data.recordedAtMs
            : undefined,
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
      persistenceNote: 'Ephemeral serverless bridge active; ready for Firestore Admin persistence.',
    });
  } catch (err) {
    sendJson(res, 400, {
      error: err instanceof Error ? err.message : 'Invalid ESP32 telemetry payload.',
    });
  }
}
