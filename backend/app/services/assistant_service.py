import re
import zipfile
from io import BytesIO
from typing import Iterable, List, Tuple
from xml.etree import ElementTree

from app.models.assistant import AssistantDocument

MAX_UPLOAD_BYTES = 2 * 1024 * 1024
MAX_EXTRACTED_CHARACTERS = 500_000
ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md"}
STOP_WORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from",
    "how", "i", "in", "is", "it", "of", "on", "or", "our", "the",
    "to", "we", "what", "when", "where", "which", "who", "with",
}


def extract_document_text(filename: str, raw: bytes) -> str:
    extension = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    if extension not in {item[1:] for item in ALLOWED_EXTENSIONS}:
        raise ValueError("Upload a PDF, DOCX, TXT, or Markdown document.")
    if not raw or len(raw) > MAX_UPLOAD_BYTES:
        raise ValueError("Documents must be between 1 byte and 2 MB.")

    if extension in {"txt", "md"}:
        text = raw.decode("utf-8-sig")
    elif extension == "docx":
        try:
            with zipfile.ZipFile(BytesIO(raw)) as archive:
                document_info = archive.getinfo("word/document.xml")
                if document_info.file_size > MAX_EXTRACTED_CHARACTERS * 4:
                    raise ValueError("Extracted text exceeds the 500,000 character limit.")
                document_xml = archive.read("word/document.xml")
            root = ElementTree.fromstring(document_xml)
            text = " ".join(
                node.text or ""
                for node in root.iter()
                if node.tag.endswith("}t")
            )
        except (KeyError, zipfile.BadZipFile, ElementTree.ParseError) as error:
            raise ValueError("The DOCX file is invalid or unreadable.") from error
    else:
        try:
            from pypdf import PdfReader
            from pypdf.errors import PdfReadError
        except ImportError as error:
            raise RuntimeError("PDF support is unavailable; install the backend requirements.") from error
        try:
            reader = PdfReader(BytesIO(raw))
            text = "\n".join(page.extract_text() or "" for page in reader.pages)
        except (PdfReadError, OSError, ValueError, KeyError) as error:
            raise ValueError("The PDF file is invalid or unreadable.") from error

    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        raise ValueError("No readable text was found in the document.")
    if len(text) > MAX_EXTRACTED_CHARACTERS:
        raise ValueError("Extracted text exceeds the 500,000 character limit.")
    return text


def _chunks(document: AssistantDocument, chunk_size: int = 1200) -> Iterable[str]:
    text = document.content_text
    for offset in range(0, len(text), chunk_size):
        yield text[offset : offset + chunk_size]


def retrieve_relevant_chunks(
    documents: Iterable[AssistantDocument],
    query: str,
    limit: int = 6,
) -> List[Tuple[AssistantDocument, str]]:
    query_terms = {
        term for term in re.findall(r"[a-z0-9+#.]+", query.lower())
        if len(term) > 2 and term not in STOP_WORDS
    }
    if not query_terms:
        return []

    scored = []
    for document in documents:
        for chunk in _chunks(document):
            lowered = chunk.lower()
            score = sum(lowered.count(term) for term in query_terms)
            if score:
                scored.append((score, document, chunk))
    scored.sort(key=lambda item: (-item[0], item[1].id))
    return [(document, chunk) for _, document, chunk in scored[:limit]]


def format_retrieved_context(chunks: List[Tuple[AssistantDocument, str]]) -> str:
    return "\n\n".join(
        f"[{document.filename}]\n{chunk}"
        for document, chunk in chunks
    )
