import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

export const ACCESS_TOKEN_MS = 15 * 60_000;

export interface AccessClaims {
  userId: string;
  sessionId: string;
}

/** The algorithm, secret and lifetime are set where AuthModule registers JwtModule. */
@Injectable()
export class AccessTokens {
  constructor(@Inject(JwtService) private readonly jwt: JwtService) {}

  sign({ userId, sessionId }: AccessClaims): Promise<string> {
    return this.jwt.signAsync({ sub: userId, sid: sessionId });
  }

  /** Undefined for a missing, expired or forged token. */
  async verify(token: string | undefined): Promise<AccessClaims | undefined> {
    if (!token) return undefined;
    try {
      const { sub, sid } = await this.jwt.verifyAsync<Record<string, unknown>>(token);
      return typeof sub === 'string' && typeof sid === 'string' ? { userId: sub, sessionId: sid } : undefined;
    } catch {
      return undefined;
    }
  }
}

export const newRefreshSecret = () => randomBytes(32).toString('base64url');

/** Computable again from the old secret, so a lost answer can be repeated without storing the secret itself. */
export const nextRefreshSecret = (secret: string, jwtSecret: string) =>
  createHmac('sha256', jwtSecret).update(`refresh:${secret}`).digest('base64url');

export const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** Comparing hashes keeps the time the same for any content and any length. */
export const sameText = (a: string, b: string) => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
