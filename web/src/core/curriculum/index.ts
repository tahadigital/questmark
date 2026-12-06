export {
  CURRICULUM_METADATA,
  CURRICULUM_TOPICS,
  getCurriculumSubjects,
  getCurriculumTopicById,
  getCurriculumTopics,
  resolveCurriculumSystem,
  type CurriculumMetadataEntry,
  type CurriculumStage,
  type CurriculumSystem,
  type CurriculumTopic,
  type GetCurriculumTopicsOptions,
  type YksField,
} from './maarifCurriculum';

export {
  TOPIC_QUIZ_BANK,
  getQuizBankStats,
  getTopicQuiz,
  getTopicQuizCoverage,
  type GetTopicQuizOptions,
  type QuizDifficulty,
  type TopicQuizQuestion,
} from './topicQuizBank';

export {
  AiQuizParseError,
  buildAiQuizPrompts,
  canGenerateAiQuiz,
  extractJsonPayload,
  generateAiTopicQuestions,
  getAiQuizAvailability,
  parseAiQuizResponse,
  type AiQuizAvailability,
  type AiQuizGenerateFailureReason,
  type AiQuizGenerateResult,
  type AiQuizTopicInput,
  type AiSettingsLike,
  type GenerateAiQuizParams,
  type ParseAiQuizMeta,
} from './aiQuizGenerator';
