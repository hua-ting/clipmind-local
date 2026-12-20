export type Lesson = [
  title: string,
  idea: string,
  example: string,
  task: string,
];
export type Course = {
  id: string;
  category: string;
  tags?: string[];
  label?: string;
  minutes?: number;
  prompts?: string[];
  title: string;
  goal: string;
  lessons: Lesson[];
  quiz: [question: string, options: string[], answer: number, why: string];
};
import catalog from "./catalog.json";
export const courses = catalog as Course[];
