"""Evaluation API endpoints with admin protection on run/sweep mutations."""

import json
from pathlib import Path

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse, Response

from app.config import get_settings
from app.schemas import (
    EvalDatasetResponse,
    EvalOverviewResponse,
    EvalRunReport,
    EvalRunRequest,
    RetrievalAnalysisReport,
    RobustnessOverviewResponse,
    RobustnessRunReport,
)
from app.services.auth_service import require_admin, resolve_authorized_workspace
from app.services.evaluation_service import EvaluationService, InvalidRunIdError
from app.services.robustness_service import RobustnessService
from app.services.workspace_store import DEFAULT_WORKSPACE_ID
from app.services.rag_service import (
    LLMAuthenticationError,
    LLMRateLimitError,
    LLMTimeoutError,
    LLMUpstreamError,
    MissingAPIKeyError,
)
from app.services.rate_limiter import enforce_rate_limit


router = APIRouter(prefix="/api/evaluation", tags=["Evaluation"])


def _get_eval_service(request: Request) -> EvaluationService:
    return request.app.state.evaluation_service


@router.get(
    "/overview",
    response_model=EvalOverviewResponse,
    summary="Get dataset summary and saved live, mocked, and Top-K retrieval evaluation artifacts scoped by workspace",
)
def get_evaluation_overview(
    request: Request,
    workspace_id: str | None = Query(default=None),
    authorization: str | None = Header(default=None),
) -> EvalOverviewResponse:
    ws = resolve_authorized_workspace(request, workspace_id, authorization)
    return _get_eval_service(request).get_overview(workspace_id=ws["workspace_id"])


@router.get(
    "/dataset",
    response_model=EvalDatasetResponse,
    summary="Return the independent 56-question evaluation benchmark dataset",
)
def get_evaluation_dataset(
    request: Request,
    workspace_id: str | None = Query(default=None),
    authorization: str | None = Header(default=None),
) -> EvalDatasetResponse:
    resolve_authorized_workspace(request, workspace_id, authorization)
    return _get_eval_service(request).load_dataset()


@router.post(
    "/retrieval-analysis",
    response_model=RetrievalAnalysisReport,
    dependencies=[Depends(require_admin)],
    summary="Run deterministic Top-K (3, 5, 8, 10) & 0.42 threshold sweep across all 56 questions (admin auth required)",
)
def run_retrieval_analysis(
    request: Request,
    workspace_id: str | None = Query(default=None),
    authorization: str | None = Header(default=None),
) -> RetrievalAnalysisReport:
    settings = getattr(request.app.state, "settings", None) or get_settings()
    enforce_rate_limit(
        request,
        bucket="evaluation sweep",
        limit=settings.RATE_LIMIT_ADMIN_PER_MIN,
        window_seconds=60,
    )
    ws = resolve_authorized_workspace(request, workspace_id, authorization, require_write=True)
    if ws["workspace_id"] != DEFAULT_WORKSPACE_ID:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The shared 56-question retrieval benchmark targets the default TechNova Solutions demo workspace only.",
        )
    return _get_eval_service(request).run_retrieval_and_threshold_analysis(
        workspace_id=ws["workspace_id"]
    )


@router.post(
    "/run",
    response_model=EvalRunReport,
    dependencies=[Depends(require_admin)],
    summary="Run mocked or confirmed live Gemini RAG benchmark evaluation (admin auth required)",
)
def run_evaluation_benchmark(
    payload: EvalRunRequest,
    request: Request,
    authorization: str | None = Header(default=None),
) -> EvalRunReport:
    settings = getattr(request.app.state, "settings", None) or get_settings()
    enforce_rate_limit(
        request,
        bucket="evaluation benchmark",
        limit=settings.RATE_LIMIT_ADMIN_PER_MIN,
        window_seconds=60,
    )
    ws = resolve_authorized_workspace(
        request, payload.workspace_id, authorization, require_write=True
    )
    if ws["workspace_id"] != DEFAULT_WORKSPACE_ID:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The shared 56-question evaluation benchmark targets the default TechNova Solutions demo workspace only.",
        )
    service = _get_eval_service(request)
    try:
        return service.run_evaluation(
            mode=payload.mode,
            dataset_scope=payload.dataset_scope,
            top_k=payload.top_k,
            confirmed=payload.confirmed,
            workspace_id=ws["workspace_id"],
            company_name=ws.get("name", "the company"),
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except MissingAPIKeyError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except LLMAuthenticationError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    except LLMRateLimitError as exc:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc)) from exc
    except LLMTimeoutError as exc:
        raise HTTPException(status_code=status.HTTP_504_GATEWAY_TIMEOUT, detail=str(exc)) from exc
    except LLMUpstreamError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc


@router.get(
    "/runs/{run_id}",
    response_model=EvalRunReport,
    summary="Fetch a saved evaluation run report by ID (workspace-isolated)",
)
def get_evaluation_run(
    run_id: str,
    request: Request,
    workspace_id: str | None = Query(default=None),
    authorization: str | None = Header(default=None),
) -> EvalRunReport:
    ws = resolve_authorized_workspace(request, workspace_id, authorization)
    try:
        report = _get_eval_service(request).get_run_by_id(run_id, workspace_id=ws["workspace_id"])
    except InvalidRunIdError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    if report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Evaluation run '{run_id}' not found.",
        )
    return report


@router.get(
    "/runs/{run_id}/export",
    summary="Export an evaluation run report as CSV or JSON (workspace-isolated)",
)
def export_evaluation_run(
    run_id: str,
    request: Request,
    export_format: str = Query(default="csv", alias="format", pattern="^(csv|json)$"),
    workspace_id: str | None = Query(default=None),
    authorization: str | None = Header(default=None),
):
    ws = resolve_authorized_workspace(request, workspace_id, authorization)
    service = _get_eval_service(request)
    try:
        report = service.get_run_by_id(run_id, workspace_id=ws["workspace_id"])
    except InvalidRunIdError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    if report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Evaluation run '{run_id}' not found.",
        )

    if export_format == "json":
        return JSONResponse(
            content=report.model_dump(mode="json"),
            headers={
                "Content-Disposition": f'attachment; filename="policylens_eval_{run_id}.json"'
            },
        )

    csv_body = service.export_run_csv(report)
    return Response(
        content=csv_body,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="policylens_eval_{run_id}.csv"'
        },
    )


@router.get(
    "/robustness",
    response_model=RobustnessOverviewResponse,
    summary="Get Stage 6A.1 question robustness, 180q retrieval, 60q live consistency, and edge-case reports",
)
def get_robustness_overview(
    request: Request,
    workspace_id: str | None = Query(default=None),
    authorization: str | None = Header(default=None),
) -> RobustnessOverviewResponse:
    resolve_authorized_workspace(request, workspace_id, authorization)
    svc: RobustnessService = request.app.state.robustness_service
    return svc.get_overview()


@router.post(
    "/robustness/retrieval-sweep",
    response_model=RobustnessRunReport,
    dependencies=[Depends(require_admin)],
    summary="Run zero-cost 180-question retrieval robustness sweep across all paraphrase types (admin auth required)",
)
def run_robustness_retrieval_sweep(
    request: Request,
    workspace_id: str | None = Query(default=None),
    authorization: str | None = Header(default=None),
) -> RobustnessRunReport:
    settings = getattr(request.app.state, "settings", None) or get_settings()
    enforce_rate_limit(
        request,
        bucket="robustness retrieval sweep",
        limit=settings.RATE_LIMIT_ADMIN_PER_MIN,
        window_seconds=60,
    )
    ws = resolve_authorized_workspace(request, workspace_id, authorization, require_write=True)
    if ws["workspace_id"] != DEFAULT_WORKSPACE_ID:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The shared 180-question robustness sweep targets the default TechNova Solutions demo workspace only.",
        )
    svc: RobustnessService = request.app.state.robustness_service
    return svc.run_retrieval_180_sweep(top_k=settings.DEFAULT_TOP_K, save_as_latest=True)


@router.get(
    "/generalization",
    summary="Get Stage 6A.3/6A.4 unseen-document generalization benchmark (NexaCore Technologies), before/after retests, isolation tests, lifecycle verification, and manual audit",
)
def get_generalization_overview(
    request: Request,
    workspace_id: str | None = Query(default=None),
    authorization: str | None = Header(default=None),
) -> JSONResponse:
    resolve_authorized_workspace(request, workspace_id, authorization)
    settings = getattr(request.app.state, "settings", None) or get_settings()
    gen_dir = Path(settings.DATA_DIR) / "evaluation" / "generalization"

    def _read_json(filename: str):
        path = gen_dir / filename
        if not path.is_file():
            return None
        return json.loads(path.read_text(encoding="utf-8"))

    return JSONResponse(
        content={
            "report_scope": "shared_fictional_benchmark",
            "benchmark_company": "NexaCore Technologies",
            "company_fixture": "NexaCore Technologies",
            "baseline_run": _read_json("baseline_60q.json"),
            "after_workspace_run": _read_json("after_workspace_60q.json"),
            "unseen_subset_run": _read_json("unseen_subset.json"),
            "isolation_report": _read_json("isolation_verification.json"),
            "conflict_report": _read_json("conflict_and_scoping.json"),
            "lifecycle_report": _read_json("lifecycle_verification.json"),
            "upload_record": _read_json("uploaded_doc_ids.json"),
            "failure_diagnosis": _read_json("failure_diagnosis.json"),
        }
    )
