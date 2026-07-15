import type { PlatformId } from '@shared/domain';
import type { PlatformAdapter } from './types';
import { GulGratisAdapter } from './gulgratis';
import { VintedAdapter } from './vinted';
import { DbaAdapter } from './dba';
import { FacebookAdapter } from './facebook';

export function createAdapterRegistry(): Record<PlatformId, PlatformAdapter> {
  return {
    gulgratis: new GulGratisAdapter(),
    vinted: new VintedAdapter(),
    dba: new DbaAdapter(),
    facebook: new FacebookAdapter(),
  };
}
