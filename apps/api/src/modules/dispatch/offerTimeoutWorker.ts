import type { Logger } from 'pino';
import type { DispatchService } from './dispatch.service.js';

/**
 * ₹0 Redis-free MongoDB polling worker for 45-second dispatch offer timeouts.
 * Safely replaces BullMQ delayed jobs on a single API instance; uses atomic
 * conditional transitions in MongoDB so overlapping ticks never double-expire.
 */
export class OfferTimeoutWorker {
  private readonly dispatchService: DispatchService;
  private readonly logger: Logger;
  private readonly intervalMs: number;
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(options: {
    dispatchService: DispatchService;
    logger: Logger;
    intervalMs?: number;
  }) {
    this.dispatchService = options.dispatchService;
    this.logger = options.logger;
    this.intervalMs = options.intervalMs ?? 2_000;
  }

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, this.intervalMs);
    this.timer.unref();
    this.logger.info(
      { intervalMs: this.intervalMs },
      'OfferTimeoutWorker started (MongoDB polling mode — no Redis required)'
    );
  }

  public stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  public async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const expiredCount = await this.dispatchService.processExpiredOffers();
      if (expiredCount > 0) {
        this.logger.info({ expiredCount }, 'Expired timed-out dispatch offers');
      }
    } catch (err) {
      this.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'OfferTimeoutWorker tick failed'
      );
    } finally {
      this.running = false;
    }
  }
}
