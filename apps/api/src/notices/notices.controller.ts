import { Controller, Headers, Inject } from '@nestjs/common';
import { sameText } from '../auth/tokens.js';
import { CONFIG, type Config } from '../core/config.js';
import { ApiException } from '../core/errors.js';
import { type Auth, CurrentAuth, Input, type InputOf, Route } from '../core/http.js';
import { Notices } from './notices.js';

@Controller()
export class NoticesController {
  constructor(
    @Inject(Notices) private readonly notices: Notices,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  @Route('noticeSettings')
  settings(@CurrentAuth() auth: Auth) {
    return this.notices.settings(auth.user.id);
  }

  @Route('saveNoticeSettings')
  save(@Input() { body }: InputOf<'saveNoticeSettings'>, @CurrentAuth() auth: Auth) {
    return this.notices.save(auth.user.id, body);
  }

  @Route('saveDevice')
  saveDevice(@Input() { body }: InputOf<'saveDevice'>, @CurrentAuth() auth: Auth) {
    return this.notices.saveDevice(auth, body);
  }

  @Route('removeDevice')
  removeDevice(@Input() { body }: InputOf<'removeDevice'>, @CurrentAuth() auth: Auth) {
    return this.notices.removeDevice(auth.user.id, body.endpoint);
  }

  @Route('testNotice')
  test(@Input() { body }: InputOf<'testNotice'>, @CurrentAuth() auth: Auth) {
    return this.notices.test(auth.user, body.endpoint);
  }

  /** Public, because a schedule has no sign-in. It brings the secret instead, and without one set nobody gets in. */
  @Route('runNotices')
  run(@Headers('authorization') given: string | undefined) {
    const { cronSecret } = this.config;
    if (!cronSecret || !sameText(given ?? '', `Bearer ${cronSecret}`)) throw new ApiException('UNAUTHENTICATED', 'Only the scheduler may start this');
    return this.notices.run();
  }
}
