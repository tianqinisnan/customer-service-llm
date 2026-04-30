import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** 仓库根目录（假定 `server` 位于根目录下，从 `server/src` 上溯两级） */
export const PROJECT_ROOT = path.join(__dirname, '..', '..');
