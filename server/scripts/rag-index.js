import { buildAllIndexes } from '../src/ragBuildIndex.js';

buildAllIndexes().catch((err) => {
  console.error(err);
  process.exit(1);
});
