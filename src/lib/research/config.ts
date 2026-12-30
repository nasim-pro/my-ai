import type { ResearchDepth } from "@/lib/types";

export interface ResearchProfile {
  id: ResearchDepth;
  label: string;
  hint: string;
  /** Sub-questions created in the planning step */
  questions: number;
  /** Extra adaptive follow-up rounds after the first pass */
  followupRounds: number;
  /** Maximum number of follow-up questions added in total */
  maxFollowups: number;
  /** Hard cap on distinct websites/pages collected in one run */
  maxTotalSources: number;
  /** Target length of the final report */
  words: number;
  /** How many pages per question get an LLM note-extraction pass */
  extractPerQuestion: number;
}

export const RESEARCH_PROFILES: Record<ResearchDepth, ResearchProfile> = {
  quick: {
    id: "quick",
    label: "Quick",
    hint: "3 questions, no follow-up round. Fastest — best for small local models.",
    questions: 3,
    followupRounds: 0,
    maxFollowups: 0,
    maxTotalSources: 12,
    words: 400,
    extractPerQuestion: 2,
  },
  standard: {
    id: "standard",
    label: "Standard",
    hint: "5 questions plus one adaptive follow-up round. A balanced, cited report.",
    questions: 5,
    followupRounds: 1,
    maxFollowups: 2,
    maxTotalSources: 24,
    words: 800,
    extractPerQuestion: 3,
  },
  deep: {
    id: "deep",
    label: "Deep",
    hint: "7 questions plus two adaptive follow-up rounds. Most thorough, slowest.",
    questions: 7,
    followupRounds: 2,
    maxFollowups: 4,
    maxTotalSources: 40,
    words: 1200,
    extractPerQuestion: 4,
  },
};

export const RESEARCH_DEPTHS: ResearchDepth[] = ["quick", "standard", "deep"];
