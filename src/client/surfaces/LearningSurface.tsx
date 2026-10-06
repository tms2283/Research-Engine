import { BookOpen, ChevronLeft, ChevronRight, GraduationCap, Layers, Lightbulb, Loader2, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { Artifact, ArtifactType, EgressControl, ProjectSnapshot, SelectionRecord } from "../../shared/types";
import { parseFlashcards, parseQuizQuestions, type FlashcardPair, type QuizQuestion } from "../utils/flashcardParser";

interface LearningSurfaceProps {
  projectId: string;
  snapshot: ProjectSnapshot | null;
  activeSelection: SelectionRecord | null;
  resolveEgress: (actionLabel: string) => Promise<EgressControl | undefined>;
  onGenerated: () => void | Promise<void>;
  onGoToOutputs?: () => void;
  onError: (message: string) => void;
  onNotice?: (message: string) => void;
}

const LEARNING_TYPES: ArtifactType[] = ["flashcards", "quiz", "study-guide"];

export function LearningSurface({
  projectId,
  snapshot,
  activeSelection,
  resolveEgress,
  onGenerated,
  onGoToOutputs,
  onError,
  onNotice
}: LearningSurfaceProps) {
  const [generating, setGenerating] = useState<ArtifactType | null>(null);
  const [reviewArtifact, setReviewArtifact] = useState<Artifact | null>(null);
  const [flashcards, setFlashcards] = useState<FlashcardPair[]>([]);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showQuizAnswer, setShowQuizAnswer] = useState(false);
  const [loadingReview, setLoadingReview] = useState(false);
  const [dueCount, setDueCount] = useState(0);
  const [schedule, setSchedule] = useState<{ totalCards: number; dueNow: number; dueTomorrow: number; nextDueAt: string | null } | null>(null);
  const [deckMode, setDeckMode] = useState(false);
  const [deckCards, setDeckCards] = useState<Array<{ id: string; front: string; back: string }>>([]);
  const [savingDeck, setSavingDeck] = useState(false);
  const [understanding, setUnderstanding] = useState<Awaited<ReturnType<typeof api.getUnderstandingMeter>> | null>(null);

  useEffect(() => {
    if (!projectId) return;
    void api.getUnderstandingMeter(projectId)
      .then(setUnderstanding)
      .catch(() => setUnderstanding(null));
    void api.getFlashcardSchedule(projectId)
      .then((result) => {
        setSchedule(result);
        setDueCount(result.dueNow);
      })
      .catch(() => {
        setSchedule(null);
        setDueCount(0);
      });
  }, [projectId, snapshot?.sources, snapshot?.artifacts]);

  const recentLearning = useMemo(() => {
    return (snapshot?.artifacts ?? [])
      .filter((artifact) => LEARNING_TYPES.includes(artifact.type))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .slice(0, 6);
  }, [snapshot?.artifacts]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!reviewArtifact) return;
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        if (reviewArtifact.type === "flashcards") {
          setFlipped((value) => !value);
        } else if (reviewArtifact.type === "quiz") {
          setShowQuizAnswer(true);
        }
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        if (reviewArtifact.type === "flashcards" && flashcards.length) {
          setCardIndex((index) => Math.min(index + 1, flashcards.length - 1));
          setFlipped(false);
        } else if (reviewArtifact.type === "quiz" && quizQuestions.length) {
          setCardIndex((index) => Math.min(index + 1, quizQuestions.length - 1));
          setShowQuizAnswer(false);
        }
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        if (reviewArtifact.type === "flashcards" && flashcards.length) {
          setCardIndex((index) => Math.max(index - 1, 0));
          setFlipped(false);
        } else if (reviewArtifact.type === "quiz" && quizQuestions.length) {
          setCardIndex((index) => Math.max(index - 1, 0));
          setShowQuizAnswer(false);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [reviewArtifact, flashcards.length, quizQuestions.length]);

  async function generate(type: ArtifactType) {
    if (!projectId) return;
    setGenerating(type);
    try {
      await api.generateArtifact({
        projectId,
        type,
        selectionId: activeSelection?.id,
        instructions: type === "flashcards"
          ? "Create spaced-repetition flashcards with front/back pairs and [S#] source trails."
          : type === "quiz"
            ? "Create a 8-question quiz with answer key and passage citations."
            : "Create a structured study guide with sections, key terms, and review questions.",
        egress: await resolveEgress(`Generate ${type} artifact`)
      });
      await onGenerated();
      onNotice?.(`${type} artifact drafted — review inline or open Outputs`);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setGenerating(null);
    }
  }

  async function startReview(artifact: Artifact) {
    setLoadingReview(true);
    setReviewArtifact(artifact);
    setCardIndex(0);
    setFlipped(false);
    setShowQuizAnswer(false);
    try {
      const content = artifact.content?.trim()
        ? artifact.content
        : (await api.getArtifact(projectId, artifact.id)).content;
      if (artifact.type === "flashcards") {
        const parsed = parseFlashcards(content);
        if (!parsed.length) {
          onError("Could not parse flashcards from artifact — check Front/Back or Q/A format.");
          setReviewArtifact(null);
          return;
        }
        setFlashcards(parsed);
        setQuizQuestions([]);
      } else if (artifact.type === "quiz") {
        const parsed = parseQuizQuestions(content);
        if (!parsed.length) {
          onError("Could not parse quiz questions — check numbered questions with Answer: lines.");
          setReviewArtifact(null);
          return;
        }
        setQuizQuestions(parsed);
        setFlashcards([]);
      } else {
        onNotice?.("Study guides open best in Outputs — inline review supports flashcards and quizzes.");
        setReviewArtifact(null);
      }
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
      setReviewArtifact(null);
    } finally {
      setLoadingReview(false);
    }
  }

  function closeReview() {
    setReviewArtifact(null);
    setFlashcards([]);
    setQuizQuestions([]);
    setDeckCards([]);
    setDeckMode(false);
    setCardIndex(0);
    setFlipped(false);
    setShowQuizAnswer(false);
  }

  async function saveArtifactToDeck(artifact: Artifact) {
    setSavingDeck(true);
    try {
      const result = await api.importFlashcards(projectId, { artifactId: artifact.id });
      onNotice?.(`Saved ${result.imported} cards to spaced deck`);
      const due = await api.listDueFlashcards(projectId);
      setDueCount(due.dueCount);
      const nextSchedule = await api.getFlashcardSchedule(projectId);
      setSchedule(nextSchedule);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSavingDeck(false);
    }
  }

  async function startDueDeckReview() {
    setLoadingReview(true);
    try {
      const due = await api.listDueFlashcards(projectId);
      if (!due.cards.length) {
        onNotice?.("No cards due — import flashcards or check back later.");
        return;
      }
      setDeckMode(true);
      setDeckCards(due.cards.map((card) => ({ id: card.id, front: card.front, back: card.back })));
      setReviewArtifact({ id: "deck", projectId, type: "flashcards", title: "Spaced deck", content: "", currentVersion: 1, metadataJson: {}, trustSummaryJson: {}, createdAt: "", updatedAt: "" });
      setFlashcards(due.cards.map((card) => ({ front: card.front, back: card.back })));
      setCardIndex(0);
      setFlipped(false);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoadingReview(false);
    }
  }

  async function rateCurrentCard(rating: "again" | "hard" | "good" | "easy") {
    if (!deckMode || !deckCards[cardIndex]) return;
    try {
      await api.reviewFlashcard(deckCards[cardIndex].id, rating);
      const nextIndex = cardIndex + 1;
      if (nextIndex >= deckCards.length) {
        const due = await api.listDueFlashcards(projectId);
        setDueCount(due.dueCount);
        const nextSchedule = await api.getFlashcardSchedule(projectId);
        setSchedule(nextSchedule);
        onNotice?.("Deck session complete");
        closeReview();
        return;
      }
      setCardIndex(nextIndex);
      setFlipped(false);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  const activeFlashcard = flashcards[cardIndex];
  const activeQuiz = quizQuestions[cardIndex];

  return (
    <div className="learning-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Learning Studio</span>
          <h1>Recall Objects</h1>
          <p>Flashcards, quizzes, and study guides grounded in your corpus{activeSelection ? " — scoped to current selection" : ""}.</p>
        </div>
        {onGoToOutputs && (
          <button type="button" className="secondary-button" onClick={onGoToOutputs}>Open Outputs</button>
        )}
        {dueCount > 0 && (
          <button type="button" className="primary-button" disabled={loadingReview} onClick={() => void startDueDeckReview()}>
            Study due ({dueCount})
          </button>
        )}
      </div>

      {schedule && schedule.totalCards > 0 && (
        <section className="fsrs-schedule-strip" aria-label="Spaced repetition schedule">
          <span><strong>{schedule.dueNow}</strong> due now</span>
          <span><strong>{schedule.dueTomorrow}</strong> due tomorrow</span>
          <span>{schedule.totalCards} cards in deck</span>
          {schedule.nextDueAt && schedule.dueNow === 0 && (
            <span className="muted">Next review {new Date(schedule.nextDueAt).toLocaleString()}</span>
          )}
        </section>
      )}

      {understanding && understanding.topics.length > 0 && (
        <section className="understanding-meter-panel" aria-label="Understanding meter">
          <div className="section-title"><GraduationCap size={16} /><span>Understanding meter</span></div>
          <p className="chat-hint">
            Library coverage vs your recall — {understanding.summary.totalSources} sources, {understanding.summary.totalPassages} passages, {understanding.summary.totalFlashcards} flashcards.
          </p>
          <div className="understanding-meter-grid">
            {understanding.topics.slice(0, 6).map((topic) => (
              <article key={topic.topic} className={`understanding-topic recommendation-${topic.recommendation}`}>
                <strong>{topic.topic}</strong>
                <div className="understanding-bars">
                  <span title="Library coverage">Lib {Math.round(topic.libraryScore * 100)}%</span>
                  <span title="Recall mastery">You {Math.round(topic.masteryScore * 100)}%</span>
                </div>
                <small>{topic.recommendation.toUpperCase()} — {topic.rationale}</small>
              </article>
            ))}
          </div>
        </section>
      )}

      {!reviewArtifact ? (
        <>
          <div className="learning-grid">
            <button disabled={!!generating} onClick={() => void generate("flashcards")}>
              {generating === "flashcards" ? <Loader2 size={22} className="spin" /> : <Layers size={22} />}
              <strong>Flashcards</strong>
              <span>FSRS-ready cards with source trail</span>
            </button>
            <button disabled={!!generating} onClick={() => void generate("quiz")}>
              {generating === "quiz" ? <Loader2 size={22} className="spin" /> : <Lightbulb size={22} />}
              <strong>Quiz</strong>
              <span>Questions with answer key + citations</span>
            </button>
            <button disabled={!!generating} onClick={() => void generate("study-guide")}>
              {generating === "study-guide" ? <Loader2 size={22} className="spin" /> : <BookOpen size={22} />}
              <strong>Study Guide</strong>
              <span>Depth-engine review path</span>
            </button>
          </div>

          <section className="learning-recent">
            <div className="section-title"><GraduationCap size={16} /><span>Recent learning artifacts</span></div>
            {recentLearning.length === 0 ? (
              <p className="chat-hint">No flashcards, quizzes, or study guides yet — generate one above.</p>
            ) : (
              <ul className="learning-artifact-list">
                {recentLearning.map((artifact: Artifact) => (
                  <li key={artifact.id}>
                    <div>
                      <strong>{artifact.title}</strong>
                      <span className="mode-chip">{artifact.type}</span>
                      <small>{new Date(artifact.updatedAt).toLocaleString()}</small>
                    </div>
                    {(artifact.type === "flashcards" || artifact.type === "quiz") && (
                      <div className="learning-artifact-actions">
                        <button
                          type="button"
                          className="secondary-button small"
                          disabled={loadingReview}
                          onClick={() => void startReview(artifact)}
                        >
                          Review
                        </button>
                        {artifact.type === "flashcards" && (
                          <button
                            type="button"
                            className="secondary-button small"
                            disabled={savingDeck}
                            onClick={() => void saveArtifactToDeck(artifact)}
                          >
                            Save to deck
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : (
        <section className="learning-review-panel">
          <div className="learning-review-header">
            <div>
              <span className="eyebrow">{reviewArtifact.type === "flashcards" ? "Flashcard review" : "Quiz review"}</span>
              <h2>{reviewArtifact.title}</h2>
            </div>
            <button type="button" className="secondary-button" onClick={closeReview}>Exit review</button>
          </div>

          {reviewArtifact.type === "flashcards" && activeFlashcard && (
            <>
              <div className={`flashcard-stage${flipped ? " flipped" : ""}`} onClick={() => setFlipped((value) => !value)}>
                <div className="flashcard-face front">
                  <span className="flashcard-label">Front</span>
                  <p>{activeFlashcard.front}</p>
                </div>
                <div className="flashcard-face back">
                  <span className="flashcard-label">Back</span>
                  <p>{activeFlashcard.back}</p>
                </div>
              </div>
              <p className="chat-hint">Click or press Space to flip · Arrow keys to navigate</p>
              <div className="learning-review-controls">
                <button type="button" className="secondary-button" disabled={cardIndex === 0} onClick={() => { setCardIndex((index) => index - 1); setFlipped(false); }}>
                  <ChevronLeft size={16} /> Prev
                </button>
                <span>{cardIndex + 1} / {flashcards.length}</span>
                <button type="button" className="secondary-button" disabled={cardIndex >= flashcards.length - 1} onClick={() => { setCardIndex((index) => index + 1); setFlipped(false); }}>
                  Next <ChevronRight size={16} />
                </button>
                {!deckMode && (
                  <button type="button" className="secondary-button" onClick={() => setFlipped(false)}>
                    <RotateCcw size={16} /> Reset
                  </button>
                )}
              </div>
              {deckMode && flipped && (
                <div className="fsrs-rating-row">
                  <button type="button" className="danger-button small" onClick={() => void rateCurrentCard("again")}>Again</button>
                  <button type="button" className="secondary-button small" onClick={() => void rateCurrentCard("hard")}>Hard</button>
                  <button type="button" className="primary-button small" onClick={() => void rateCurrentCard("good")}>Good</button>
                  <button type="button" className="secondary-button small" onClick={() => void rateCurrentCard("easy")}>Easy</button>
                </div>
              )}
            </>
          )}

          {reviewArtifact.type === "quiz" && activeQuiz && (
            <>
              <div className="quiz-stage">
                <span className="flashcard-label">Question {cardIndex + 1}</span>
                <p>{activeQuiz.prompt}</p>
                {showQuizAnswer ? (
                  <div className="quiz-answer">
                    <strong>Answer</strong>
                    <p>{activeQuiz.answer}</p>
                  </div>
                ) : (
                  <button type="button" className="primary-button" onClick={() => setShowQuizAnswer(true)}>Reveal answer</button>
                )}
              </div>
              <div className="learning-review-controls">
                <button type="button" className="secondary-button" disabled={cardIndex === 0} onClick={() => { setCardIndex((index) => index - 1); setShowQuizAnswer(false); }}>
                  <ChevronLeft size={16} /> Prev
                </button>
                <span>{cardIndex + 1} / {quizQuestions.length}</span>
                <button type="button" className="secondary-button" disabled={cardIndex >= quizQuestions.length - 1} onClick={() => { setCardIndex((index) => index + 1); setShowQuizAnswer(false); }}>
                  Next <ChevronRight size={16} />
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
