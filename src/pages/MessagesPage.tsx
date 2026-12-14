import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import AppHeader from "../components/AppHeader";
import ChatList from "../components/chat/ChatList";
import ChatThread from "../components/chat/ChatThread";
import { listChats } from "../lib/inbox";
import type { ChatSummary } from "../lib/inbox";
import { useInterval } from "../lib/useInterval";
import "../styles/messages.css";

export default function MessagesPage() {
  const { chatId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const activeId = chatId && Number.isInteger(Number(chatId)) ? Number(chatId) : null;
  const aboutRaw = Number(params.get("product"));
  const aboutProductId = Number.isInteger(aboutRaw) && aboutRaw > 0 ? aboutRaw : null;

  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Messages | ISMS";
  }, []);

  const load = useCallback(async () => {
    try {
      setChats(await listChats());
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your messages.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, activeId]);

  useInterval(() => void load(), 10_000);

  return (
    <>
      <AppHeader />
      <main className="app-main chat-page">
        <div className={`chat-layout${activeId !== null ? " chat-layout--thread" : ""}`}>
          <ChatList
            chats={chats}
            activeId={activeId}
            loading={loading}
            error={error}
            onOpen={(id) => navigate(`/messages/${id}`)}
          />
          {activeId !== null ? (
            <ChatThread
              key={activeId}
              chatId={activeId}
              aboutProductId={aboutProductId}
              onBack={() => navigate("/messages")}
              onSent={() => {
                void load();
                // The item card was sent, so the address no longer needs it.
                if (aboutProductId) navigate(`/messages/${activeId}`, { replace: true });
              }}
            />
          ) : (
            <section className="chat-thread chat-thread--empty chat-thread--placeholder">
              <h3>Select a conversation</h3>
              <p>Pick a chat on the left, or message a seller from an item page.</p>
            </section>
          )}
        </div>
      </main>
    </>
  );
}
