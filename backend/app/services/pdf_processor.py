"""PDF text extraction (PyPDF) and semantic chunking (LangChain)."""

from dataclasses import dataclass
from pathlib import Path
import re
from langchain_text_splitters import RecursiveCharacterTextSplitter
from pypdf import PdfReader

from app.schemas import DocumentChunk


class PDFValidationError(ValueError):
    """Raised when an uploaded file fails PDF validation."""


class PDFExtractionError(ValueError):
    """Raised when no readable text can be extracted from a PDF."""


_DISALLOWED_PDF_ACTIONS_RE = re.compile(
    rb"/(JavaScript|JS|Launch|SubmitForm|ImportData|GoToE)\b"
)


@dataclass(frozen=True)
class ExtractedPage:
    """Represents text extracted from a single PDF page."""

    page_number: int
    text: str


@dataclass(frozen=True)
class ProcessedPDFResult:
    """Output of extracting and chunking a PDF document."""

    page_count: int
    chunks: list[DocumentChunk]


def sanitize_pdf_filename(filename: str) -> str:
    """Strip directory components and ensure a safe .pdf filename."""
    clean_name = Path(filename.replace("\\", "/")).name.strip()
    if not clean_name:
        raise PDFValidationError("Filename cannot be empty.")
    if not clean_name.lower().endswith(".pdf"):
        raise PDFValidationError("Only .pdf files are supported.")
    safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", clean_name).lstrip(".")
    if not safe_name or not safe_name.lower().endswith(".pdf"):
        raise PDFValidationError("Filename must contain valid characters and end with .pdf.")
    return safe_name[:120]


def validate_pdf_bytes(content: bytes, max_size_bytes: int) -> None:
    """Verify non-empty PDF payload, size limit, %PDF- header, EOF marker, and block active scripts."""
    if not content:
        raise PDFValidationError("Uploaded PDF file is empty.")
    if len(content) > max_size_bytes:
        max_mb = max(1, max_size_bytes // (1024 * 1024))
        raise PDFValidationError(f"PDF exceeds maximum allowed size of {max_mb} MB.")
    if b"%PDF-" not in content[:1024]:
        raise PDFValidationError("File content is not a valid PDF document.")
    if b"%%EOF" not in content[-4096:]:
        raise PDFValidationError("PDF file appears incomplete or missing an %%EOF trailer.")
    active_match = _DISALLOWED_PDF_ACTIONS_RE.search(content)
    if active_match:
        token = active_match.group(1).decode("ascii", errors="ignore")
        raise PDFValidationError(
            f"PDF contains unsupported active scripting or launch actions (/{token}) and was rejected for safety."
        )


def _normalize_page_text(raw_text: str) -> str:
    """Clean extracted PDF text while preserving paragraph structure."""
    text = raw_text.replace("\r\n", "\n").replace("\r", "\n")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.split("\n")]
    cleaned = "\n".join(lines)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def extract_pages_from_pdf(
    pdf_path: Path,
    max_pages: int = 150,
) -> tuple[int, list[ExtractedPage]]:
    """
    Extract text page-by-page using PyPDF, rejecting encrypted or oversized PDFs.

    Returns:
        A tuple of (total_page_count, list_of_non_empty_extracted_pages).
    """
    try:
        reader = PdfReader(str(pdf_path))
    except Exception as exc:
        raise PDFExtractionError(f"Unable to read PDF file: {exc}") from exc

    if getattr(reader, "is_encrypted", False):
        raise PDFExtractionError(
            "Encrypted or password-protected PDFs are not supported. Remove protection and re-upload."
        )

    total_pages = len(reader.pages)
    if total_pages == 0:
        raise PDFExtractionError("PDF contains zero pages.")
    if total_pages > max_pages:
        raise PDFExtractionError(
            f"PDF has {total_pages} pages, exceeding the maximum allowed limit of {max_pages} pages."
        )

    extracted_pages: list[ExtractedPage] = []
    for idx, page in enumerate(reader.pages, start=1):
        raw_text = page.extract_text() or ""
        cleaned_text = _normalize_page_text(raw_text)
        if cleaned_text:
            extracted_pages.append(ExtractedPage(page_number=idx, text=cleaned_text))

    if not extracted_pages:
        raise PDFExtractionError(
            "No selectable text was found in this PDF. Scanned image-only PDFs are not supported."
        )

    return total_pages, extracted_pages


def chunk_extracted_pages(
    pages: list[ExtractedPage],
    doc_id: str,
    document_name: str,
    chunk_size: int = 900,
    chunk_overlap: int = 150,
) -> list[DocumentChunk]:
    """
    Split extracted PDF pages into overlapping chunks using LangChain,
    preserving document name, page number, and unique chunk IDs for citations.
    """
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        length_function=len,
        separators=["\n\n", "\n", ". ", " ", ""],
    )

    chunks: list[DocumentChunk] = []
    global_idx = 0

    for page in pages:
        lc_docs = splitter.create_documents(
            texts=[page.text],
            metadatas=[
                {
                    "doc_id": doc_id,
                    "document_name": document_name,
                    "page_number": page.page_number,
                }
            ],
        )

        for page_chunk_idx, lc_doc in enumerate(lc_docs):
            chunk_text = lc_doc.page_content.strip()
            if not chunk_text:
                continue

            chunk_id = f"{doc_id}_p{page.page_number}_c{page_chunk_idx}"
            chunks.append(
                DocumentChunk(
                    chunk_id=chunk_id,
                    doc_id=doc_id,
                    document_name=document_name,
                    page_number=page.page_number,
                    chunk_index=page_chunk_idx,
                    global_chunk_index=global_idx,
                    char_count=len(chunk_text),
                    text=chunk_text,
                )
            )
            global_idx += 1

    return chunks


def process_pdf(
    pdf_path: Path,
    doc_id: str,
    document_name: str,
    chunk_size: int = 900,
    chunk_overlap: int = 150,
    max_pages: int = 150,
) -> ProcessedPDFResult:
    """Run full ingestion: PyPDF extraction followed by LangChain chunking."""
    total_pages, extracted_pages = extract_pages_from_pdf(pdf_path, max_pages=max_pages)
    chunks = chunk_extracted_pages(
        pages=extracted_pages,
        doc_id=doc_id,
        document_name=document_name,
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
    )
    if not chunks:
        raise PDFExtractionError("PDF extraction produced zero valid text chunks.")
    return ProcessedPDFResult(page_count=total_pages, chunks=chunks)
