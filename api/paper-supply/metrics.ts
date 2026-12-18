import type { IncomingMessage, ServerResponse } from 'node:http';
import { getBridgePrometheusSnapshot, sendJson } from './_shared';

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed. Prometheus scrapes via GET.' });
    return;
  }

  const snapshot = getBridgePrometheusSnapshot();
  const format = req.headers.accept?.includes('application/json') ? 'json' : 'prometheus';

  if (format === 'json') {
    sendJson(res, 200, {
      endpoint: '/api/paper-supply/metrics',
      format: 'prometheus-exposition-text',
      sampleCount: snapshot.sampleCount,
      deviceCount: snapshot.deviceCount,
      activeAlertCount: snapshot.activeAlertCount,
      note: 'Metrics strictly reflect ingested telemetry on this runtime instance; no fabricated samples.',
      expositionText: snapshot.expositionText,
    });
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(snapshot.expositionText);
}
