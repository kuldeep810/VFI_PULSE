import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Ban, Check, ChevronLeft, MessageSquare, Pencil, Send, Trash2, X } from 'lucide-react';
import { ROLE_LABELS, toYMD, todayYMD, type Conversation, type DirectMessage, type User } from '@vfi/shared';
import { api } from '@/api/client';
import { useConversations, useLookup, useThread, useUsers } from '@/api/hooks';
import { useMe } from '@/auth/AuthContext';
import { Avatar, Button, ConfirmDialog, EmptyState, SearchInput, Spinner } from '@/components/ui';
import { useRun } from '@/components/ui/toast';
import { cx, fmtDate, fmtDateTime, timeAgo } from '@/lib/format';
import { paths } from '@/lib/nav';
import { useSaved } from '@/lib/saved';

const roleLine = (u: User) => [ROLE_LABELS[u.role], u.designation].filter(Boolean).join(' · ');
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayOf = (iso: string) => toYMD(new Date(iso));
const dayLabel = (iso: string) => (dayOf(iso) === todayYMD() ? 'Today' : fmtDate(dayOf(iso)));

export default function Messages() {
  const { userId } = useParams();
  return (
    <div className="animate-fade">
      <div className="flex h-[calc(100dvh-104px)] min-h-[380px] overflow-hidden rounded-lg border border-stone-line bg-white shadow-card md:h-[calc(100dvh-112px)]">
        <aside className={cx('w-full shrink-0 flex-col border-stone-line md:flex md:w-[300px] md:border-r', userId ? 'hidden' : 'flex')}>
          <PeopleList activeId={userId} />
        </aside>
        <section className={cx('min-w-0 flex-1 flex-col md:flex', userId ? 'flex' : 'hidden')}>
          {userId ? (
            <Thread key={userId} peerId={userId} />
          ) : (
            <div className="m-auto">
              <EmptyState icon={MessageSquare} title="Your messages" body="Choose a person on the left to start or continue a conversation. Only the two of you can see it here." />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/** Existing chats first, then everyone else who can be messaged. */
function PeopleList({ activeId }: { activeId?: string }) {
  const me = useMe();
  const users = useUsers();
  const { conversations, isLoading } = useConversations();
  const lk = useLookup();
  const [q, setQ] = useState('');
  const { chats, people } = useMemo(() => {
    const s = q.trim().toLowerCase();
    const match = (u: User) => !s || `${u.name} ${u.designation ?? ''}`.toLowerCase().includes(s);
    const started = new Set(conversations.map((c) => c.userId));
    return {
      chats: conversations.flatMap((c) => {
        const user = lk.user(c.userId);
        return user && match(user) ? [{ c, user }] : [];
      }),
      people: users.filter((u) => u.id !== me.id && u.status === 'active' && !started.has(u.id) && match(u)),
    };
  }, [q, users, conversations, lk, me.id]);

  return (
    <>
      <div className="border-b border-stone-line p-3">
        <h1 className="mb-2.5 text-[16px] font-semibold tracking-tight">Messages</h1>
        <SearchInput value={q} onChange={setQ} placeholder="Search people…" />
      </div>
      <div className="scroll-thin flex-1 overflow-y-auto">
        {isLoading ? (
          <Spinner />
        ) : (
          <>
            {chats.length > 0 && <ListHeading>Chats</ListHeading>}
            {chats.map(({ c, user }) => (
              <PersonRow key={user.id} user={user} active={user.id === activeId} conversation={c} sub={`${c.last.fromId === me.id ? 'You: ' : ''}${c.last.deletedAt ? 'Message deleted' : c.last.text}`} />
            ))}
            {people.length > 0 && <ListHeading>{chats.length > 0 ? 'Other people' : 'People'}</ListHeading>}
            {people.map((u) => (
              <PersonRow key={u.id} user={u} active={u.id === activeId} sub={roleLine(u)} />
            ))}
            {!chats.length && !people.length && (
              <p className="px-4 py-8 text-center text-[13px] text-ink-500">{q.trim() ? 'No people match' : 'There is nobody else to message yet.'}</p>
            )}
          </>
        )}
      </div>
    </>
  );
}

const ListHeading = ({ children }: { children: string }) => (
  <div className="px-4 pb-1 pt-3 text-[11px] font-medium uppercase tracking-wide text-ink-400">{children}</div>
);

function PersonRow({ user, sub, active, conversation: c }: { user: User; sub: string; active: boolean; conversation?: Conversation }) {
  return (
    <Link
      to={paths.messagesWith(user.id)}
      aria-current={active ? 'true' : undefined}
      className={cx('flex items-center gap-2.5 px-4 py-2.5', active ? 'bg-accent-50' : 'hover:bg-ivory-100')}
    >
      <Avatar user={user} size={34} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={cx('min-w-0 flex-1 truncate text-[13.5px]', c?.unread ? 'font-semibold' : 'font-medium')}>{user.name}</span>
          {c && <span className="shrink-0 text-[11px] text-ink-400">{timeAgo(c.last.createdAt)}</span>}
        </span>
        <span className="flex items-center gap-2">
          <span className={cx('min-w-0 flex-1 truncate text-[12.5px]', c?.unread ? 'text-ink' : 'text-ink-500')}>{sub}</span>
          {!!c?.unread && (
            <span className="shrink-0 rounded-full bg-accent px-1.5 text-[11px] leading-[18px] text-white tabular" aria-label={`${c.unread} unread`}>
              {c.unread}
            </span>
          )}
        </span>
      </span>
    </Link>
  );
}

function Thread({ peerId }: { peerId: string }) {
  const me = useMe();
  const lk = useLookup();
  const run = useRun();
  const users = useUsers();
  const peer = lk.user(peerId);
  const { data, isLoading, error, hasNextPage, isFetchingNextPage, fetchNextPage } = useThread(peerId);
  const messages = useMemo(() => [...(data?.pages ?? [])].reverse().flatMap((p) => p.messages), [data]);
  const [text, setText, clearText] = useSaved(`message.${peerId}`, '');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null); // the unsent draft is kept meanwhile
  const [deleting, setDeleting] = useState<DirectMessage | null>(null);
  const [sending, setSending] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const atBottom = useRef(true);
  const oldHeight = useRef<number | null>(null); // set while older messages load, to hold the reading position

  const lastId = messages[messages.length - 1]?.id;
  const firstId = messages[0]?.id;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (oldHeight.current !== null) {
      el.scrollTop += el.scrollHeight - oldHeight.current;
      oldHeight.current = null;
    } else if (atBottom.current) el.scrollTop = el.scrollHeight;
  }, [firstId, lastId]);

  // Mark as read only while the chat is actually on screen.
  const unread = messages.some((m) => m.toId === me.id && !m.readAt);
  useEffect(() => {
    if (!unread) return;
    const mark = () => {
      if (document.visibilityState === 'visible') void api.post(`/messages/${peerId}/read`).catch(() => undefined);
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [unread, lastId, peerId]);

  const refreshChat = [['thread', peerId], ['conversations']];
  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    atBottom.current = true;
    const ok = await run(() => api.post<{ message: DirectMessage }>(`/messages/${peerId}`, { text: body }), undefined, refreshChat);
    setSending(false);
    if (ok) clearText();
    input.current?.focus();
  };
  const startEdit = (m: DirectMessage) => {
    setEditing({ id: m.id, text: m.text });
    input.current?.focus();
  };
  const saveEdit = async () => {
    const body = editing?.text.trim();
    if (!editing || !body || sending) return;
    setSending(true);
    const ok = await run(() => api.patch(`/messages/${peerId}/${editing.id}`, { text: body }), undefined, refreshChat);
    setSending(false);
    if (ok) setEditing(null);
    input.current?.focus();
  };
  const remove = async (m: DirectMessage) => {
    setDeleting(null);
    if (editing?.id === m.id) setEditing(null);
    await run(() => api.del(`/messages/${peerId}/${m.id}`), undefined, refreshChat);
  };
  const value = editing ? editing.text : text;
  const submit = () => void (editing ? saveEdit() : send());
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && editing) {
      e.preventDefault();
      setEditing(null);
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };
  const loadOlder = () => {
    oldHeight.current = scroller.current?.scrollHeight ?? null;
    void fetchNextPage().then((r) => r.isError && (oldHeight.current = null));
  };

  if (!users.length) return <Spinner />;
  if (!peer || peer.id === me.id)
    return (
      <div className="m-auto">
        <EmptyState icon={MessageSquare} title="Person not found" action={<Link to={paths.messages} className="text-[13px] font-medium text-accent">Back to messages</Link>} />
      </div>
    );

  const last = messages[messages.length - 1];
  return (
    <>
      <header className="flex items-center gap-3 border-b border-stone-line px-4 py-2.5">
        <Link to={paths.messages} className="-ml-1.5 p-1 text-ink-500 md:hidden" aria-label="Back to messages">
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <Avatar user={peer} size={34} />
        <div className="min-w-0">
          <h2 className="truncate text-[14px] font-semibold">{peer.name}</h2>
          <p className="truncate text-[12px] text-ink-500">
            {roleLine(peer)}
          </p>
        </div>
      </header>

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
        className="scroll-thin flex-1 overflow-y-auto bg-ivory-50 px-4 py-4"
        role="log"
        aria-label={`Conversation with ${peer.name}`}
      >
        {isLoading ? (
          <Spinner />
        ) : error && !messages.length ? (
          <p className="py-10 text-center text-[13px] text-ink-500">Messages could not be loaded. Please refresh the page.</p>
        ) : !messages.length ? (
          <p className="py-10 text-center text-[13px] text-ink-500">No messages yet. Say hello to {peer.name.split(' ')[0]}.</p>
        ) : (
          <>
            {hasNextPage && (
              <div className="mb-3 text-center">
                <Button size="sm" onClick={loadOlder} loading={isFetchingNextPage}>
                  Load older messages
                </Button>
              </div>
            )}
            {messages.map((m, i) => {
              const mine = m.fromId === me.id;
              const prev = messages[i - 1];
              const newDay = !prev || dayOf(prev.createdAt) !== dayOf(m.createdAt);
              return (
                <Fragment key={m.id}>
                  {newDay && <div className="my-3 text-center text-[11.5px] text-ink-400">{dayLabel(m.createdAt)}</div>}
                  <div className={cx('group flex', mine ? 'justify-end' : 'justify-start', !newDay && prev.fromId === m.fromId ? 'mt-1' : 'mt-2.5')}>
                    {mine && !m.deletedAt && (
                      <span className="mr-1 flex shrink-0 items-center self-center text-ink-400 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
                        {peer.status === 'active' && (
                          <button type="button" onClick={() => startEdit(m)} className="rounded p-1.5 hover:bg-stone-soft hover:text-ink" aria-label="Edit message" title="Edit">
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button type="button" onClick={() => setDeleting(m)} className="rounded p-1.5 hover:bg-stone-soft hover:text-red-600" aria-label="Delete message" title="Delete">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    )}
                    {m.deletedAt ? (
                      <div className="flex items-center gap-1.5 rounded-lg border border-dashed border-ink-300 px-3 py-2 text-[12.5px] italic text-ink-500">
                        <Ban className="h-3.5 w-3.5 shrink-0" />
                        {mine ? 'You deleted this message' : 'This message was deleted'}
                        <span className="text-[10.5px] not-italic">{clock(m.createdAt)}</span>
                      </div>
                    ) : (
                      <div
                        className={cx(
                          'max-w-[80%] rounded-lg px-3 py-2 sm:max-w-[70%]',
                          mine ? 'bg-accent text-white' : 'border border-stone-line bg-white text-ink',
                          editing?.id === m.id && 'ring-2 ring-amber-400 ring-offset-2 ring-offset-ivory-50',
                        )}
                      >
                        <p className="whitespace-pre-wrap break-words text-[13.5px] leading-relaxed [overflow-wrap:anywhere]">{m.text}</p>
                        <p className={cx('mt-0.5 flex items-center justify-end gap-1 text-[10.5px]', mine ? 'text-white/75' : 'text-ink-400')}>
                          {m.editedAt && (
                            <span className={cx('inline-flex items-center gap-0.5 rounded px-1 font-medium', mine ? 'bg-white/20 text-white' : 'bg-amber-50 text-amber-800')} title={`Edited ${fmtDateTime(m.editedAt)}`}>
                              <Pencil className="h-2.5 w-2.5" />
                              Edited
                            </span>
                          )}
                          {clock(m.createdAt)}
                        </p>
                      </div>
                    )}
                  </div>
                </Fragment>
              );
            })}
            {last.fromId === me.id && !last.deletedAt && <p className="mt-1 text-right text-[11px] text-ink-400">{last.readAt ? 'Seen' : 'Sent'}</p>}
          </>
        )}
      </div>

      {editing && (
        <div className="flex items-center gap-2 border-t border-amber-200 bg-amber-50 px-4 py-1.5 text-[12.5px] text-amber-900">
          <Pencil className="h-3.5 w-3.5 shrink-0" />
          <span className="flex-1">Editing your message</span>
          <button type="button" onClick={() => setEditing(null)} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-amber-100">
            <X className="h-3.5 w-3.5" />
            Cancel
          </button>
        </div>
      )}
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && void remove(deleting)}
        title="Delete this message?"
        confirmLabel="Delete"
        danger
        body={`It will be removed for both of you. ${peer.name.split(' ')[0]} will see that a message was deleted, but not what it said.`}
      />
      {peer.status === 'active' ? (
        <form
          className="flex items-end gap-2 border-t border-stone-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <textarea
            ref={input}
            rows={Math.min(5, Math.max(1, value.split('\n').length))}
            value={value}
            maxLength={4000}
            onChange={(e) => (editing ? setEditing({ ...editing, text: e.target.value }) : setText(e.target.value))}
            onKeyDown={onKey}
            placeholder={`Message ${peer.name.split(' ')[0]}…`}
            aria-label={editing ? 'Edit message' : `Message ${peer.name}`}
            className="min-h-[36px] flex-1 resize-none rounded-md border border-stone-line bg-white px-3 py-[7px] text-[13.5px] leading-[20px] placeholder:text-ink-400 focus:border-accent/50 focus:outline-none focus:ring-2 focus:ring-accent/15"
          />
          <Button type="submit" variant="primary" icon={editing ? Check : Send} loading={sending} disabled={!value.trim()}>
            {editing ? 'Save' : 'Send'}
          </Button>
        </form>
      ) : (
        <p className="border-t border-stone-line px-4 py-3 text-center text-[12.5px] text-ink-500">This account is inactive and can no longer receive messages.</p>
      )}
    </>
  );
}
