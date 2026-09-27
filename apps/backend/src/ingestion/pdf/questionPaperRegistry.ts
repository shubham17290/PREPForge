export type QuestionPaperMetadata = {
  fileName: string;
  year: number;
  paper: string;
  expectedQuestions: number;
};

export const QUESTION_PAPER_REGISTRY: QuestionPaperMetadata[] = [
  {
    fileName: "2007_questions.json",
    year: 2007,
    paper: "CS",
    expectedQuestions: 85,
  },
  {
    fileName: "2008_CS_questions.json",
    year: 2008,
    paper: "CS",
    expectedQuestions: 65,
  },
  {
    fileName: "2009_CS_questions.json",
    year: 2009,
    paper: "CS",
    expectedQuestions: 65,
  },
  {
    fileName: "2010_CS_questions.json",
    year: 2010,
    paper: "CS",
    expectedQuestions: 65,
  },
  {
    fileName: "2011_CS_questions.json",
    year: 2011,
    paper: "CS",
    expectedQuestions: 65,
  },
  {
    fileName: "2012_CS_questions.json",
    year: 2012,
    paper: "CS",
    expectedQuestions: 65,
  },
  {
    fileName: "2013_CS_questions.json",
    year: 2013,
    paper: "CS",
    expectedQuestions: 65,
  },
  {
    fileName: "2014_CS_questions.json",
    year: 2014,
    paper: "CS",
    expectedQuestions: 65,
  },
  {
    fileName: "2015_CS_questions.json",
    year: 2015,
    paper: "CS",
    expectedQuestions: 65,
  },
  {
    fileName: "2016_CS_questions.json",
    year: 2016,
    paper: "CS",
    expectedQuestions: 65,
  },
  {
    fileName: "2017_CS1_questions.json",
    year: 2017,
    paper: "CS1",
    expectedQuestions: 65,
  },
  {
    fileName: "2017_CS2_questions.json",
    year: 2017,
    paper: "CS2",
    expectedQuestions: 65,
  },
  {
    fileName: "2018_CS_questions.json",
    year: 2018,
    paper: "CS",
    expectedQuestions: 65,
  },
  {
    fileName: "2019_CS_questions.json",
    year: 2019,
    paper: "CS",
    expectedQuestions: 65,
  },
  {
    fileName: "2020_CS_questions.json",
    year: 2020,
    paper: "CS",
    expectedQuestions: 65,
  },
  {
    fileName: "2021_CS_questions.json",
    year: 2021,
    paper: "CS",
    expectedQuestions: 65,
  },
  {
    fileName: "2022_CS_questions.json",
    year: 2022,
    paper: "CS",
    expectedQuestions: 65,
  },
  {
    fileName: "2023_CS_questions.json",
    year: 2023,
    paper: "CS",
    expectedQuestions: 65,
  },
  {
    fileName: "2024_CS1_questions.json",
    year: 2024,
    paper: "CS1",
    expectedQuestions: 65,
  },
  {
    fileName: "2024_CS2_questions.json",
    year: 2024,
    paper: "CS2",
    expectedQuestions: 65,
  },
  {
    fileName: "2025_CS1_questions.json",
    year: 2025,
    paper: "CS1",
    expectedQuestions: 65,
  },
  {
    fileName: "2025_CS2_questions.json",
    year: 2025,
    paper: "CS2",
    expectedQuestions: 65,
  },
  {
    fileName: "2026_CS1_questions.json",
    year: 2026,
    paper: "CS1",
    expectedQuestions: 65,
  },
  {
    fileName: "2026_CS2_questions.json",
    year: 2026,
    paper: "CS2",
    expectedQuestions: 65,
  },
];

export function getQuestionPaperMetadata(fileName: string): QuestionPaperMetadata | undefined {
  return QUESTION_PAPER_REGISTRY.find((paper) => paper.fileName === fileName);
}
