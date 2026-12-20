import { Share } from "./share";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bookmark,
  RotateCcw,
} from "lucide-react";
import {
  knowledgeCards,
  readDeck,
  reviewKey,
  schedule,
  type KnowledgeCard,
  type ReviewDeck,
} from "./knowledge-cards";
import "./review.css";

export function useReviewDeck() {
  const [deck, setDeck] = useState<ReviewDeck>({});
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    function sync(event?: StorageEvent) {
      if (event && event.key !== null && event.key !== reviewKey) return;
      try {
        setDeck(readDeck());
        setStorageError(false);
      } catch {
        setStorageError(true);
      }
    }
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function change(update: (current: ReviewDeck) => ReviewDeck) {
    let current = deck;
    try {
      if (!storageError) current = readDeck();
    } catch {
      setStorageError(true);
    }
    const next = update(current);
    setDeck(next);
    try {
      localStorage.setItem(reviewKey, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

  return {
    deck,
    storageError,
    add(id: string) {
      change((current) =>
        current[id]
          ? current
          : { ...current, [id]: { stage: 0, due: Date.now() } },
      );
    },
    remove(id: string) {
      change((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    },
    rate(id: string, remembered: boolean) {
      change((current) => {
        const now = Date.now();
        const record = current[id];
        if (!record || record.due > now) return current;
        return { ...current, [id]: schedule(record, remembered, now) };
      });
    },
  };
}

type DeckControls = ReturnType<typeof useReviewDeck>;
const href = (id: string) => "#review/" + id;
const date = (time: number) =>
  new Date(time).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export function LessonCard({
  card,
  controls,
}: {
  card: KnowledgeCard;
  controls: DeckControls;
}) {
  const saved = !!controls.deck[card.id];
  return (
    <section className="lessonCard">
      <div>
        <BookOpen aria-hidden="true" />
        <h3>本节知识卡片</h3>
      </div>
      <p>{card.question}</p>
      <div className="reviewActions">
        <a href={href(card.id)}>查看卡片</a>
        {saved ? (
          <span>已加入复习</span>
        ) : (
          <button onClick={() => controls.add(card.id)}>
            <Bookmark aria-hidden="true" />
            加入复习
          </button>
        )}
      </div>
    </section>
  );
}

export function Review({
  id,
  controls,
}: {
  id?: string;
  controls: DeckControls;
}) {
  const { deck, storageError } = controls;
  const [, tick] = useState(0);
  const now = Date.now();
  useEffect(() => {
    const timer = window.setInterval(() => tick((value) => value + 1), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const queue = knowledgeCards
    .filter((card) => deck[card.id])
    .sort((a, b) => deck[a.id].due - deck[b.id].due);
  const due = queue.filter((card) => deck[card.id].due <= now);
  const selected = knowledgeCards.find((card) => card.id === id);

  return (
    <div className="reviewPage">
      {storageError && <p role="alert">浏览器暂时无法保存复习记录。</p>}
      {id && (
        <a href="#review" className="backLearn">
          <ArrowLeft />
          返回复习
        </a>
      )}
      {selected ? (
        <ReviewCard
          key={selected.id}
          card={selected}
          controls={controls}
          now={now}
          next={due.find((card) => card.id !== selected.id)}
        />
      ) : (
        <>
          <div className="shelfTitle">
            <h1>知识卡片</h1>
            <p>先回想答案，再翻开卡片。根据回忆结果安排下一次复习。</p>
          </div>
          <div className="reviewSummary">
            <div>
              <h2>我的复习</h2>
              <p>
                {due.length} 张待复习 · 共 {queue.length} 张
              </p>
            </div>
            {due[0] && (
              <a className="primary" href={href(due[0].id)}>
                开始复习
                <ArrowRight />
              </a>
            )}
          </div>
          {id && <p role="status">找不到这张卡片。</p>}
          {!queue.length && (
            <p>打开下方任意卡片即可加入复习，也可以从课程小节添加。</p>
          )}
          {queue.length > 0 && (
            <ul className="reviewList">
              {queue.map((card) => (
                <li key={card.id}>
                  <a href={href(card.id)}>
                    <span>{card.question}</span>
                    <small>
                      {deck[card.id].due <= now
                        ? "待复习"
                        : "下次 " + date(deck[card.id].due)}
                    </small>
                  </a>
                </li>
              ))}
            </ul>
          )}
          <h2 className="reviewCatalogTitle">全部卡片</h2>
          <div className="reviewCatalog">
            {knowledgeCards.map((card) => (
              <a href={href(card.id)} key={card.id}>
                <small>{card.lesson}</small>
                <strong>{card.question}</strong>
              </a>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ReviewCard({
  card,
  controls,
  now,
  next,
}: {
  card: KnowledgeCard;
  controls: DeckControls;
  now: number;
  next?: KnowledgeCard;
}) {
  const [revealed, reveal] = useState(false);
  const record = controls.deck[card.id];
  const due = !!record && record.due <= now;
  return (
    <article className="reviewCard">
      <small>
        {card.course} · {card.lesson}
      </small>
      <h1>{card.question}</h1>
      {revealed ? (
        <div className="case">
          <strong>参考答案</strong>
          <p>{card.answer}</p>
        </div>
      ) : (
        <button className="primary showAnswer" onClick={() => reveal(true)}>
          <RotateCcw />
          翻开答案
        </button>
      )}
      {record && (
        <p role="status">{due ? "待复习" : "下次复习 " + date(record.due)}</p>
      )}
      <div className="reviewActions">
        {!record && (
          <button onClick={() => controls.add(card.id)}>
            <Bookmark />
            加入复习
          </button>
        )}
        {revealed && due && (
          <>
            <button onClick={() => controls.rate(card.id, false)}>
              没想起来
            </button>
            <button
              className="primary"
              onClick={() => controls.rate(card.id, true)}
            >
              想起来了
            </button>
          </>
        )}
        {revealed && record && !due && next && (
          <a className="primary" href={href(next.id)}>
            下一张待复习
            <ArrowRight />
          </a>
        )}
        <a href={"#course/" + card.id}>查看原课</a>
        <Share
          label="分享卡片"
          title={card.question}
          path={"review/" + card.id}
          lines={["来自 " + card.course + " · " + card.lesson]}
          answer={card.answer}
        />
        {record && (
          <button onClick={() => controls.remove(card.id)}>移出复习</button>
        )}
      </div>
    </article>
  );
}
