/**
 * 解析 POST /api/chat 返回的 text/event-stream（data: JSON\n\n）
 * 兼容旧版非流式：`Content-Type: application/json` 且 `{ "reply": "..." }`
 * @param {Response} response
 * @param {{ onDelta?: (s: string) => void, onDone?: () => void, onError?: (msg: string) => void }} handlers
 */
export async function readChatSse(response, { onDelta, onDone, onError }) {
  const ct = response.headers.get('content-type') ?? '';
  if (ct.includes('application/json')) {
    try {
      const data = await response.json();
      if (typeof data.error === 'string') {
        onError?.(data.error);
        return;
      }
      if (typeof data.reply === 'string' && data.reply.length > 0) {
        onDelta?.(data.reply);
        onDone?.();
        return;
      }
    } catch (e) {
      onError?.(e instanceof Error ? e.message : String(e));
    }
    onError?.('响应不是有效的对话 JSON');
    return;
  }

  if (!response.body) {
    onError?.('响应体为空');
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sep;
      while ((sep = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        const line = block.split('\n').find((l) => l.startsWith('data: '));
        if (!line) continue;
        let json;
        try {
          json = JSON.parse(line.slice(6).trim());
        } catch {
          continue;
        }
        if (typeof json.error === 'string') {
          onError?.(json.error);
          return;
        }
        if (typeof json.delta === 'string' && json.delta.length > 0) {
          onDelta?.(json.delta);
        }
        if (json.done === true) {
          onDone?.();
          return;
        }
      }
    }

    const tail = buffer.trim();
    if (tail) {
      const line = tail.split('\n').find((l) => l.startsWith('data: '));
      if (line) {
        try {
          const json = JSON.parse(line.slice(6).trim());
          if (typeof json.delta === 'string' && json.delta.length > 0) {
            onDelta?.(json.delta);
          }
          if (json.done === true) {
            onDone?.();
            return;
          }
        } catch {
          /* ignore */
        }
      }
    }
    onDone?.();
  } catch (e) {
    onError?.(e instanceof Error ? e.message : String(e));
  }
}
