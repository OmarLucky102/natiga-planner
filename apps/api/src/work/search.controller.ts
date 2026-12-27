import { Controller, Inject } from '@nestjs/common';
import { type Auth, CurrentAuth, Input, type InputOf, Route } from '../core/http.js';
import { Search } from './search.js';

@Controller()
export class SearchController {
  constructor(@Inject(Search) private readonly search: Search) {}

  @Route('search')
  find(@Input() { query }: InputOf<'search'>, @CurrentAuth() auth: Auth) {
    return this.search.find(auth.user, query.q);
  }
}
