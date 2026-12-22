// Test veloci della logica (npm test): geometria, formato della piantina, unione delle versioni.
// Girano in Node con una pagina finta (happy-dom), senza browser e senza scheda video.
import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { environment:'happy-dom', setupFiles:['test/setup.js'], include:['test/**/*.test.js'] }
});
