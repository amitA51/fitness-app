import { type Metric, onCLS, onFCP, onINP, onLCP, onTTFB } from 'web-vitals';
import { addBreadcrumb } from '../lib/sentryLazy';
import { logger } from '../utils/logger';

type MetricHandler = (metric: Metric) => void;

const logMetric: MetricHandler = (metric) => {
  if (import.meta.env.DEV) {
    logger.app.info(`[Web Vitals] ${metric.name}: ${metric.value.toFixed(2)} (${metric.rating})`);
  } else {
    // Production: send to Sentry as a breadcrumb + measurement on a transaction
    addBreadcrumb({
      category: 'web-vitals',
      message: `${metric.name}: ${metric.value.toFixed(2)} (${metric.rating})`,
      level: metric.rating === 'good' ? 'info' : 'warning',
      data: { name: metric.name, value: metric.value, rating: metric.rating },
    });
  }
};

export function initWebVitals(handler: MetricHandler = logMetric): void {
  onCLS(handler);
  onLCP(handler);
  onFCP(handler);
  onTTFB(handler);
  onINP(handler);
}
