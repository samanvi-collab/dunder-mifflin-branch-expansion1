import type { IncomingMessage, ServerResponse } from 'node:http';
import { normalizeNodeRedPayload } from '../../src/services/paperSupplyService';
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
      endpoint: '/api/paper-supply/node-red',
      integration: 'Node-RED Flow Processor -> BranchConnect API',
      acceptedMethods: ['POST'],
      authHeader: 'x-branchconnect-secret (enforced when IOT_WEBHOOK_SECRET is configured)',
      examplePayload: {
        branchId: 'MUM-01',
        deviceId: 'ESP32-MUM-TRAY01',
        stockSheets: 840,
        flowId: 'flow-paper-stock-evaluator',
        simulated: false,
      },
    });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST for Node-RED ingestion.' });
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

  if (typeof parsedBody.data.stockSheets !== 'number') {
    sendJson(res, 400, { error: 'Node-RED payload requires numeric stockSheets.' });
    return;
  }

  try {
    const reading = normalizeNodeRedPayload(
      {
        branchId: idCheck.branchId,
        deviceId: idCheck.deviceId,
        stockSheets: parsedBody.data.stockSheets,
        flowId: typeof parsedBody.data.flowId === 'string' ? parsedBody.data.flowId : undefined,
        processedAtMs:
          typeof parsedBody.data.processedAtMs === 'number'
            ? parsedBody.data.processedAtMs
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
      lowStockAlertsTriggered: bridgeResult.activeAlerts.length,
      activeAlerts: bridgeResult.activeAlerts,
    });
  } catch (err) {
    sendJson(res, 400, {
      error: err instanceof Error ? err.message : 'Invalid Node-RED payload.',
    });
  }
}
