import type { FluencyAnalysis, GrammarAnalysis, VocabularyAnalysis } from "./api";

// Display-only examples. Opening the sample never creates a session or uses provider quota.
export const sampleFluency: FluencyAnalysis = {
  session_id: "sample",
  timed_words: 306,
  analyzed_seconds: 144,
  speaking_rate_wpm: 127.5,
  articulation_rate_wpm: 153,
  pause_count: 12,
  long_pause_count: 3,
  total_pause_seconds: 24,
  filler_count: 4,
  repetition_count: 0,
  restart_count: 0,
  fluency_score: 82,
  note: "Your pace was steady. Try a short pause when you need time to choose a word.",
  findings: [
    {
      id: "1",
      type: "filler",
      text: "um",
      occurrences: 4,
      detail: "Try pausing silently before starting the next sentence.",
    },
  ],
};

export const sampleGrammar: GrammarAnalysis = {
  session_id: "sample",
  provider: "sample",
  sentences_analyzed: 26,
  words_analyzed: 306,
  grammar_score: 78,
  issue_count: 2,
  issues: [
    {
      id: "1",
      turn_id: null,
      category: "tense",
      original: "Last summer I go to Kerala with my cousins.",
      corrected: "Last summer I went to Kerala with my cousins.",
      explanation: "The trip happened last summer. Use “went” for the past tense of “go”.",
      confidence: 1,
    },
    {
      id: "2",
      turn_id: null,
      category: "subject_verb_agreement",
      original: "My cousin love the beaches there.",
      corrected: "My cousin loves the beaches there.",
      explanation:
        "“My cousin” refers to one person, so the verb takes an “s” in the present tense.",
      confidence: 1,
    },
  ],
};

export const sampleVocabulary: VocabularyAnalysis = {
  session_id: "sample",
  provider: "sample",
  words_analyzed: 306,
  unique_words: 162,
  lexical_diversity: 162 / 306,
  vocabulary_score: 88,
  issue_count: 2,
  issues: [
    {
      id: "1",
      type: "repeated_phrase",
      confidence: 1,
      text: "very nice",
      occurrences: 3,
      example: "The view of the hills was very nice.",
      suggestions: ["stunning", "breathtaking", "picturesque"],
      explanation: "Choose a word that describes how the view made you feel.",
    },
    {
      id: "2",
      type: "basic_word",
      confidence: 1,
      text: "good",
      occurrences: 5,
      example: "The food was really good.",
      suggestions: ["flavorful", "delicious", "fragrant"],
      explanation: "Try describing the flavors you remember.",
    },
  ],
};
