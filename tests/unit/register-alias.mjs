import { register } from 'node:module';

// Los módulos de src importan con el alias `@/` de tsconfig. El runner de
// node:test no lo resuelve; este hook solo existe para `yarn test:unit`.
register('./alias-hooks.mjs', import.meta.url);
