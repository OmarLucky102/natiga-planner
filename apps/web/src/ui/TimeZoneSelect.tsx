import { zTimeZone } from '@life/contract';
import type { ComponentProps } from 'react';
import { Select } from './Field';

/** The time zone of this device, or UTC when the browser will not say. */
export function deviceTimeZone(): string {
  const found = zTimeZone.safeParse(Intl.DateTimeFormat().resolvedOptions().timeZone);
  return found.success ? found.data : 'UTC';
}

const ZONES = Intl.supportedValuesOf('timeZone');

interface TimeZoneSelectProps extends Omit<ComponentProps<'select'>, 'children'> {
  /** The saved or found zone. Listed even when the browser lists it under another name. */
  known: string;
}

export function TimeZoneSelect({ known, ...rest }: TimeZoneSelectProps) {
  const zones = ZONES.includes(known) ? ZONES : [known, ...ZONES];
  return (
    <Select dir="ltr" {...rest}>
      {zones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}
    </Select>
  );
}
