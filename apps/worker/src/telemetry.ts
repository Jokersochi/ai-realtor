import * as Sentry from '@sentry/node';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';

let started = false;

export function initTelemetry(): void {
  if (started) return;
  started = true;

  const dsn = process.env.SENTRY_DSN;
  if (dsn) {
    Sentry.init({
      dsn,
      tracesSampleRate: 0.1,
      environment: process.env.NODE_ENV ?? 'development',
      release: process.env.SENTRY_RELEASE,
    });
  }

  const otlp = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  if (otlp) {
    const sdk = new NodeSDK({
      instrumentations: [
        getNodeAutoInstrumentations({
          '@opentelemetry/instrumentation-fs': { enabled: false },
        }),
      ],
    });
    try {
      sdk.start();
    } catch (err) {
      console.warn('[otel] failed to start:', (err as Error).message);
    }
  }
}

export function captureError(err: unknown, context?: Record<string, unknown>): void {
  console.error('[worker] error:', err, context);
  try {
    Sentry.captureException(err, { extra: context });
  } catch {
    /* noop */
  }
}
