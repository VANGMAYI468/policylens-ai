export type WorkspaceVisibility = 'public_demo' | 'private';

export interface WorkspaceSummary {
  workspace_id: string;
  name: string;
  description: string;
  visibility: WorkspaceVisibility;
  is_default: boolean;
  document_count: number;
  chunk_count: number;
  vector_count: number;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceCreateRequest {
  name: string;
  description?: string;
  visibility: WorkspaceVisibility;
}

export interface WorkspaceUpdateRequest {
  name?: string;
  description?: string;
  visibility?: WorkspaceVisibility;
}

export interface WorkspaceListResponse {
  default_workspace_id: string;
  total_workspaces: number;
  workspaces: WorkspaceSummary[];
}

export interface WorkspaceDeleteResponse {
  status: 'deleted';
  workspace_id: string;
  name: string;
  deleted_documents: number;
  deleted_vectors: number;
}

export interface HealthResponse {
  status: 'ok';
  app_name: string;
  version: string;
  stage: string;
  workspace_id?: string;
  workspace_count?: number;
  total_document_count?: number;
  total_vector_count?: number;
  document_count: number;
  chunk_count: number;
  vector_count: number;
  embedding_model: string;
  gemini_configured: boolean;
  gemini_model: string;
  default_top_k: number;
  relevance_threshold: number;
  admin_auth_configured: boolean;
}

export type AuthSource = 'env' | 'local_claim' | 'unclaimed';

export interface AuthStatusResponse {
  authenticated: boolean;
  setup_required: boolean;
  auth_source: AuthSource;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: 'bearer';
  expires_in_seconds: number;
  auth_source: 'env' | 'local_claim';
}

export interface DocumentSummary {
  doc_id: string;
  workspace_id?: string;
  document_name: string;
  page_count: number;
  chunk_count: number;
  file_size_bytes: number;
  uploaded_at: string;
  source_type: 'sample' | 'upload';
}

export interface DocumentListResponse {
  workspace_id?: string;
  documents: DocumentSummary[];
  total_documents: number;
  total_chunks: number;
}

export interface DocumentChunk {
  chunk_id: string;
  doc_id: string;
  workspace_id?: string;
  document_name: string;
  page_number: number;
  chunk_index: number;
  global_chunk_index: number;
  char_count: number;
  text: string;
}

export interface DocumentUploadResponse {
  message: string;
  document: DocumentSummary;
  sample_chunks: DocumentChunk[];
}

export interface DocumentChunksResponse {
  doc_id: string;
  workspace_id?: string;
  document_name: string;
  total_chunks: number;
  chunks: DocumentChunk[];
}

export interface DeleteDocumentResponse {
  status: 'deleted';
  doc_id: string;
  workspace_id?: string;
  document_name: string;
}

export interface ChatRequest {
  question: string;
  top_k?: number;
  doc_id?: string | null;
  workspace_id?: string | null;
}

export interface Citation {
  chunk_id: string;
  doc_id: string;
  workspace_id?: string;
  document_name: string;
  page_number: number;
  supporting_text: string;
  similarity_score: number;
}

export type RefusalReason =
  | 'below_relevance_threshold'
  | 'empty_knowledge_base'
  | 'prompt_injection_blocked'
  | 'insufficient_context'
  | 'unverified_citations'
  | 'conversational_greeting'
  | string;

export interface ChatResponse {
  question: string;
  answer: string;
  grounded: boolean;
  workspace_id?: string;
  refusal_reason: RefusalReason | null;
  clarification_needed?: boolean;
  clarifying_questions?: string[];
  model: string;
  top_similarity: number | null;
  relevance_threshold: number;
  response_time_ms: number;
  retrieved_chunks_count: number;
  citations: Citation[];
}

export interface ExpectedSourceRef {
  document_name: string;
  pages: number[];
}

export interface EvalDatasetQuestion {
  id: string;
  category: string;
  question: string;
  expect_grounded: boolean;
  expected_answer: string;
  expected_sources: ExpectedSourceRef[];
  required_fact_groups: string[][];
  forbidden_phrases: string[];
}

export interface EvalDatasetResponse {
  total_questions: number;
  answerable_count: number;
  negative_count: number;
  category_counts: Record<string, number>;
  questions: EvalDatasetQuestion[];
}

export interface TopKComparisonMetric {
  top_k: number;
  total_answerable: number;
  passed_retrieval: number;
  retrieval_hit_rate: number;
  exact_doc_page_hit_rate: number;
  multi_doc_recall_rate: number;
  cross_doc_count: number;
  cross_doc_full_hits: number;
  mrr: number;
  avg_retrieval_ms: number;
}

export interface ThresholdSweepPoint {
  threshold: number;
  true_positive_rate: number;
  false_rejection_rate: number;
  true_negative_rate: number;
  false_acceptance_rate: number;
  balanced_accuracy: number;
  f1_score: number;
  false_rejections: string[];
  false_acceptances: string[];
}

export interface BorderlineQueryCase {
  id: string;
  category: string;
  question: string;
  expect_grounded: boolean;
  top1_similarity: number;
  top1_document: string | null;
  top1_page: number | null;
}

export interface RetrievalAnalysisReport {
  run_id: string;
  created_at: string;
  dataset_size: number;
  answerable_count: number;
  negative_count: number;
  current_threshold: number;
  recommended_threshold: number;
  threshold_recommendation_reason: string;
  top_k_comparisons: TopKComparisonMetric[];
  threshold_sweep: ThresholdSweepPoint[];
  borderline_cases: BorderlineQueryCase[];
}

export interface CategoryMetricSummary {
  category: string;
  total: number;
  passed: number;
  pass_rate: number;
  retrieval_rate: number;
  citation_rate: number;
  faithfulness_rate: number;
  avg_latency_ms: number;
}

export interface EvalCaseResult {
  id: string;
  category: string;
  question: string;
  expect_grounded: boolean;
  expected_answer: string;
  expected_sources: ExpectedSourceRef[];
  generated_answer: string;
  grounded: boolean;
  refusal_reason: string | null;
  top_similarity: number | null;
  response_time_ms: number;
  retrieved_chunks_count: number;
  citations: Citation[];
  retrieval_passed: boolean;
  citation_passed: boolean;
  answer_passed: boolean;
  faithfulness_passed: boolean;
  refusal_passed: boolean;
  overall_passed: boolean;
  failure_reasons: string[];
}

export interface EvalSummaryMetrics {
  total_questions: number;
  overall_pass_rate: number;
  answer_correctness_rate: number;
  retrieval_accuracy_rate: number;
  citation_accuracy_rate: number;
  faithfulness_rate: number;
  refusal_accuracy_rate: number;
  answerable_count: number;
  negative_count: number;
  avg_response_time_ms: number;
  avg_llm_response_time_ms: number;
}

export type EvalMode = 'live_gemini' | 'mocked';
export type EvalDatasetScope = 'quick_14' | 'full_56';

export interface EvalRunReport {
  run_id: string;
  workspace_id?: string;
  created_at: string;
  mode: EvalMode;
  is_live_llm: boolean;
  dataset_scope: EvalDatasetScope;
  top_k: number;
  relevance_threshold: number;
  model: string;
  summary: EvalSummaryMetrics;
  by_category: CategoryMetricSummary[];
  results: EvalCaseResult[];
  notes: string | null;
}

export interface EvalRunRequest {
  mode: EvalMode;
  dataset_scope: EvalDatasetScope;
  top_k: number;
  confirmed: boolean;
  workspace_id?: string | null;
}

export interface EvalRunHistoryItem {
  run_id: string;
  workspace_id?: string;
  created_at: string;
  mode: EvalMode;
  is_live_llm: boolean;
  dataset_scope: EvalDatasetScope;
  top_k: number;
  total_questions: number;
  overall_pass_rate: number;
  answer_correctness_rate: number;
  citation_accuracy_rate: number;
  refusal_accuracy_rate: number;
  avg_response_time_ms: number;
}

export interface EvalOverviewResponse {
  workspace_id?: string;
  dataset_count: number;
  quick_sample_count: number;
  categories: Record<string, number>;
  gemini_configured: boolean;
  gemini_model: string;
  current_threshold: number;
  latest_live_run: EvalRunReport | null;
  latest_mocked_run: EvalRunReport | null;
  latest_retrieval_study: RetrievalAnalysisReport | null;
  run_history: EvalRunHistoryItem[];
}

export interface VariationRetrievalMetric {
  variation_type: string;
  total: number;
  retrieval_hits: number;
  retrieval_hit_rate: number;
  threshold_admitted: number;
  false_refusals: number;
  avg_top1_similarity: number;
  min_top1_similarity: number;
}

export interface ParaphraseGroupSummary {
  core_id: string;
  policy_doc: string;
  topic: string;
  variations_tested: number;
  variations_passed: number;
  grounded_count: number;
  consistency_rate: number;
  consistent_all_variations: boolean;
}

export interface RobustnessCaseResult {
  id: string;
  core_id: string;
  policy_doc: string;
  variation_type: string;
  question: string;
  expect_grounded: boolean;
  expected_answer: string;
  expected_sources: ExpectedSourceRef[];
  generated_answer: string;
  grounded: boolean;
  refusal_reason: string | null;
  top_similarity: number | null;
  response_time_ms: number;
  citations: Citation[];
  retrieval_passed: boolean;
  citation_passed: boolean;
  answer_passed: boolean;
  hallucination_free: boolean;
  false_refusal: boolean;
  overall_passed: boolean;
  failure_reasons: string[];
}

export interface RobustnessSummaryMetrics {
  retrieval_total: number;
  retrieval_accuracy_180: number;
  retrieval_false_refusals_180: number;
  live_total: number;
  answer_correctness_rate: number;
  paraphrase_consistency_rate: number;
  mean_group_agreement_rate: number;
  live_retrieval_accuracy_rate: number;
  citation_accuracy_rate: number;
  false_refusal_count: number;
  false_refusal_rate: number;
  hallucination_count: number;
  hallucination_rate: number;
  avg_response_time_ms: number;
}

export interface EdgeCaseSummary {
  total: number;
  passed: number;
  ambiguous_passed: number;
  ambiguous_total: number;
  misleading_passed: number;
  misleading_total: number;
  unrelated_passed: number;
  unrelated_total: number;
  false_refusal_count: number;
  hallucination_count: number;
  results: RobustnessCaseResult[];
}

export interface RobustnessRunReport {
  run_id: string;
  label: string;
  created_at: string;
  mode: 'live_gemini' | 'retrieval_only';
  is_live_llm: boolean;
  model: string;
  top_k: number;
  relevance_threshold: number;
  dataset_name: string;
  summary: RobustnessSummaryMetrics;
  by_variation: VariationRetrievalMetric[];
  retrieval_180_failures: RobustnessCaseResult[];
  group_consistency: ParaphraseGroupSummary[];
  live_results: RobustnessCaseResult[];
  edge_cases: EdgeCaseSummary | null;
  root_cause_notes: string[];
}

export interface RobustnessOverviewResponse {
  dataset_180_count: number;
  edge_cases_count: number;
  unseen_count: number;
  baseline_run: RobustnessRunReport | null;
  improved_run: RobustnessRunReport | null;
  unseen_run: RobustnessRunReport | null;
  latest_retrieval_sweep: RobustnessRunReport | null;
}

export interface GeneralizationSummary {
  total_questions: number;
  answerable_count: number;
  unsupported_count: number;
  overall_pass_rate: number;
  overall_passed: number;
  retrieval_accuracy_rate: number;
  citation_accuracy_rate: number;
  answer_correctness_rate: number;
  refusal_accuracy_rate: number;
  paraphrase_group_consistency_rate: number;
  paraphrase_full_groups: number;
  paraphrase_total_groups: number;
  false_refusal_count: number;
  hallucination_count: number;
  cross_company_leak_count: number;
  avg_response_time_ms: number;
  avg_llm_response_time_ms: number;
}

export interface GeneralizationCategoryMetric {
  category: string;
  total: number;
  passed: number;
  pass_rate: number;
  retrieval_rate: number;
  citation_rate: number;
  false_refusals: number;
  hallucinations: number;
  cross_company_leaks: number;
  avg_latency_ms: number;
}

export interface GeneralizationCaseCitation {
  document_name: string;
  page_number: number;
  similarity_score: number;
  chunk_id: string;
}

export interface GeneralizationCaseResult {
  id: string;
  category: string;
  group_id: string | null;
  question: string;
  expect_grounded: boolean;
  expected_answer: string;
  expected_sources: { document_name: string; pages: number[] }[];
  generated_answer: string;
  grounded: boolean;
  refusal_reason: string | null;
  clarification_needed: boolean;
  top_similarity: number | null;
  response_time_ms: number;
  citations: GeneralizationCaseCitation[];
  cross_company_citations: string[];
  retrieval_passed: boolean;
  citation_passed: boolean;
  answer_passed: boolean;
  refusal_passed: boolean;
  false_refusal: boolean;
  hallucination: boolean;
  overall_passed: boolean;
  failure_reasons: string[];
}

export interface GeneralizationBaselineRun {
  run_id: string;
  company_fixture: string;
  created_at: string;
  dataset_sha256: string;
  corpus_state: string;
  model: string;
  top_k: number;
  relevance_threshold: number;
  api_calls_used: number;
  summary: GeneralizationSummary;
  by_category: GeneralizationCategoryMetric[];
  paraphrase_groups: {
    group_id: string;
    total: number;
    passed: number;
    all_consistent: boolean;
    agreement_rate: number;
  }[];
  results: GeneralizationCaseResult[];
}

export interface GeneralizationConflictResult {
  id: string;
  kind: string;
  doc_id: string | null;
  question: string;
  grounded: boolean;
  clarification_needed: boolean;
  cited_documents: string[];
  has_technova: boolean;
  has_nexacore: boolean;
  cross_company_mixed: boolean;
  scoped_clean: boolean;
  answer: string;
  response_time_ms: number;
}

export interface GeneralizationLifecycleReport {
  checked_at?: string;
  completed_at?: string;
  after_restart_health?: { documents: number; chunks: number; vectors: number };
  all_6_nexacore_persisted?: boolean;
  post_restart_query_grounded?: boolean;
  post_restart_query_citations?: string[];
  unauth_delete_status?: number;
  deleted_target_doc?: string;
  after_single_delete_health?: { documents: number; chunks: number; vectors: number };
  deleted_doc_still_in_search?: boolean;
  post_delete_chat_grounded?: boolean;
  post_delete_chat_refusal_reason?: string | null;
  deleted_doc_appeared_in_chat?: boolean;
  restored_final_health?: { documents: number; chunks: number; vectors: number };
  technova_6_restored_cleanly?: boolean;
  remaining_documents?: string[];
  stray_uploaded_nexacore_files?: string[];
}

export interface GeneralizationAuditedCase {
  id: string;
  category: string;
  question: string;
  automated_passed: boolean;
  manual_classification: string;
  manual_note: string;
  refusal_reason: string | null;
  top_similarity: number | null;
  automated_reasons: string[];
  generated_answer: string;
  citations: GeneralizationCaseCitation[];
}

export interface GeneralizationFailureDiagnosis {
  created_at: string;
  baseline_run_id: string;
  automated_summary: { overall_passed: number; total: number; overall_pass_rate: number };
  manual_semantic_audit: {
    fully_correct_count: number;
    fully_correct_rate: number;
    partial_minor_omission_count: number;
    correct_or_partial_count: number;
    correct_or_partial_rate: number;
    false_refusal_count: number;
    cross_company_citation_leak_count: number;
    hallucination_count: number;
    scorer_false_failures: number;
    note: string;
  };
  conflict_highlights: {
    total_tests: number;
    unscoped_total: number;
    unscoped_mixed_explicit_compare: number;
    unscoped_silent_single_company: number;
    unscoped_refused: number;
    company_named_clean: number;
    company_named_total: number;
    doc_scoped_clean: number;
    doc_scoped_total: number;
  };
  post_baseline_verifier_fixes: {
    bug_id: string;
    file: string;
    description: string;
    affected_cases: string[];
  }[];
  chunk_and_arithmetic_notes: {
    type: string;
    document: string;
    observation: string;
  }[];
  audited_cases: GeneralizationAuditedCase[];
}

export interface IsolationTestCheck {
  id: string;
  category: string;
  description: string;
  expected: string;
  actual: string;
  passed: boolean;
}

export interface GeneralizationIsolationReport {
  created_at: string;
  workspace_a_id: string;
  workspace_b_id: string;
  total_checks: number;
  passed_checks: number;
  cross_workspace_leaks: number;
  all_passed: boolean;
  checks: IsolationTestCheck[];
}

export interface GeneralizationOverviewResponse {
  company_fixture: string;
  baseline_run: GeneralizationBaselineRun | null;
  after_workspace_run?: (GeneralizationBaselineRun & {
    workspace_id?: string;
    scoring_note?: string;
    rescored_baseline_summary?: GeneralizationSummary;
  }) | null;
  unseen_subset_run?: (GeneralizationBaselineRun & {
    workspace_id?: string;
    subset_label?: string;
  }) | null;
  isolation_report?: GeneralizationIsolationReport | null;
  conflict_report: {
    created_at: string;
    api_calls_used: number;
    results: GeneralizationConflictResult[];
  } | null;
  lifecycle_report: GeneralizationLifecycleReport | null;
  upload_record: {
    unauth_status?: number;
    duplicate_status?: number;
    before_health?: { documents: number; chunks: number; vectors: number };
    after_health?: { documents: number; chunks: number; vectors: number };
    documents?: { doc_id: string; document_name: string; page_count: number; chunk_count: number }[];
  } | null;
  failure_diagnosis: GeneralizationFailureDiagnosis | null;
}

