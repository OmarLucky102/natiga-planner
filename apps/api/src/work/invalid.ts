import { ApiException } from '../core/errors.js';

/** A value the contract accepts but the stored data does not. */
export const invalid = (field: string, message: string) => new ApiException('VALIDATION', message, { [field]: message });
