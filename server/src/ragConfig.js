import path from 'path';
import { PROJECT_ROOT } from './config.js';

export const KNOWLEDGE_ROOT = path.join(PROJECT_ROOT, 'data', 'knowledge');
export const KNOWLEDGE_PUBLIC_DIR = path.join(KNOWLEDGE_ROOT, 'public');
export const KNOWLEDGE_PRIVATE_DIR = path.join(KNOWLEDGE_ROOT, 'private');
export const RAG_INDEX_ROOT = path.join(KNOWLEDGE_ROOT, '.index');
export const RAG_INDEX_PUBLIC_FILE = path.join(RAG_INDEX_ROOT, 'public.json');
export const RAG_INDEX_PRIVATE_DIR = path.join(RAG_INDEX_ROOT, 'private');

/** 公开池取 Top-K */
export const RAG_TOP_K_PUBLIC = Math.max(1, Number(process.env.RAG_TOP_K_PUBLIC) || 4);
/** 当前用户私有池取 Top-K */
export const RAG_TOP_K_PRIVATE = Math.max(1, Number(process.env.RAG_TOP_K_PRIVATE) || 4);
/** 合并后最终片段数上限 */
export const RAG_TOP_K_MERGED = Math.max(1, Number(process.env.RAG_TOP_K_MERGED) || 6);

/** 为 false 时不检索、不注入上下文（便于调试基座模型） */
export const RAG_ENABLED = !/^(0|false|no)$/i.test(String(process.env.RAG_ENABLED ?? 'true'));

/**
 * 嵌入或检索失败时是否仍继续对话（无 RAG 上下文）。
 * 为 false 时嵌入失败返回 502。
 */
export const RAG_FALLBACK_ON_ERROR = !/^(0|false|no)$/i.test(
  String(process.env.RAG_FALLBACK_ON_ERROR ?? 'true'),
);

export const RAG_CHUNK_MAX_CHARS = Math.max(200, Number(process.env.RAG_CHUNK_MAX_CHARS) || 600);
export const RAG_CHUNK_OVERLAP = Math.max(0, Number(process.env.RAG_CHUNK_OVERLAP) || 80);
