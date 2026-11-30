
import { Injectable } from '@nestjs/common';
import {
  Registry,
  collectDefaultMetrics,
  Counter,
  Histogram,
  Gauge,
} from 'prom-client';

@Injectable()
export class MetricsService {
  private readonly registry: Registry;

  private readonly httpRequestCounter: Counter;
  private readonly httpRequestDuration: Histogram;
  private readonly activeRequests: Gauge;

  constructor() {
    this.registry = new Registry();

    collectDefaultMetrics({
      register: this.registry,
    });

    // Total HTTP requests
    this.httpRequestCounter = new Counter({
      name: 'http_requests_total',
      help: 'Total number of completed HTTP requests',
      labelNames: ['method', 'route', 'status_code'],
      registers: [this.registry],
    });

    // HTTP request duration
    this.httpRequestDuration = new Histogram({
      name: 'http_request_duration_seconds',
      help: 'HTTP request duration in seconds',
      labelNames: ['method', 'route', 'status_code'],
      buckets: [
        0.005,
        0.01,
        0.025,
        0.05,
        0.1,
        0.25,
        0.5,
        1,
        2.5,
        5,
        10,
      ],
      registers: [this.registry],
    });

    // Currently active HTTP requests
    this.activeRequests = new Gauge({
      name: 'http_active_requests',
      help: 'Number of currently active HTTP requests',
      registers: [this.registry],
    });
  }

  incrementActiveRequests(): void {
    this.activeRequests.inc();
  }

  decrementActiveRequests(): void {
    this.activeRequests.dec();
  }

  recordHttpRequest(
    method: string,
    route: string,
    statusCode: number,
    durationSeconds: number,
  ): void {
    const labels = {
      method,
      route,
      status_code: String(statusCode),
    };

    this.httpRequestCounter.inc(labels);

    this.httpRequestDuration.observe(
      labels,
      durationSeconds,
    );
  }

  async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }

  getContentType(): string {
    return this.registry.contentType;
  }
}
