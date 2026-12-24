"""Build persistent ChromaDB index for the 6 TechNova PDFs and print retrieval verification results."""

from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings
from app.services.document_store import DocumentStore
from app.services.workspace_store import DEFAULT_WORKSPACE_ID, WorkspaceStore


QUESTIONS = [
    ("How many days of earned annual leave do employees get per year?", "TechNova_Leave_Policy.pdf", 1),
    ("How many weeks of paid parental leave does TechNova provide to primary caregivers?", "TechNova_Leave_Policy.pdf", 2),
    ("When do I need a doctor's medical certificate for sick leave?", "TechNova_Leave_Policy.pdf", 2),
    ("What happens if a company holiday falls on a Saturday or Sunday?", "TechNova_Holiday_Policy.pdf", 1),
    ("How many floating holidays do full-time employees receive each year?", "TechNova_Holiday_Policy.pdf", 2),
    ("Which days of the week are mandatory in-office anchor days under the hybrid 3-2 schedule?", "TechNova_Work_From_Home_Policy.pdf", 1),
    ("How much is the monthly internet reimbursement and home office ergonomics stipend?", "TechNova_Work_From_Home_Policy.pdf", 2),
    ("How many days do new hires have to complete mandatory compliance training?", "TechNova_Onboarding_Policy.pdf", 2),
    ("How quickly must I report a lost or stolen company laptop or YubiKey?", "TechNova_IT_Equipment_Policy.pdf", 2),
    ("What is the morning grace period for late arrivals and what happens after 3 late arrivals?", "TechNova_Attendance_Policy.pdf", 1),
    ("What is the overtime pay rate for non-exempt hourly employees?", "TechNova_Attendance_Policy.pdf", 2),
    ("How must remote employees return their laptop and equipment upon resignation?", "TechNova_IT_Equipment_Policy.pdf", 2),
]


def main() -> None:
    settings = get_settings()
    ws_store = WorkspaceStore(settings)
    store = DocumentStore(settings)
    store.bootstrap_sample_policies(workspace_store=ws_store)

    print("Demo Workspace Index Summary:")
    for ws in ws_store.list_workspaces(include_private=True):
        dc, cc = store.get_total_counts(workspace_id=ws["workspace_id"])
        vc = store.get_vector_count(workspace_id=ws["workspace_id"])
        print(f"  - {ws['name']} ({ws['workspace_id']}): {dc} docs | {cc} chunks | {vc} vectors")

    total_docs, total_chunks = store.get_total_counts()
    total_vectors = store.get_vector_count()
    print(f"Total Indexed Documents: {total_docs} | Chunks: {total_chunks} | ChromaDB Vectors: {total_vectors}")
    print("-" * 90)

    top1_hits = 0
    top3_hits = 0
    for idx, (question, expected_doc, expected_page) in enumerate(QUESTIONS, start=1):
        results = store.vector_store.search(query=question, top_k=3)
        match_rank = next(
            (
                rank
                for rank, item in enumerate(results, start=1)
                if item.document_name == expected_doc and item.page_number == expected_page
            ),
            None,
        )
        if match_rank == 1:
            top1_hits += 1
        if match_rank is not None:
            top3_hits += 1

        matched_item = results[match_rank - 1] if match_rank else results[0]
        print(
            f"Q{idx:02d} [Top-{match_rank or 'MISS'}] {question}\n"
            f"     Match: {matched_item.document_name} (Page {matched_item.page_number}, "
            f"Cosine Sim: {matched_item.similarity_score:.4f}) | "
            f"Top-1 was: {results[0].document_name} p.{results[0].page_number} ({results[0].similarity_score:.4f})"
        )

    print("-" * 90)
    print(
        f"Verification Summary: {top1_hits}/{len(QUESTIONS)} Top-1 hits | "
        f"{top3_hits}/{len(QUESTIONS)} Top-3 hits."
    )


if __name__ == "__main__":
    main()
