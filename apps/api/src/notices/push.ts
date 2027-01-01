import { createECDH, hkdfSync } from 'node:crypto';
import type { Notice } from '@life/contract';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sendNotification } from 'web-push';
import { CONFIG, type Config } from '../core/config.js';

export interface Device {
  endpoint: string;
  p256dh: string;
  auth: string;
}
/** `gone`: the browser does not want notices any more, and never will with this address. */
export type Delivery = 'sent' | 'gone' | 'failed';

/** An appointment told an hour late is worth nothing. */
const LIVES_SECONDS = 60 * 60;
const TIMEOUT_MS = 10_000;

/**
 * The pair of keys that proves to the browsers' own services that a notice comes from this server. They are worked out
 * from JWT_SECRET, so there is nothing more to set up or store. With another secret, devices have to be turned on again.
 */
function vapidKeys(secret: string): { publicKey: string; privateKey: string } {
  for (let round = 0; ; round++) {
    const bytes = Buffer.from(hkdfSync('sha256', secret, '', `life:web-push:${round}`, 32));
    const pair = createECDH('prime256v1');
    try {
      pair.setPrivateKey(bytes);
    } catch {
      // Not every number is a key of this curve, though nearly all are.
      continue;
    }
    return { publicKey: pair.getPublicKey().toString('base64url'), privateKey: bytes.toString('base64url') };
  }
}

@Injectable()
export class Push {
  private readonly logger = new Logger('Push');
  private readonly keys: { publicKey: string; privateKey: string };
  private readonly subject: string;

  constructor(@Inject(CONFIG) config: Config) {
    this.keys = vapidKeys(config.jwtSecret);
    this.subject = config.siteUrl;
  }

  get publicKey(): string {
    return this.keys.publicKey;
  }

  /** The text is encrypted for the one browser; the service in between cannot read it. */
  async send({ endpoint, p256dh, auth }: Device, notice: Notice): Promise<Delivery> {
    try {
      await sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(notice), {
        vapidDetails: { subject: this.subject, ...this.keys },
        TTL: LIVES_SECONDS,
        urgency: 'high',
        timeout: TIMEOUT_MS,
      });
      return 'sent';
    } catch (error) {
      const status = (error as { statusCode?: unknown } | null)?.statusCode;
      if (status === 404 || status === 410) return 'gone';
      // Not the address: whoever has it could be sent to.
      this.logger.warn(`${new URL(endpoint).host} did not take a notice: ${typeof status === 'number' ? status : String(error)}`);
      return 'failed';
    }
  }
}
