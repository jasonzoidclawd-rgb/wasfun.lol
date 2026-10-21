import type { DecisionContext, DecisionResult } from "../contracts/decision";
import {
  evaluateDecision,
  type DecisionEngineData,
} from "../decision/evaluate";
import type { DecisionModelConfig } from "../decision/model-config";

export function runLocalInference(
  context: DecisionContext,
  data: DecisionEngineData,
  modelConfig: DecisionModelConfig,
): DecisionResult {
  return evaluateDecision(context, data, modelConfig);
}
