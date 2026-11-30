export {
  buildLayoutInputsFromDb,
  generateBookPdf,
  type GenerateBookOptions,
  type GeneratedBookResult,
} from './client';
export { buildCompactHeaderBanner, buildCoverBoxes, type CoverBuildInput, type LayoutBox } from './covers';
export { embedNotoSans, loadNotoSansFonts, type EmbeddedFontPair, type FontBytes } from './fonts';
export {
  DEFAULT_BOOK_CONFIG,
  PAPER_SIZES,
  planBookLayout,
  type AnswerKeyEntry,
  type ImageDim,
  type LayoutOptions,
  type LayoutPlan,
  type LayoutQuestionInput,
  type PageKind,
  type PagePlan,
  type QuestionPlacement,
  type TocEntry,
} from './layout';
export { buildOpticFormPages, type OpticFormBuildInput } from './opticForm';
export {
  buildGoldenRulesAppendixPages,
  buildPocketRulesLayout,
  extractPocketRules,
  type PocketRuleEntry,
  type PocketRuleSourceItem,
} from './pocketRules';
export {
  renderBookPdf,
  type BinaryImageEntry,
  type PdfRenderProgress,
  type RenderBookOptions,
} from './render';
export {
  createStubMeasurer,
  sanitizePdfText,
  toTrUpperPdf,
  truncateLine,
  wrapText,
  type PdfFontWeight,
  type TextMeasurer,
} from './text';
