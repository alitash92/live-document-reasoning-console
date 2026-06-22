import type { ExtractedField, FieldCandidate, SourceBbox } from '../types.js';

export interface LLMUsage {
  model: string;
  tokensIn: number;
  tokensOut: number;
}

export interface ClassifyResult extends LLMUsage {
  docType: string;
  confidence: number;
  alternates: { docType: string; confidence: number }[];
}

export interface ExtractResult extends LLMUsage {
  fields: ExtractedField[];
}

export interface JudgeResult extends LLMUsage {
  /** Pre-repair document confidence the Judge scored. */
  overall: number;
  /** Field names the Judge flagged for targeted Repair, with its reason. */
  flagged: { field: string; reason: string; confidence: number }[];
}

export interface RepairFix {
  field: string;
  value: string;
  /** Confidence after re-prompting the field against its source image crop. */
  confidence: number;
  note: string;
}

export interface RepairResult extends LLMUsage {
  fixes: RepairFix[];
}

/**
 * LLMClient — the seam between pipeline phases and any model provider.
 *
 * MockLLMClient (DEFAULT) replays committed fixture responses so every run is
 * deterministic and key-free. AnthropicClient is the import-guarded real
 * implementation (set ANTHROPIC_API_KEY + MOCK_MODE=false).
 */
export interface LLMClient {
  classify(mergedFields: FieldCandidate[]): Promise<ClassifyResult>;
  extract(mergedFields: FieldCandidate[], disagreements: string[]): Promise<ExtractResult>;
  judge(fields: ExtractedField[]): Promise<JudgeResult>;
  /** One targeted re-prompt per flagged field, each with its source crop. */
  repair(flagged: { field: string; bbox: SourceBbox }[]): Promise<RepairResult>;
}
