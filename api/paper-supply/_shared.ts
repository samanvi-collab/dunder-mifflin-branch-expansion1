import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import process from 'node:process';
import { BRANCH_SCHEMA_LIMITS, type Branch } from '../../src/types/branch';
import {
  DEFAULT_PAPER_SUPPLY_THRESHOLDS,
  type BranchPaperInventory,
  type PaperStockAlert,
  type PaperStockReading,
  type PaperSupplyDevice,
} from '../../src/types/paperSupply';
import {
  applyReadingToInventoryAndDevices,
  buildPrometheusMetricsPayload,
  evaluatePaperStockAlertsWithDeduplication,
} from '../../src/services/paperSupplyService';

const MAX_BODY_BYTES = 16_384;
const MAX_RECENT_READINGS = 200;

interface EphemeralBridgeStore {
  inventories: BranchPaperInventory[];
  readings: PaperStockReading[];
  devices: PaperSupplyDevice[];
  alerts: PaperStockAlert[];
}

const bridgeStore: EphemeralBridgeStore = {
  inventories: [],
  readings: [],
  devices: [],
  alerts: [],
};

export function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: Record<string, unknown>
): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export function verifyWebhookSecret(req: IncomingMessage): {
  authorized: boolean;
  authMode: 'secret_enforced' | 'open_demo';
} {
  const configuredSecret = process.env.IOT_WEBHOOK_SECRET?.trim();
  if (!configuredSecret) {
    return { authorized: true, authMode: 'open_demo' };
  }

  const headerSecret = req.headers['x-branchconnect-secret'];
  const authHeader = req.headers.authorization;
  let candidate = typeof headerSecret === 'string' ? headerSecret.trim() : '';

  if (!candidate && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    candidate = authHeader.slice(7).trim();
  }

  if (!candidate) {
    return { authorized: false, authMode: 'secret_enforced' };
  }

  const expectedBuf = Buffer.from(configuredSecret, 'utf8');
  const candidateBuf = Buffer.from(candidate, 'utf8');
  if (expectedBuf.length !== candidateBuf.length) {
    return { authorized: false, authMode: 'secret_enforced' };
  }

  return {
    authorized: timingSafeEqual(expectedBuf, candidateBuf),
    authMode: 'secret_enforced',
  };
}

export async function readJsonBody(
  req: IncomingMessage
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      return { ok: false, status: 413, error: 'Payload exceeds 16KB limit.' };
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return { ok: false, status: 400, error: 'Request body cannot be empty.' };
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'JSON body must be an object.' };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: 'Malformed JSON payload.' };
  }
}

export function validateBranchAndDeviceIds(
  branchId: unknown,
  deviceId: unknown
): { ok: true; branchId: string; deviceId: string } | { ok: false; error: string } {
  if (typeof branchId !== 'string' || !BRANCH_SCHEMA_LIMITS.BRANCH_ID_PATTERN.test(branchId.trim())) {
    return {
      ok: false,
      error: 'branchId must match BranchConnect format (e.g., BLR-01, MUM-01).',
    };
  }
  if (typeof deviceId !== 'string' || deviceId.trim().length < 3 || deviceId.trim().length > 64) {
    return {
      ok: false,
      error: 'deviceId must be a string between 3 and 64 characters.',
    };
  }
  return { ok: true, branchId: branchId.trim(), deviceId: deviceId.trim() };
}

export function recordToBridgeStore(reading: PaperStockReading): {
  inventory: BranchPaperInventory | undefined;
  activeAlerts: PaperStockAlert[];
} {
  const placeholderBranchMap = new Map<string, Branch>();
  const { inventories, devices } = applyReadingToInventoryAndDevices({
    reading,
    inventories: bridgeStore.inventories,
    devices: bridgeStore.devices,
    branchesById: placeholderBranchMap,
    thresholds: DEFAULT_PAPER_SUPPLY_THRESHOLDS,
  });

  bridgeStore.inventories = inventories;
  bridgeStore.devices = devices;
  bridgeStore.readings = [reading, ...bridgeStore.readings].slice(0, MAX_RECENT_READINGS);
  bridgeStore.alerts = evaluatePaperStockAlertsWithDeduplication(
    [reading],
    bridgeStore.alerts,
    placeholderBranchMap,
    DEFAULT_PAPER_SUPPLY_THRESHOLDS
  );

  return {
    inventory: bridgeStore.inventories.find((i) => i.branchId === reading.branchId),
    activeAlerts: bridgeStore.alerts.filter(
      (a) => a.branchId === reading.branchId && a.activeCondition
    ),
  };
}

export function getBridgePrometheusSnapshot(): {
  expositionText: string;
  sampleCount: number;
  deviceCount: number;
  activeAlertCount: number;
} {
  const { samples, expositionText } = buildPrometheusMetricsPayload(
    bridgeStore.inventories,
    bridgeStore.alerts,
    bridgeStore.devices
  );
  return {
    expositionText,
    sampleCount: samples.length,
    deviceCount: bridgeStore.devices.length,
    activeAlertCount: bridgeStore.alerts.filter((a) => a.activeCondition).length,
  };
}
