import { Controller, Inject } from '@nestjs/common';
import { Database } from './database.js';
import { Route } from './http.js';

@Controller()
export class HealthController {
  constructor(@Inject(Database) private readonly database: Database) {}

  @Route('health')
  async health() {
    await this.database.ping();
    return { ok: true as const };
  }
}
