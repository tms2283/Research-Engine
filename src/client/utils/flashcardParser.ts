export interface FlashcardPair {
  front: string;
  back: string;
}

export interface QuizQuestion {
  prompt: string;
  answer: string;
}

export function parseFlashcards(content: string): FlashcardPair[] {
  const cards: FlashcardPair[] = [];
  const normalized = content.replace(/\r\n/g, "\n");

  const frontBackBlocks = normalized.split(/(?=^\*\*Front:\*\*|^Front:|^###\s*Card\s+\d+)/gim);
  for (const block of frontBackBlocks) {
    const frontMatch = block.match(/(?:\*\*Front:\*\*|Front:)\s*([\s\S]*?)(?=(?:\*\*Back:\*\*|Back:)|$)/i);
    const backMatch = block.match(/(?:\*\*Back:\*\*|Back:)\s*([\s\S]*?)(?=(?:\*\*Front:\*\*|Front:|^###\s*Card|\n---|\n##\s|$))/i);
    if (frontMatch && backMatch) {
      cards.push({
        front: frontMatch[1].trim(),
        back: backMatch[1].trim()
      });
    }
  }
  if (cards.length) return cards;

  const qaBlocks = normalized.split(/(?=^Q[:.])/gim);
  for (const block of qaBlocks) {
    const qMatch = block.match(/^Q[:.]\s*([\s\S]*?)(?=^A[:.]|$)/im);
    const aMatch = block.match(/^A[:.]\s*([\s\S]*?)(?=^Q[:.]|$)/im);
    if (qMatch && aMatch) {
      cards.push({ front: qMatch[1].trim(), back: aMatch[1].trim() });
    }
  }

  return cards;
}

export function parseQuizQuestions(content: string): QuizQuestion[] {
  const questions: QuizQuestion[] = [];
  const normalized = content.replace(/\r\n/g, "\n");
  const blocks = normalized.split(/(?=^\d+\.\s)/m);
  for (const block of blocks) {
    const match = block.match(/^\d+\.\s*([\s\S]*?)(?=^Answer:|^A[:.]|$)/im);
    const answerMatch = block.match(/(?:^Answer:|^A[:.])\s*([\s\S]*?)(?=^\d+\.|$)/im);
    if (match && answerMatch) {
      questions.push({ prompt: match[1].trim(), answer: answerMatch[1].trim() });
    }
  }
  return questions;
}
