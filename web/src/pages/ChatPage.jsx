import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import MarkdownContent from '../components/MarkdownContent.jsx';
import Modal from '../components/Modal.jsx';
import Toast from '../components/Toast.jsx';
import {
  fetchHistoryAppend,
  fetchHistoryDeleteSession,
  fetchHistoryLoad,
  fetchHistoryRename,
  fetchHistorySoftDeleteAnswer,
  fetchHistoryTurnFeedback,
} from '../api/historyApi.js';
import { clearAuth, loadAuth } from '../authStorage.js';
import { readChatSse } from '../utils/readChatSse.js';
import '../App.css';

function maskPhone(phone) {
  if (typeof phone !== 'string' || phone.length < 7) return phone ?? '';
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

const SUGGESTIONS = [
  '你好，请介绍一下你自己',
  '人工客服几点到几点在线？',
  '满多少元包邮？',
];

/**
 * 持久化 list → 主区消息；`isDelete` 的轮次不渲染助手气泡
 * @param {any[]} list
 * @param {number} sessionDataIndex
 */
function turnsToMessages(list, sessionDataIndex) {
  if (!Array.isArray(list) || !list.length) return [];
  const out = [];
  for (let t = 0; t < list.length; t += 1) {
    const turn = list[t];
    out.push({
      id: `s${sessionDataIndex}-t${t}-q`,
      role: 'user',
      content: turn.question ?? '',
      sessionDataIndex,
      turnIndex: t,
    });
    if (turn.isDelete === true) continue;
    out.push({
      id: `s${sessionDataIndex}-t${t}-a`,
      role: 'assistant',
      content: turn.answer ?? '',
      sessionDataIndex,
      turnIndex: t,
      feedback: turn.feedback,
    });
  }
  return out;
}

function showToastMessage(setter, text, ms = 2200) {
  setter(text);
  window.setTimeout(() => setter(''), ms);
}

export default function ChatPage() {
  const navigate = useNavigate();
  const auth = loadAuth();
  const userLabel = auth?.user
    ? `${auth.user.user_name} · ${maskPhone(auth.user.phone)}`
    : '';

  const [historyDoc, setHistoryDoc] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [activeSessionIndex, setActiveSessionIndex] = useState(/** @type {number | null} */(null));
  const [messages, setMessages] = useState(/** @type {any[]} */([]));
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [streamingAssistantId, setStreamingAssistantId] = useState(/** @type {string | null} */(null));
  /** 历史「⋯」菜单：Portal 定位用 viewport 坐标 */
  const [historyMenu, setHistoryMenu] = useState(/** @type {null | { dataIndex: number, label: string, top: number, right: number }} */(null));
  const [renameModal, setRenameModal] = useState(/** @type {null | { dataIndex: number, value: string }} */(null));
  const [deleteSessionDataIndex, setDeleteSessionDataIndex] = useState(/** @type {number | null} */(null));
  const [deleteAnswer, setDeleteAnswer] = useState(/** @type {null | { dataIndex: number, turnIndex: number }} */(null));

  const abortRef = useRef(null);
  const bottomRef = useRef(null);
  /** 有用/没用、软删回答等只刷新消息，不自动滚到底 */
  const skipNextScrollRef = useRef(false);

  const syncFromDoc = useCallback(
    (doc, dataIndex, { skipScroll = false } = {}) => {
      if (!doc?.data?.[dataIndex]) return;
      if (skipScroll) skipNextScrollRef.current = true;
      setMessages(turnsToMessages(doc.data[dataIndex].list, dataIndex));
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const a = loadAuth();
        if (!a) {
          setHistoryLoading(false);
          return;
        }
        const data = await fetchHistoryLoad(a);
        if (cancelled) return;
        setHistoryDoc(data);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
        }
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (skipNextScrollRef.current) {
      skipNextScrollRef.current = false;
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  useEffect(() => {
    if (!historyMenu) return;
    function onDocDown(e) {
      const t = e.target;
      if (!(t instanceof Element)) return;
      if (t.closest('.chat-history-menu-wrap') || t.closest('.chat-history-popover-portal')) return;
      setHistoryMenu(null);
    }
    function onScroll() {
      setHistoryMenu(null);
    }
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [historyMenu]);

  function handleLogout() {
    abortRef.current?.abort();
    clearAuth();
    navigate('/login', { replace: true });
  }

  function applySuggestion(text) {
    setInput(text);
  }

  function startNewChat() {
    if (streaming) {
      abortRef.current?.abort();
      setStreaming(false);
    }
    setStreamingAssistantId(null);
    setError('');
    setHistoryMenu(null);
    setActiveSessionIndex(null);
    setMessages([]);
  }

  function openHistorySession(dataIndex) {
    if (streaming) {
      abortRef.current?.abort();
      setStreaming(false);
    }
    if (!historyDoc?.data?.[dataIndex] || historyDoc.data[dataIndex].isDelete) return;
    setError('');
    setHistoryMenu(null);
    setActiveSessionIndex(dataIndex);
    setMessages(turnsToMessages(historyDoc.data[dataIndex].list, dataIndex));
  }

  const mainTitle =
    activeSessionIndex === null
      ? '新对话'
      : historyDoc?.data[activeSessionIndex]?.label || '对话';

  async function handleSend() {
    const text = input.trim();
    if (!text || streaming) return;
    const a = loadAuth();
    if (!a) {
      setError('未登录');
      return;
    }

    setError('');
    const userMsg = { id: crypto.randomUUID(), role: 'user', content: text };
    const assistantId = crypto.randomUUID();
    setMessages((m) => [
      ...m,
      userMsg,
      { id: assistantId, role: 'assistant', content: '' },
    ]);
    setInput('');
    setStreaming(true);
    setStreamingAssistantId(assistantId);

    abortRef.current?.abort();
    abortRef.current = new AbortController();

    const sessionIdxAtSend = activeSessionIndex;
    let accumulated = '';
    let streamFailed = false;

    const stripEmptyAssistant = () => {
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.role === 'assistant' && last.id === assistantId && !last.content) {
          return prev.slice(0, -1);
        }
        return prev;
      });
    };

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, phone: a.phone, encry: a.encry }),
        signal: abortRef.current.signal,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const msg =
          typeof data.error === 'string' ? data.error : res.statusText || '请求失败';
        const extra = typeof data.detail === 'string' ? `\n${data.detail}` : '';
        throw new Error(msg + extra);
      }

      await readChatSse(res, {
        onDelta: (delta) => {
          accumulated += delta;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: m.content + delta } : m,
            ),
          );
        },
        onDone: () => setStreaming(false),
        onError: (msg) => {
          streamFailed = true;
          setError(msg);
          setStreaming(false);
          setStreamingAssistantId(null);
          stripEmptyAssistant();
        },
      });
      setStreaming(false);

      if (streamFailed) return;

      try {
        const doc = await fetchHistoryAppend(a, {
          sessionIndex: sessionIdxAtSend,
          question: text,
          answer: accumulated,
        });
        setHistoryDoc(doc);
        const newIdx = sessionIdxAtSend === null ? doc.data.length - 1 : sessionIdxAtSend;
        setActiveSessionIndex(newIdx);
        syncFromDoc(doc, newIdx);
        setStreamingAssistantId(null);
      } catch (e) {
        setStreamingAssistantId(null);
        setError(
          (e instanceof Error ? e.message : String(e)) + '（回答未保存到历史）',
        );
      }
    } catch (e) {
      if (e.name === 'AbortError') {
        setStreaming(false);
        setStreamingAssistantId(null);
        return;
      }
      setError(e instanceof Error ? e.message : String(e));
      setStreaming(false);
      setStreamingAssistantId(null);
      stripEmptyAssistant();
    }
  }

  async function onCopyAnswer(text) {
    try {
      if (!text) {
        showToastMessage(setToast, '无内容可复制', 2000);
        return;
      }
      await navigator.clipboard.writeText(text);
      showToastMessage(setToast, '已复制', 2000);
    } catch {
      showToastMessage(setToast, '复制失败', 2000);
    }
  }

  async function onTurnFeedbackUseful(turnIndex, currentFb) {
    if (activeSessionIndex === null) return;
    const a = loadAuth();
    if (!a) return;
    const next = currentFb === 'useful' ? 'none' : 'useful';
    try {
      setError('');
      const doc = await fetchHistoryTurnFeedback(a, {
        sessionIndex: activeSessionIndex,
        turnIndex,
        feedback: next,
      });
      setHistoryDoc(doc);
      syncFromDoc(doc, activeSessionIndex, { skipScroll: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function onTurnFeedbackNotUseful(turnIndex, currentFb) {
    if (activeSessionIndex === null) return;
    const a = loadAuth();
    if (!a) return;
    const next = currentFb === 'not_useful' ? 'none' : 'not_useful';
    try {
      setError('');
      const doc = await fetchHistoryTurnFeedback(a, {
        sessionIndex: activeSessionIndex,
        turnIndex,
        feedback: next,
      });
      setHistoryDoc(doc);
      syncFromDoc(doc, activeSessionIndex, { skipScroll: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function confirmDeleteAnswer() {
    if (!deleteAnswer) return;
    const a = loadAuth();
    if (!a) return;
    const { dataIndex, turnIndex } = deleteAnswer;
    const sessionForSync = activeSessionIndex;
    try {
      setError('');
      const doc = await fetchHistorySoftDeleteAnswer(a, {
        sessionIndex: dataIndex,
        turnIndex,
      });
      setHistoryDoc(doc);
      setDeleteAnswer(null);
      if (sessionForSync === dataIndex) {
        syncFromDoc(doc, dataIndex, { skipScroll: true });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function submitRename() {
    if (!renameModal) return;
    const a = loadAuth();
    if (!a) return;
    const v = renameModal.value.trim();
    if (!v) {
      setError('对话名称不能为空');
      return;
    }
    try {
      setError('');
      const doc = await fetchHistoryRename(a, {
        sessionIndex: renameModal.dataIndex,
        label: v,
      });
      setHistoryDoc(doc);
      setRenameModal(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function confirmDeleteSession() {
    if (deleteSessionDataIndex === null) return;
    const a = loadAuth();
    if (!a) return;
    const idx = deleteSessionDataIndex;
    try {
      setError('');
      const doc = await fetchHistoryDeleteSession(a, { sessionIndex: idx });
      setHistoryDoc(doc);
      setDeleteSessionDataIndex(null);
      if (activeSessionIndex === idx) {
        startNewChat();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const showWelcome = messages.length === 0;
  const rawData = historyDoc?.data ?? [];

  return (
    <div className="chat-app chat-app-v4 chat-app-v5">
      <Toast message={toast} />
      {renameModal ? (
        <Modal
          open
          title="编辑对话名称"
          onClose={() => setRenameModal(null)}
          footer={
            <>
              <button type="button" className="btn-modal-ghost" onClick={() => setRenameModal(null)}>
                取消
              </button>
              <button type="button" className="btn-modal-primary" onClick={() => void submitRename()}>
                确定
              </button>
            </>
          }
        >
          <input
            className="modal-text-input"
            value={renameModal.value}
            onChange={(e) => setRenameModal((r) => (r ? { ...r, value: e.target.value } : r))}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submitRename();
            }}
          />
        </Modal>
      ) : null}

      {deleteSessionDataIndex !== null ? (
        <Modal
          open
          title="确定删除对话？"
          titleIcon={<span className="modal-warn-icon">!</span>}
          onClose={() => setDeleteSessionDataIndex(null)}
          footer={
            <>
              <button type="button" className="btn-modal-ghost" onClick={() => setDeleteSessionDataIndex(null)}>
                取消
              </button>
              <button type="button" className="btn-modal-danger" onClick={() => void confirmDeleteSession()}>
                删除
              </button>
            </>
          }
        >
          <p className="modal-desc">删除后，聊天记录将不可恢复。</p>
        </Modal>
      ) : null}

      {deleteAnswer ? (
        <Modal
          open
          title="确定删除此条回答？"
          onClose={() => setDeleteAnswer(null)}
          footer={
            <>
              <button type="button" className="btn-modal-ghost" onClick={() => setDeleteAnswer(null)}>
                取消
              </button>
              <button type="button" className="btn-modal-danger" onClick={() => void confirmDeleteAnswer()}>
                删除
              </button>
            </>
          }
        >
          <p className="modal-desc">确定要删除此条回答吗？</p>
        </Modal>
      ) : null}

      <aside className="chat-sidebar" aria-label="侧栏">
        <div className="chat-sidebar-top">
          <button type="button" className="chat-new-chat-btn" onClick={startNewChat}>
            新对话
          </button>
        </div>
        <div className="chat-sidebar-history">
          <div className="chat-sidebar-history-title">历史对话</div>
          <div className="chat-sidebar-history-body">
            {historyLoading ? (
              <div className="chat-sidebar-muted">加载中…</div>
            ) : rawData.filter((s) => !s.isDelete).length === 0 ? (
              <div className="chat-sidebar-muted">暂无记录</div>
            ) : (
              <ul className="chat-history-list" role="list">
                {rawData.map((session, dataIndex) => {
                  if (session.isDelete) return null;
                  return (
                    <li key={`session-${dataIndex}`} className="chat-history-row">
                      <button
                        type="button"
                        className={
                          dataIndex === activeSessionIndex
                            ? 'chat-history-item is-active'
                            : 'chat-history-item'
                        }
                        title={session.label}
                        onClick={() => openHistorySession(dataIndex)}
                        disabled={streaming}
                      >
                        {session.label}
                      </button>
                      <div className="chat-history-menu-wrap">
                        <button
                          type="button"
                          className="chat-history-more"
                          aria-label="更多"
                          aria-haspopup="menu"
                          aria-expanded={historyMenu?.dataIndex === dataIndex}
                          onClick={(e) => {
                            e.stopPropagation();
                            const btn = e.currentTarget;
                            const r = btn.getBoundingClientRect();
                            setHistoryMenu((prev) => {
                              if (prev?.dataIndex === dataIndex) return null;
                              return {
                                dataIndex,
                                label: session.label || '',
                                top: r.bottom + 4,
                                right: document.documentElement.clientWidth - r.right,
                              };
                            });
                          }}
                          disabled={streaming}
                        >
                          ⋯
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
        {historyMenu
          ? createPortal(
              <ul
                className="chat-history-popover chat-history-popover-portal"
                role="menu"
                style={{
                  position: 'fixed',
                  top: historyMenu.top,
                  right: historyMenu.right,
                  zIndex: 5000,
                }}
              >
                <li>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setRenameModal({ dataIndex: historyMenu.dataIndex, value: historyMenu.label });
                      setHistoryMenu(null);
                    }}
                  >
                    重命名
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="is-destructive"
                    role="menuitem"
                    onClick={() => {
                      setDeleteSessionDataIndex(historyMenu.dataIndex);
                      setHistoryMenu(null);
                    }}
                  >
                    删除
                  </button>
                </li>
              </ul>,
              document.body,
            )
          : null}
        <div className="chat-sidebar-user">
          {userLabel ? (
            <>
              <div className="user-badge" title={auth?.user?.phone}>
                {userLabel}
              </div>
              <div className="chat-sidebar-user-actions">
                <Link to="/login" className="btn-text-link">
                  切换账号
                </Link>
                <button type="button" className="btn-logout" onClick={handleLogout}>
                  退出登录
                </button>
              </div>
            </>
          ) : null}
        </div>
      </aside>

      <div className="chat-main-wrap">
        <header className="chat-topbar chat-topbar-compact chat-topbar-fixed">
          <div className="chat-topbar-center">
            <div className="chat-topbar-title">{mainTitle}</div>
            <div className="chat-topbar-sub">内容由 AI 生成</div>
          </div>
        </header>

        <div className="chat-main-scroll">
          <main className="chat-main">
            {showWelcome ? (
              <div className="chat-welcome">
                <h2 className="chat-welcome-heading">有什么我能帮你的吗？</h2>
                <div className="chat-chips" role="list">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} type="button" className="chat-chip" onClick={() => applySuggestion(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <ul className="chat-messages">
                {messages.map((m) => {
                  const isStreamingAssistant = m.role === 'assistant' && m.id === streamingAssistantId;
                  const showBar =
                    m.role === 'assistant' &&
                    m.turnIndex !== undefined &&
                    m.content &&
                    !isStreamingAssistant;
                  return (
                    <li
                      key={m.id}
                      className={
                        m.role === 'user' ? 'chat-msg chat-msg-user' : 'chat-msg chat-msg-assistant'
                      }
                    >
                      {m.role === 'user' ? (
                        <div className="chat-bubble-user">{m.content}</div>
                      ) : (
                        <div className="chat-assistant-block">
                          <div className="chat-bubble-assistant">
                            {m.content ? (
                              <MarkdownContent markdown={m.content} />
                            ) : isStreamingAssistant ? (
                              <span className="chat-typing">…</span>
                            ) : null}
                          </div>
                          {showBar ? (
                            <div className="assistant-toolbar" aria-label="操作">
                              <button
                                type="button"
                                className="assistant-tool-btn"
                                onClick={() => onCopyAnswer(m.content)}
                              >
                                复制
                              </button>
                              <button
                                type="button"
                                className={
                                  m.feedback === 'useful'
                                    ? 'assistant-tool-btn is-on'
                                    : 'assistant-tool-btn'
                                }
                                onClick={() => onTurnFeedbackUseful(m.turnIndex, m.feedback)}
                              >
                                有用
                              </button>
                              <button
                                type="button"
                                className={
                                  m.feedback === 'not_useful'
                                    ? 'assistant-tool-btn is-on'
                                    : 'assistant-tool-btn'
                                }
                                onClick={() => onTurnFeedbackNotUseful(m.turnIndex, m.feedback)}
                              >
                                没用
                              </button>
                              <button
                                type="button"
                                className="assistant-tool-btn is-destructive"
                                onClick={() => {
                                  if (activeSessionIndex === null) return;
                                  setDeleteAnswer({
                                    dataIndex: activeSessionIndex,
                                    turnIndex: m.turnIndex,
                                  });
                                }}
                              >
                                删除
                              </button>
                            </div>
                          ) : null}
                        </div>
                      )}
                    </li>
                  );
                })}
                <li ref={bottomRef} aria-hidden />
              </ul>
            )}

            {error ? (
              <div className="chat-error-banner" role="alert">
                {error}
              </div>
            ) : null}
          </main>
        </div>

        <footer className="chat-input-footer">
          <div className="chat-input-inner">
            <textarea
              className="chat-input-field"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="发消息…"
              disabled={streaming}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
            />
            <button
              type="button"
              className="chat-send-btn"
              onClick={() => void handleSend()}
              disabled={streaming || !input.trim()}
            >
              {streaming ? '生成中…' : '发送'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
