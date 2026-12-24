"""Pydantic schemas for PolicyLens AI API requests and responses."""

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    """Response model for backend health check."""

    status: Literal["ok"] = "ok"
    app_name: str
    version: str
    stage: str
    document_count: int
    chunk_count: int
    vector_count: int = 0
    embedding_model: str = ""
    gemini_configured: bool = False
    gemini_model: str = ""
    default_top_k: int = 8
    relevance_threshold: float = 0.42
    admin_auth_configured: bool = False
    active_workspace_id: str = "ws-technova-default"
    workspace_count: int = 1
    total_document_count: int = 0
    total_vector_count: int = 0


class WorkspaceSummary(BaseModel):
    """Persistent company workspace metadata with live document/chunk/vector counts."""

    workspace_id: str
    name: str
    description: str = ""
    visibility: Literal["public_demo", "private"] = "private"
    is_default: bool = False
    document_count: int = 0
    chunk_count: int = 0
    vector_count: int = 0
    created_at: datetime
    updated_at: datetime


class WorkspaceCreateRequest(BaseModel):
    """Request body for creating a new company workspace (admin auth required)."""

    name: str = Field(..., min_length=2, max_length=80)
    description: str = Field(default="", max_length=300)
    visibility: Literal["public_demo", "private"] = "private"


class WorkspaceUpdateRequest(BaseModel):
    """Request body for updating an existing workspace (admin auth required)."""

    name: str | None = Field(default=None, min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=300)
    visibility: Literal["public_demo", "private"] | None = None


class WorkspaceListResponse(BaseModel):
    """List of workspaces authorized for the current caller."""

    default_workspace_id: str = "ws-technova-default"
    total_workspaces: int
    workspaces: list[WorkspaceSummary]


class WorkspaceDeleteResponse(BaseModel):
    """Response returned after deleting a workspace and all of its documents/vectors."""

    status: Literal["deleted"] = "deleted"
    workspace_id: str
    name: str
    deleted_documents: int = 0
    deleted_vectors: int = 0


class AuthStatusResponse(BaseModel):
    """Public authentication status without exposing hashes or secrets."""

    authenticated: bool
    setup_required: bool
    auth_source: Literal["env", "local_claim", "unclaimed"]


class AuthPasscodeRequest(BaseModel):
    """Request body for first-run admin setup or login."""

    passcode: str = Field(..., min_length=6, max_length=128)


class AuthTokenResponse(BaseModel):
    """Response containing a signed short-lived Bearer session token."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in_seconds: int
    auth_source: Literal["env", "local_claim"]


class ChunkMetadata(BaseModel):
    """Citation metadata preserved for every document chunk."""

    chunk_id: str = Field(..., description="Unique identifier for this chunk")
    doc_id: str = Field(..., description="Parent document UUID")
    workspace_id: str = Field(default="ws-technova-default", description="Owning workspace ID")
    document_name: str = Field(..., description="Original PDF filename")
    page_number: int = Field(..., ge=1, description="1-indexed PDF page number")
    chunk_index: int = Field(..., ge=0, description="0-indexed chunk position on the page")
    global_chunk_index: int = Field(..., ge=0, description="0-indexed chunk position in the document")
    char_count: int = Field(..., ge=1, description="Character length of the chunk")


class DocumentChunk(ChunkMetadata):
    """A processed text chunk along with its citation metadata."""

    text: str = Field(..., description="Extracted and split policy text")


class DocumentSummary(BaseModel):
    """Summary metadata for an ingested policy document."""

    doc_id: str
    workspace_id: str = "ws-technova-default"
    document_name: str
    page_count: int
    chunk_count: int
    file_size_bytes: int
    uploaded_at: datetime
    source_type: Literal["sample", "upload"] = "upload"


class DocumentListResponse(BaseModel):
    """List of all ingested documents and aggregate counts."""

    workspace_id: str = "ws-technova-default"
    documents: list[DocumentSummary]
    total_documents: int
    total_chunks: int


class DocumentUploadResponse(BaseModel):
    """Response returned after successfully uploading and chunking a PDF."""

    message: str
    workspace_id: str = "ws-technova-default"
    document: DocumentSummary
    sample_chunks: list[DocumentChunk]


class DocumentChunksResponse(BaseModel):
    """Response containing all chunks and citation metadata for a document."""

    workspace_id: str = "ws-technova-default"
    doc_id: str
    document_name: str
    total_chunks: int
    chunks: list[DocumentChunk]


class DeleteDocumentResponse(BaseModel):
    """Response returned after deleting a document from the store and vector DB."""

    status: Literal["deleted"] = "deleted"
    workspace_id: str = "ws-technova-default"
    doc_id: str
    document_name: str


class SearchRequest(BaseModel):
    """Request body for semantic policy search."""

    query: str = Field(..., min_length=2, max_length=1000, description="Natural-language policy question")
    top_k: int = Field(default=8, ge=1, le=20, description="Number of matching chunks to retrieve")
    doc_id: str | None = Field(default=None, description="Optional document UUID filter")
    workspace_id: str | None = Field(default=None, description="Target workspace ID (defaults to default TechNova workspace)")


class SearchResultItem(BaseModel):
    """A retrieved policy chunk ranked by cosine similarity."""

    chunk_id: str
    doc_id: str
    workspace_id: str = "ws-technova-default"
    document_name: str
    page_number: int
    chunk_index: int
    global_chunk_index: int
    similarity_score: float = Field(..., description="Cosine similarity score (higher is more relevant)")
    distance: float = Field(..., description="Cosine distance returned by ChromaDB (lower is closer)")
    text: str


class SearchResponse(BaseModel):
    """Response returned by the semantic search endpoint."""

    workspace_id: str = "ws-technova-default"
    query: str
    total_results: int
    embedding_model: str
    results: list[SearchResultItem]


class ChatRequest(BaseModel):
    """Request body for guarded RAG policy Q&A."""

    question: str = Field(..., min_length=2, max_length=1000, description="Employee policy question")
    top_k: int = Field(default=8, ge=1, le=10, description="Number of context chunks to retrieve")
    doc_id: str | None = Field(default=None, description="Optional document UUID filter")
    workspace_id: str | None = Field(default=None, description="Target workspace ID (defaults to default TechNova workspace)")


class Citation(BaseModel):
    """Verified source citation backed directly by a retrieved ChromaDB chunk."""

    chunk_id: str
    doc_id: str
    workspace_id: str = "ws-technova-default"
    document_name: str
    page_number: int
    supporting_text: str
    similarity_score: float


class ChatResponse(BaseModel):
    """Response returned by POST /api/chat."""

    workspace_id: str = "ws-technova-default"
    question: str
    answer: str
    grounded: bool
    refusal_reason: str | None = None
    clarification_needed: bool = False
    clarifying_questions: list[str] = Field(default_factory=list)
    model: str
    top_similarity: float | None = None
    relevance_threshold: float
    response_time_ms: int
    retrieved_chunks_count: int
    citations: list[Citation]


# ---------------------------------------------------------------------------
# Stage 4: Evaluation Dataset, Top-K Study, Threshold Calibration & Benchmarks
# ---------------------------------------------------------------------------


class ExpectedSourceRef(BaseModel):
    """Authoritative source reference expected for a grounded evaluation question."""

    document_name: str
    pages: list[int]


class EvalDatasetQuestion(BaseModel):
    """Single ground-truth evaluation test case."""

    id: str
    category: str
    question: str
    expect_grounded: bool
    expected_answer: str
    expected_sources: list[ExpectedSourceRef] = Field(default_factory=list)
    required_fact_groups: list[list[str]] = Field(default_factory=list)
    forbidden_phrases: list[str] = Field(default_factory=list)


class EvalDatasetResponse(BaseModel):
    """Response returning the independent benchmark dataset."""

    report_scope: Literal["shared_fictional_benchmark"] = "shared_fictional_benchmark"
    benchmark_workspace_id: str = "ws-technova-default"
    benchmark_company: str = "TechNova Solutions"
    total_questions: int
    answerable_count: int
    negative_count: int
    category_counts: dict[str, int]
    questions: list[EvalDatasetQuestion]


class TopKComparisonMetric(BaseModel):
    """Retrieval comparison metrics for a specific Top-K setting (3, 5, 8, 10)."""

    top_k: int
    total_answerable: int
    passed_retrieval: int
    retrieval_hit_rate: float
    exact_doc_page_hit_rate: float
    multi_doc_recall_rate: float
    cross_doc_count: int
    cross_doc_full_hits: int
    mrr: float
    avg_retrieval_ms: float


class ThresholdSweepPoint(BaseModel):
    """Gate classification performance at a candidate cosine relevance threshold."""

    threshold: float
    true_positive_rate: float
    false_rejection_rate: float
    true_negative_rate: float
    false_acceptance_rate: float
    balanced_accuracy: float
    f1_score: float
    false_rejections: list[str] = Field(default_factory=list)
    false_acceptances: list[str] = Field(default_factory=list)


class BorderlineQueryCase(BaseModel):
    """Lowest relevant or highest out-of-scope query near the 0.42 threshold."""

    id: str
    category: str
    question: str
    expect_grounded: bool
    top1_similarity: float
    top1_document: str | None = None
    top1_page: int | None = None


class RetrievalAnalysisReport(BaseModel):
    """Deterministic retrieval Top-K (3,5,8,10) & threshold calibration report (zero LLM cost)."""

    run_id: str
    created_at: datetime
    dataset_size: int
    answerable_count: int
    negative_count: int
    current_threshold: float
    recommended_threshold: float
    threshold_recommendation_reason: str
    top_k_comparisons: list[TopKComparisonMetric]
    threshold_sweep: list[ThresholdSweepPoint]
    borderline_cases: list[BorderlineQueryCase]


class CategoryMetricSummary(BaseModel):
    """Per-category performance breakdown for an evaluation run."""

    category: str
    total: int
    passed: int
    pass_rate: float
    retrieval_rate: float
    citation_rate: float
    faithfulness_rate: float
    avg_latency_ms: float


class EvalCaseResult(BaseModel):
    """Detailed per-question evaluation result for audit & failure inspection."""

    id: str
    category: str
    question: str
    expect_grounded: bool
    expected_answer: str
    expected_sources: list[ExpectedSourceRef]
    generated_answer: str
    grounded: bool
    refusal_reason: str | None = None
    top_similarity: float | None = None
    response_time_ms: int
    retrieved_chunks_count: int
    citations: list[Citation]
    retrieval_passed: bool
    citation_passed: bool
    answer_passed: bool
    faithfulness_passed: bool
    refusal_passed: bool
    overall_passed: bool
    failure_reasons: list[str] = Field(default_factory=list)


class EvalSummaryMetrics(BaseModel):
    """Aggregate benchmark metrics across an evaluation run."""

    total_questions: int
    overall_pass_rate: float
    answer_correctness_rate: float
    retrieval_accuracy_rate: float
    citation_accuracy_rate: float
    faithfulness_rate: float
    refusal_accuracy_rate: float
    answerable_count: int
    negative_count: int
    avg_response_time_ms: float
    avg_llm_response_time_ms: float


class EvalRunReport(BaseModel):
    """Full evaluation run report (live Gemini or mocked baseline)."""

    run_id: str
    workspace_id: str = "ws-technova-default"
    created_at: datetime
    mode: Literal["live_gemini", "mocked"]
    is_live_llm: bool
    dataset_scope: Literal["quick_14", "full_56"]
    top_k: int
    relevance_threshold: float
    model: str
    summary: EvalSummaryMetrics
    by_category: list[CategoryMetricSummary]
    results: list[EvalCaseResult]
    notes: str | None = None


class EvalRunRequest(BaseModel):
    """Request payload to trigger a mocked or confirmed live Gemini evaluation run."""

    workspace_id: str | None = None
    mode: Literal["mocked", "live_gemini"] = "mocked"
    dataset_scope: Literal["quick_14", "full_56"] = "quick_14"
    top_k: int = Field(default=8, ge=1, le=10)
    confirmed: bool = Field(
        default=False,
        description="Must be true when mode='live_gemini' to confirm external API usage.",
    )


class EvalRunHistoryItem(BaseModel):
    """Compact summary entry for previously executed evaluation runs."""

    run_id: str
    workspace_id: str = "ws-technova-default"
    created_at: datetime
    mode: Literal["live_gemini", "mocked"]
    is_live_llm: bool
    dataset_scope: Literal["quick_14", "full_56"]
    top_k: int
    total_questions: int
    overall_pass_rate: float
    answer_correctness_rate: float
    citation_accuracy_rate: float
    refusal_accuracy_rate: float
    avg_response_time_ms: float


class EvalOverviewResponse(BaseModel):
    """Consolidated dashboard payload loading dataset metadata and saved run artifacts."""

    workspace_id: str = "ws-technova-default"
    dataset_count: int
    quick_sample_count: int
    categories: dict[str, int]
    gemini_configured: bool
    gemini_model: str
    current_threshold: float
    latest_live_run: EvalRunReport | None = None
    latest_mocked_run: EvalRunReport | None = None
    latest_retrieval_study: RetrievalAnalysisReport | None = None
    run_history: list[EvalRunHistoryItem] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Stage 6A.1: Real-World Question Robustness & Semantic Consistency Testing
# ---------------------------------------------------------------------------


class VariationRetrievalMetric(BaseModel):
    """Per-variation-type retrieval & threshold breakdown across the 180q sweep."""

    variation_type: str
    total: int
    retrieval_hits: int
    retrieval_hit_rate: float
    threshold_admitted: int
    false_refusals: int
    avg_top1_similarity: float
    min_top1_similarity: float


class ParaphraseGroupSummary(BaseModel):
    """Semantic consistency summary across all variations of one core policy question."""

    core_id: str
    policy_doc: str
    topic: str
    variations_tested: int
    variations_passed: int
    grounded_count: int
    consistency_rate: float
    consistent_all_variations: bool


class RobustnessCaseResult(BaseModel):
    """Detailed per-variation evaluation result for robustness & failure inspection."""

    id: str
    core_id: str
    policy_doc: str
    variation_type: str
    question: str
    expect_grounded: bool
    expected_answer: str
    expected_sources: list[ExpectedSourceRef] = Field(default_factory=list)
    generated_answer: str
    grounded: bool
    refusal_reason: str | None = None
    top_similarity: float | None = None
    response_time_ms: int
    citations: list[Citation] = Field(default_factory=list)
    retrieval_passed: bool
    citation_passed: bool
    answer_passed: bool
    hallucination_free: bool
    false_refusal: bool
    overall_passed: bool
    failure_reasons: list[str] = Field(default_factory=list)


class RobustnessSummaryMetrics(BaseModel):
    """Aggregate robustness metrics across 180q retrieval and 60q live evaluation."""

    retrieval_total: int
    retrieval_accuracy_180: float
    retrieval_false_refusals_180: int
    live_total: int
    answer_correctness_rate: float
    paraphrase_consistency_rate: float
    mean_group_agreement_rate: float
    live_retrieval_accuracy_rate: float
    citation_accuracy_rate: float
    false_refusal_count: int
    false_refusal_rate: float
    hallucination_count: int
    hallucination_rate: float
    avg_response_time_ms: float


class EdgeCaseSummary(BaseModel):
    """Separate evaluation breakdown for Ambiguous, Misleading, and Unrelated queries."""

    total: int
    passed: int
    ambiguous_passed: int
    ambiguous_total: int
    misleading_passed: int
    misleading_total: int
    unrelated_passed: int
    unrelated_total: int
    false_refusal_count: int
    hallucination_count: int
    results: list[RobustnessCaseResult] = Field(default_factory=list)


class RobustnessRunReport(BaseModel):
    """Persisted Stage 6A.1 robustness run report (retrieval + optional live 60q + edge cases)."""

    run_id: str
    label: str
    created_at: datetime
    mode: Literal["live_gemini", "retrieval_only"]
    is_live_llm: bool
    model: str
    top_k: int
    relevance_threshold: float
    dataset_name: str
    summary: RobustnessSummaryMetrics
    by_variation: list[VariationRetrievalMetric] = Field(default_factory=list)
    retrieval_180_failures: list[RobustnessCaseResult] = Field(default_factory=list)
    group_consistency: list[ParaphraseGroupSummary] = Field(default_factory=list)
    live_results: list[RobustnessCaseResult] = Field(default_factory=list)
    edge_cases: EdgeCaseSummary | None = None
    root_cause_notes: list[str] = Field(default_factory=list)


class RobustnessOverviewResponse(BaseModel):
    """Consolidated Stage 6A.1 payload for the Evaluation Dashboard."""

    report_scope: Literal["shared_fictional_benchmark"] = "shared_fictional_benchmark"
    benchmark_workspace_id: str = "ws-technova-default"
    benchmark_company: str = "TechNova Solutions"
    dataset_180_count: int
    edge_cases_count: int
    unseen_count: int
    baseline_run: RobustnessRunReport | None = None
    improved_run: RobustnessRunReport | None = None
    unseen_run: RobustnessRunReport | None = None
    latest_retrieval_sweep: RobustnessRunReport | None = None

