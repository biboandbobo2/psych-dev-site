import {
  addDoc, collection, doc, getDoc, onSnapshot, query, serverTimestamp, updateDoc, where,
} from 'firebase/firestore';
import type { QuestionAnswer, Test, TestQuestion } from '../types/tests';
import { db } from './firebase';
import { questionsDocRef } from './tests';
import { normalizeQuestion } from './testsNormalization';

const COLLECTION = 'testQuestionFeedback';

export interface FeedbackContext {
  test: Pick<Test, 'id' | 'title' | 'course' | 'questions'>;
  questionIndex: number;
  displayedAnswers: QuestionAnswer[];
  selectedAnswer: string | null;
}

export interface QuestionFeedback {
  id: string;
  testId: string;
  testTitle: string;
  questionIndex: number;
  question: TestQuestion;
  selectedIndex: number | null;
  answerOrder: number[];
  text: string;
  reviewed: boolean;
  createdAt: Date;
}

export class QuestionChangedError extends Error {}

export async function sendQuestionFeedback(
  { test, questionIndex, displayedAnswers, selectedAnswer }: FeedbackContext, text: string
) {
  // Rules сверяют исходный снимок целиком, в том числе для старого формата options.
  const content = await getDoc(questionsDocRef(test.id));
  const source = content.exists() ? content : await getDoc(doc(db, 'tests', test.id));
  const raw = source.data()?.questions?.[questionIndex];
  const question = test.questions[questionIndex];
  if (!raw || JSON.stringify(normalizeQuestion(raw, questionIndex)) !== JSON.stringify(question)) {
    throw new QuestionChangedError();
  }
  const indexOf = (id: string) => question.answers.findIndex((answer) => answer.id === id);
  await addDoc(collection(db, COLLECTION), {
    courseId: test.course, testId: test.id, testTitle: test.title,
    questionIndex, question: raw,
    answerOrder: displayedAnswers.map((answer) => indexOf(answer.id)),
    selectedIndex: selectedAnswer === null ? null : indexOf(selectedAnswer),
    text: text.trim(), createdAt: serverTimestamp(), reviewed: false,
  });
}

export function watchQuestionFeedback(
  courseId: string, receive: (items: QuestionFeedback[]) => void, fail: (error: Error) => void
) {
  const request = query(collection(db, COLLECTION), where('courseId', '==', courseId));
  return onSnapshot(request, (snapshot) => {
    const items = snapshot.docs.map((entry): QuestionFeedback => {
      const data = entry.data({ serverTimestamps: 'estimate' });
      const question = normalizeQuestion(data.question, data.questionIndex);
      return {
        id: entry.id, testId: data.testId, testTitle: data.testTitle,
        questionIndex: data.questionIndex, question,
        answerOrder: data.answerOrder, selectedIndex: data.selectedIndex,
        text: data.text, reviewed: data.reviewed, createdAt: data.createdAt.toDate(),
      };
    });
    receive(items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()));
  }, fail);
}

export function markFeedbackReviewed(id: string, reviewed: boolean) {
  return updateDoc(doc(db, COLLECTION, id), { reviewed });
}
