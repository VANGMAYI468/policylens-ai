"""General, deterministic claim-to-evidence verification for grounded policy answers.

Validates:
1. Exact numeric quantities & units using word boundaries (prevents '5' matching '15').
2. Question-number echo rules: numbers appearing only in the user's question are rejected
   unless strictly inside a negated false-premise correction or hypothetical scenario clause.
3. Policy-category / subject binding: ensures quantities are attributed to the matching
   policy category/section in the cited evidence (prevents '8 days sick leave' matching
   '8 days earned leave' carryover).
4. Non-numeric polarity, modality & contradiction checks: catches permission/prohibition
   and requirement/optional flips (e.g., mandatory anchor days vs. remote every day).
5. Refusal claim safety: prevents unverified factual assertions from leaking in refusals.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
import re


_INLINE_CITATION_RE = re.compile(r"\[[^\]]+?\.pdf[^\]]*\]", re.IGNORECASE)
_LIST_INDEX_RE = re.compile(r"(?:^|\n)\s*\d+[.)]\s+")

_DIGIT_WORDS: dict[str, str] = {
    "0": "zero",
    "1": "one",
    "2": "two",
    "3": "three",
    "4": "four",
    "5": "five",
    "6": "six",
    "7": "seven",
    "8": "eight",
    "9": "nine",
    "10": "ten",
    "11": "eleven",
    "12": "twelve",
    "14": "fourteen",
    "15": "fifteen",
    "16": "sixteen",
    "20": "twenty",
    "24": "twenty-four",
    "30": "thirty",
    "40": "forty",
    "50": "fifty",
    "60": "sixty",
    "90": "ninety",
}
_WORD_TO_DIGIT: dict[str, str] = {v: k for k, v in _DIGIT_WORDS.items()}

# Matches clock times (e.g. 9:00 AM, 17:30) and standalone numbers (optional $, %, x, unit)
_CLOCK_TIME_RE = re.compile(r"\b(\d{1,2}:\d{2})\s*(am|pm)?\b", re.IGNORECASE)
_QUANTITY_RE = re.compile(
    r"(?P<dollar>\$)?\s*(?<![A-Za-z0-9:.])(?P<num>\d+(?:\.\d+)?)(?![A-Za-z0-9:.]*:\d)"
    r"(?P<suffix>\s*(?:%|percent|x(?=\b)|[-\s]*(?:calendar|working|business|paid|unpaid)?[-\s]*"
    r"(?:days?|hrs?|hours?|mins?|minutes?|wks?|weeks?|mos?|months?|yrs?|years?|dollars?|usd)\b))?",
    re.IGNORECASE,
)
_NUMBER_TOKEN_RE = re.compile(r"(?<![A-Za-z0-9])(?<!\d\.)\d+(?:\.\d+)?(?![A-Za-z0-9]|\.\d)")

_NEGATION_MARKERS = (
    "not ",
    "n't ",
    "never ",
    "no longer",
    "incorrect",
    "inaccurate",
    "false",
    "mistaken",
    "untrue",
    "wrong",
    "premise that",
    "assumption that",
    "does not",
    "do not",
    "did not",
    "is not",
    "are not",
    "was not",
    "were not",
    "will not",
    "cannot",
    "not eligible",
    "not permitted",
    "not allowed",
    "not offered",
    "not covered",
    "not reimbursed",
    "not carry",
    "instead of",
    "rather than",
    "unlike ",
    "contrary to",
    "no cash payout",
    "no carry-forward",
    "no carry forward",
    "no carryover",
)

_HYPOTHETICAL_MARKERS = (
    "if you ",
    "if a ",
    "if an ",
    "if someone",
    "if the employee",
    "in your scenario",
    "your scenario",
    "for your ",
    "your delay",
    "delayed by",
    "delayed ",
    "transit delay",
    "delay of",
    "delay exceeds",
    "assuming ",
    "suppose ",
    "exceeds ",
    "exceed ",
    "exceeding ",
    "more than the",
    "above the",
    "over the",
    "currently at",
    "since you are at",
    "you are at ",
    "you're at ",
    "at day ",
    "completed day ",
    "since you started",
    "you started ",
    "days ago",
    "weeks ago",
    "months ago",
    "you mentioned",
    "you asked",
    "you noted",
    "you stated",
    "claim of ",
    "claimed ",
    "asks about ",
    "asking if ",
    "question mentions",
    "premise ",
)

_SCENARIO_DELTA_RE = re.compile(
    r"\b(?:more\s+(?:calendar|working|business)?\s*days?|days?\s+(?:left|remaining|away|short|longer|late|past|over|overdue)|"
    r"remaining|still\s+need|which\s+means\s+you\s+have|to\s+reach\s+eligibility|"
    r"until\s+(?:you\s+)?(?:are\s+|become\s+)?(?:qualify|eligible)|"
    r"minutes?\s+(?:late|past|over|after|behind|early|delayed)|"
    r"hours?\s+(?:late|past|over|after|behind|early|delayed)|"
    r"exceed(?:s|ed|ing)?|elapsed|difference|co-?pay|out-of-pocket|you\s+(?:would\s+)?(?:owe|pay)|"
    r"your\s+(?:share|cost|portion|cap|bill|claim)|has\s+passed|have\s+passed|passed\s+since|ago|"
    r"equals?|equal\s+to|comes?\s+to|works?\s+out\s+to|amounts?\s+to|results?\s+in|reimburs(?:ed|es|ement))\b",
    re.IGNORECASE,
)

_MONTH_MAP: dict[str, int] = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}
_MONTH_DAY_RE = re.compile(
    r"\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|"
    r"aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\b",
    re.IGNORECASE,
)
_PERCENT_TOKEN_RE = re.compile(r"(?<![\d.])(\d+(?:\.\d+)?)\s*(?:%|percent\b)", re.IGNORECASE)
_CURRENCY_TOKEN_RE = re.compile(r"\$\s*(\d+(?:,\d{3})*(?:\.\d+)?)", re.IGNORECASE)


def _clock_str_to_minutes(time_str: str, ampm: str | None) -> int | None:
    try:
        hh_s, mm_s = time_str.split(":", 1)
        hh, mm = int(hh_s), int(mm_s)
    except ValueError:
        return None
    if not (0 <= mm < 60):
        return None
    tag = (ampm or "").lower()
    if tag in {"am", "pm"}:
        if not (1 <= hh <= 12):
            return None
        hh = 0 if (hh == 12 and tag == "am") else (hh + 12 if (hh != 12 and tag == "pm") else hh)
    elif not (0 <= hh < 24):
        return None
    return hh * 60 + mm


def _compute_safe_clock_deltas(question: str, evidence_full_low: str) -> set[int]:
    """Compute exact pairwise minute differences between clock times in question/evidence (zero eval)."""
    q_mins: list[int] = []
    for t_str, ampm in _CLOCK_TIME_RE.findall(question):
        m = _clock_str_to_minutes(t_str, ampm)
        if m is not None:
            q_mins.append(m)
    deltas: set[int] = set()
    for i in range(len(q_mins)):
        for j in range(i + 1, len(q_mins)):
            d = abs(q_mins[i] - q_mins[j])
            if 0 < d < 24 * 60:
                deltas.add(d)
    # Also allow difference between a question time and an evidence time (e.g., stand-up start vs arrival)
    if q_mins:
        e_mins = [
            m for t_str, ampm in _CLOCK_TIME_RE.findall(evidence_full_low)
            if (m := _clock_str_to_minutes(t_str, ampm)) is not None
        ]
        for qm in q_mins:
            for em in e_mins:
                d = abs(qm - em)
                if 0 < d <= 12 * 60:
                    deltas.add(d)
    return deltas


def _compute_safe_date_intervals(question: str) -> set[int]:
    """Compute exact calendar-day intervals between explicit month-day dates in the question."""
    parsed: list[tuple[int, int]] = []
    for m_name, d_str in _MONTH_DAY_RE.findall(question):
        month = _MONTH_MAP.get(m_name.lower())
        day = int(d_str)
        if month and 1 <= day <= 31:
            parsed.append((month, day))
    intervals: set[int] = set()
    for i in range(len(parsed)):
        for j in range(i + 1, len(parsed)):
            m1, d1 = parsed[i]
            m2, d2 = parsed[j]
            for yr in (2025, 2024):  # non-leap & leap reference years
                try:
                    dt1 = date(yr, m1, d1)
                    dt2 = date(yr, m2, d2)
                    diff = abs((dt2 - dt1).days)
                    if diff > 0:
                        intervals.add(diff)
                except ValueError:
                    continue
    return intervals


def _compute_safe_percentage_amounts(question: str, evidence_full_low: str) -> set[float]:
    """
    Compute exact percentage * user-provided currency amount using policy percentages from
    evidence (and optional cap if a currency amount in evidence is lower than the computed value).
    Zero eval() — pure float arithmetic.
    """
    q_amounts: list[float] = []
    for raw in _CURRENCY_TOKEN_RE.findall(question):
        try:
            q_amounts.append(float(raw.replace(",", "")))
        except ValueError:
            pass
    if not q_amounts:
        return set()

    ev_pcts: list[float] = []
    for raw in _PERCENT_TOKEN_RE.findall(evidence_full_low):
        try:
            val = float(raw)
            if 0 < val <= 100:
                ev_pcts.append(val)
        except ValueError:
            pass

    ev_amounts: list[float] = []
    for raw in _CURRENCY_TOKEN_RE.findall(evidence_full_low):
        try:
            ev_amounts.append(float(raw.replace(",", "")))
        except ValueError:
            pass

    derived: set[float] = set()
    for pct in ev_pcts:
        for amt in q_amounts:
            prod = round((pct / 100.0) * amt, 2)
            derived.add(prod)
            for cap in ev_amounts:
                if cap > 0:
                    derived.add(min(prod, cap))
    return derived


def _is_safe_derived_quantity(
    num_val: float,
    unit: str | None,
    clause_low: str,
    *,
    question_nums_float: list[float],
    evidence_nums_float: list[float],
    clock_deltas: set[int],
    date_intervals: set[int],
    pct_amounts: set[float],
) -> bool:
    """Return True ONLY if num_val is an exact deterministic arithmetic result from verified policy values & user inputs."""
    if not _SCENARIO_DELTA_RE.search(clause_low):
        return False

    # 1. Exact clock-time minute delta (e.g., 10:18 AM - 10:00 AM = 18 minutes)
    if unit in {"minutes", None} and any(abs(num_val - float(d)) < 1e-6 for d in clock_deltas):
        return True

    # 2. Exact calendar date interval (e.g., Oct 1 to Nov 20 = 50 calendar days)
    if unit in {"days", None} and any(abs(num_val - float(d)) < 1e-6 for d in date_intervals):
        return True

    # 3. Exact delta between a date interval and an evidence threshold (e.g., 50 - 30 = 20 days past deadline)
    if unit in {"days", None} and date_intervals:
        for d in date_intervals:
            if any(abs(abs(float(d) - ev_v) - num_val) < 1e-6 and float(d) != ev_v for ev_v in evidence_nums_float):
                return True

    # 4. Exact delta between a clock delta and an evidence buffer (e.g., 18 - 10 = 8 minutes past buffer)
    if unit in {"minutes", None} and clock_deltas:
        for d in clock_deltas:
            if any(abs(abs(float(d) - ev_v) - num_val) < 1e-6 and float(d) != ev_v for ev_v in evidence_nums_float):
                return True

    # 5. Exact percentage of user-provided currency amount (e.g., 25% of $800 = $200, or capped at policy cap)
    if unit in {"currency", None} and any(abs(num_val - amt) < 0.01 for amt in pct_amounts):
        return True

    # 6. Exact subtraction delta between an evidence value and a user scenario value (e.g., 45 - 30 = 15 more days)
    if question_nums_float:
        if any(
            abs(abs(ev_v - q_v) - num_val) < 1e-6 and q_v != ev_v
            for ev_v in evidence_nums_float
            for q_v in question_nums_float
        ):
            return True

    return False

_GENERIC_STOPWORDS = {
    "the", "and", "for", "with", "from", "that", "this", "these", "those", "have", "has",
    "had", "are", "was", "were", "will", "would", "could", "should", "may", "might", "can",
    "must", "not", "all", "any", "each", "every", "per", "who", "what", "when", "where",
    "which", "how", "why", "into", "onto", "upon", "over", "under", "after", "before",
    "during", "within", "without", "about", "more", "most", "some", "such", "only", "also",
    "than", "then", "them", "they", "their", "there", "here", "been", "being", "does", "did",
    "done", "you", "your", "our", "employees", "employee", "staff", "company", "policy",
    "policies", "technova", "solutions", "work", "time", "day", "days", "week", "weeks",
    "month", "months", "year", "years", "rule", "rules", "provided", "provides", "provide",
    "based", "according", "state", "states", "stated", "under", "receive", "receives",
}

# Mutually exclusive category groups prevent cross-category quantity swapping
# (e.g., Earned Leave carryover 8 days attributed to Sick Leave).
_CATEGORY_GROUPS: dict[str, dict[str, tuple[str, ...]]] = {
    "leave_type": {
        "earned": ("earned leave", "annual leave", "earned / annual", "pto", "paid time off", "vacation"),
        "sick": ("sick leave", "sick & wellness", "wellness leave", "sick days"),
        "casual": ("casual leave", "casual / personal", "personal leave"),
        "parental": ("parental leave", "maternity", "paternity", "primary caregiver", "secondary caregiver"),
        "bereavement": ("bereavement leave", "bereavement"),
        "floating": ("floating holiday", "floating holidays"),
        "fixed_holiday": ("fixed holiday", "fixed holidays", "company holiday", "public holiday"),
        "wellness_shutdown": ("winter wellness", "wellness week", "year-end shutdown"),
    },
    "benefit_item": {
        "ergonomics": ("ergonomics stipend", "ergonomic", "home office stipend", "standing desk"),
        "internet": ("internet reimbursement", "high-speed internet", "home internet", "wi-fi", "wifi", "broadband", "fiber"),
        "chair": ("chair refresh", "office chair", "ergonomic chair"),
        "laptop": ("laptop", "macbook", "thinkpad", "dell latitude"),
        "yubikey": ("yubikey", "security key"),
    },
    "employment_status": {
        "non_exempt": ("non-exempt", "nonexempt", "hourly employee", "hourly staff"),
        "exempt": ("exempt employee", "exempt salaried", "salaried employee", "exempt staff"),
    },
    "leave_action": {
        "carry_forward": ("carry forward", "carry-forward", "carryover", "roll over", "rollover"),
        "encashment": ("encash", "encashed", "encashment", "cash payout", "cashed out", "payout"),
    },
}

_UNIT_MAP: dict[str, str] = {
    "day": "days", "days": "days",
    "hr": "hours", "hrs": "hours", "hour": "hours", "hours": "hours",
    "min": "minutes", "mins": "minutes", "minute": "minutes", "minutes": "minutes",
    "wk": "weeks", "wks": "weeks", "week": "weeks", "weeks": "weeks",
    "mo": "months", "mos": "months", "month": "months", "months": "months",
    "yr": "years", "yrs": "years", "year": "years", "years": "years",
    "dollar": "currency", "dollars": "currency", "usd": "currency",
    "%": "percent", "percent": "percent",
    "x": "multiplier",
}

_MODIFIER_MAP: dict[str, str] = {
    "calendar": "calendar",
    "working": "working",
    "business": "working",
}

_SECTION_HEADER_RE = re.compile(r"^\s*\d+\.\s+[A-Z][^\n]{3,80}$")

# Contradiction cue patterns (general English modality/polarity)
_PROHIBITION_RE = re.compile(
    r"\b(strictly\s+prohibited|prohibited|not\s+permitted|not\s+allowed|never\s+(?:allowed|permitted|shared)|"
    r"must\s+not|may\s+not|cannot|not\s+eligible|ineligible|no\s+carry[-\s]?forward|no\s+cash\s+payout|"
    r"does\s+not\s+carry\s+(?:over|forward)|are\s+not\s+eligible|is\s+not\s+eligible|not\s+authorized)\b",
    re.IGNORECASE,
)
_PERMISSION_RE = re.compile(
    r"\b(is\s+permitted|are\s+permitted|is\s+allowed|are\s+allowed|permitted\s+to|allowed\s+to|"
    r"may\s+(?:work|bring|install|use|claim|carry|cash|take|submit|receive)|"
    r"can\s+(?:work|bring|install|use|claim|carry|cash|take|submit|receive)|"
    r"is\s+eligible|are\s+eligible|eligible\s+for|gets?\s+cashed\s+out|does\s+carry\s+over)\b",
    re.IGNORECASE,
)
_MANDATORY_RE = re.compile(
    r"\b(mandatory|required\s+to|must\s+(?:attend|work|be|report|notify|complete|submit|return|lock)|"
    r"in-office\s+anchor\s+days?|anchor\s+days?)\b",
    re.IGNORECASE,
)
_OPTIONAL_RE = re.compile(
    r"\b(optional|not\s+required|not\s+mandatory|no\s+longer\s+required|no\s+requirement|unnecessary|"
    r"not\s+obligated|at\s+(?:their|your)\s+discretion)\b",
    re.IGNORECASE,
)
_UNRESTRICTED_REMOTE_RE = re.compile(
    r"\b(?:work\s+(?:from\s+home|remotely)|remote\s+work)\s+(?:every\s*day|all\s+week|5\s+days|"
    r"five\s+days|full[-\s]?time|always|anytime|exclusively|permanently|without\s+(?:going|coming|attending))\b"
    r"|\b(?:fully\s+remote\s+(?:is|are)\s+(?:permitted|allowed|available\s+to\s+all|optional)|"
    r"no\s+(?:mandatory\s+)?(?:in[-\s]?office|office|anchor)\s+days?\s+(?:are\s+)?required)\b",
    re.IGNORECASE,
)
_EXCEPTION_QUALIFIER_RE = re.compile(
    r"\b(only\s+when|unless|except|explicitly\s+stated|written\s+approval|pre-?approved|"
    r"exception|employment\s+(?:agreement|contract)|verified\s+engineering|non-exempt|hourly)\b",
    re.IGNORECASE,
)
_POLICY_ASSERTION_RE = re.compile(
    r"\b(employees?\s+(?:receive|get|are\s+eligible|may|must|are\s+permitted|are\s+allowed)|"
    r"policy\s+(?:provides|allows|grants|states|requires|permits)|"
    r"up\s+to\s+\$?\d+|reimburs(?:es|ed|ement)\s+(?:up\s+to\s+)?\$?\d+)\b",
    re.IGNORECASE,
)


@dataclass
class EvidenceSegment:
    text: str
    low: str
    section_header: str
    doc_name: str = ""
    page_number: int = 0


@dataclass
class ClaimVerificationResult:
    passed: bool
    reasons: list[str] = field(default_factory=list)
    failed_code: str | None = None


def _normalize_word_numbers(text: str) -> str:
    """Add nothing destructive; keep original casing for regex checks while normalizing commas."""
    return text.replace(",", "")


def _starts_new_category_row(line: str, current_buf: str) -> bool:
    """Detect when a PDF-extracted table line begins a different mutually-exclusive category."""
    if not current_buf:
        return False
    ln_low = line.lower()
    buf_low = current_buf.lower()
    for group_name in ("leave_type", "benefit_item"):
        ln_cats = _detect_categories(ln_low).get(group_name, set())
        if not ln_cats:
            continue
        buf_cats = _detect_categories(buf_low).get(group_name, set())
        if buf_cats and not (ln_cats & buf_cats):
            return True
    return False


def _split_inline_table_categories(text: str) -> list[str]:
    """Split a flattened PDF table row where multiple mutually-exclusive category entries share one line."""
    # Dynamically split before capitalized category labels derived from general category dictionaries
    labels = sorted(
        {
            kw
            for group_name in ("leave_type",)
            for kws in _CATEGORY_GROUPS[group_name].values()
            for kw in kws
            if " " in kw
        },
        key=len,
        reverse=True,
    )
    if not labels:
        return [text]
    joined_labels = "|".join(re.escape(lbl) for lbl in labels)
    pattern = re.compile(rf"\s+(?=(?:{joined_labels})\b)", re.IGNORECASE)
    parts = [p.strip() for p in pattern.split(text) if p.strip()]
    return parts if len(parts) > 1 else [text]


def _extract_segments(texts: list[str]) -> list[EvidenceSegment]:
    """Split cited chunk texts into coherent segments while preserving nearest section header."""
    segments: list[EvidenceSegment] = []
    for raw_text in texts:
        cleaned_raw = _normalize_word_numbers(raw_text)
        # Preserve table header/row boundaries while unwrapping mid-sentence PDF line wraps
        lines = [ln.strip() for ln in cleaned_raw.splitlines() if ln.strip()]
        current_header = ""
        merged_blocks: list[tuple[str, str]] = []
        buf: list[str] = []

        def flush() -> None:
            if buf:
                joined = " ".join(buf)
                for row in _split_inline_table_categories(joined):
                    merged_blocks.append((row, current_header))
                buf.clear()

        for ln in lines:
            if _SECTION_HEADER_RE.match(ln):
                flush()
                current_header = ln
                merged_blocks.append((ln, current_header))
                continue
            if _starts_new_category_row(ln, " ".join(buf)):
                flush()
            buf.append(ln)
            if ln.endswith((".", "!", "?", ";")) or len(" ".join(buf)) >= 260:
                flush()
        flush()

        for block_text, header in merged_blocks:
            # Also split multi-sentence blocks into sentence segments inheriting header context
            parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+", block_text) if p.strip()]
            if not parts:
                continue
            for p in parts:
                segments.append(
                    EvidenceSegment(
                        text=p,
                        low=p.lower(),
                        section_header=header.lower(),
                    )
                )
            # Keep the combined chunk context available for table rows spanning adjacent lines
            if len(parts) > 1:
                segments.append(
                    EvidenceSegment(
                        text=block_text,
                        low=block_text.lower(),
                        section_header=header.lower(),
                    )
                )

    return segments


def _split_answer_clauses(answer: str) -> list[str]:
    """Split an answer into sentence/sub-clause spans so negation & category stay localized."""
    cleaned = _INLINE_CITATION_RE.sub("", answer)
    cleaned = _LIST_INDEX_RE.sub("\n", cleaned)
    cleaned = _normalize_word_numbers(cleaned)

    clauses: list[str] = []
    for sentence in re.split(r"(?:\n+|(?<=[.!?])\s+)", cleaned):
        s = sentence.strip()
        if not s:
            continue
        # Split contrasting clauses (e.g., "Sick leave does not carry over; earned leave carries 8 days")
        subparts = re.split(
            r"(?:;|\s+\b(?:however|whereas|while|conversely|on the other hand|instead)\b\s+|"
            r",\s+\bbut\b\s+|\s+\((?=note:|only|earned|sick|casual|for\b))",
            s,
            flags=re.IGNORECASE,
        )
        for sp in subparts:
            piece = sp.strip(" ()")
            if piece:
                clauses.append(piece)
    return clauses


def _is_negated_clause(clause_low: str) -> bool:
    return any(marker in clause_low for marker in _NEGATION_MARKERS)


def _is_hypothetical_clause(clause_low: str) -> bool:
    return any(marker in clause_low for marker in _HYPOTHETICAL_MARKERS)


def _extract_numeric_tokens(text: str) -> set[str]:
    nums: set[str] = set()
    low = _normalize_word_numbers(text).lower()
    for m in _NUMBER_TOKEN_RE.findall(low):
        nums.add(m.rstrip("0").rstrip(".") if "." in m else m)
    for word, digit in _WORD_TO_DIGIT.items():
        if re.search(rf"\b{re.escape(word)}\b", low):
            nums.add(digit)
    return nums


def _detect_categories(text_low: str) -> dict[str, set[str]]:
    found: dict[str, set[str]] = {}
    for group_name, cats in _CATEGORY_GROUPS.items():
        matched: set[str] = set()
        for cat_key, keywords in cats.items():
            if any(re.search(rf"\b{re.escape(kw)}\b", text_low) for kw in keywords):
                matched.add(cat_key)
        if matched:
            found[group_name] = matched
    return found


def _norm_num(raw: str) -> str:
    return raw.rstrip("0").rstrip(".") if "." in raw else raw


def _parse_unit_and_modifier(dollar: str | None, suffix: str | None) -> tuple[str | None, str | None]:
    if dollar:
        return "currency", None
    if not suffix:
        return None, None
    low = suffix.strip().lower()
    modifier = None
    for mk, mv in _MODIFIER_MAP.items():
        if re.search(rf"\b{mk}\b", low):
            modifier = mv
            break
    unit = None
    if "%" in low or "percent" in low:
        unit = "percent"
    elif low == "x":
        unit = "multiplier"
    else:
        for word in re.findall(r"[a-z]+", low):
            if word in _UNIT_MAP:
                unit = _UNIT_MAP[word]
                break
    return unit, modifier


def _number_matches_exact(num: str, text_low: str) -> bool:
    """Strict word-boundary number check (never allows '5' inside '15' or '2' inside '2.5')."""
    if re.search(rf"(?<![\d.]){re.escape(num)}(?:\.0+)?(?!\.?\d)", text_low):
        return True
    word_equiv = _DIGIT_WORDS.get(num)
    if word_equiv and re.search(rf"\b{re.escape(word_equiv)}\b", text_low):
        return True
    return False


def _unit_matches_evidence(
    num: str,
    unit: str | None,
    modifier: str | None,
    seg_low: str,
) -> tuple[bool, bool]:
    """
    Check whether (num, unit, modifier) appears compatibly inside seg_low.
    Returns (quantity_present, modifier_compatible).
    """
    if not _number_matches_exact(num, seg_low):
        return False, False

    if unit is None:
        return True, True

    # Build unit regex check around the exact number inside seg_low
    unit_patterns: dict[str, str] = {
        "days": r"(?:days?|workdays?|weekdays?|working|business|calendar|pto|annual|earned|sick|casual|floating|unused)",
        "hours": r"(?:hours?|hrs?)",
        "minutes": r"(?:minutes?|mins?)",
        "weeks": r"(?:weeks?|wks?)",
        "months": r"(?:months?|mos?)",
        "years": r"(?:years?|yrs?)",
        "currency": r"(?:\$|dollars?|usd)",
        "percent": r"(?:%|percent)",
        "multiplier": r"x",
    }
    upat = unit_patterns.get(unit)
    if not upat:
        return True, True

    unit_ok = False
    word_equiv = _DIGIT_WORDS.get(num)
    candidates = [re.escape(num)] + ([re.escape(word_equiv)] if word_equiv else [])
    for c in candidates:
        for m in re.finditer(rf"(?<![\d.]){c}(?:\.0+)?(?!\.?\d)", seg_low):
            start = max(0, m.start() - 16)
            end = min(len(seg_low), m.end() + 42)
            window = seg_low[start:end]
            if unit == "currency":
                if "$" in seg_low[max(0, m.start() - 3) : m.start()] or re.search(upat, window):
                    unit_ok = True
                    break
            elif unit == "percent":
                if re.search(r"%|(?:\bpercent\b)", window):
                    unit_ok = True
                    break
            elif unit == "multiplier":
                if re.match(r"^\s*x\b", seg_low[m.end() : m.end() + 4]):
                    unit_ok = True
                    break
            else:
                if re.search(rf"\b{upat}\b", window):
                    unit_ok = True
                    break
        if unit_ok:
            break

    if not unit_ok:
        return False, False

    # Check calendar vs working/business distinction only when BOTH sides explicitly specify a modifier.
    # Select the modifier closest to the number (avoiding later phrases like "per calendar year").
    if modifier is not None and unit == "days":
        for c in candidates:
            for m in re.finditer(rf"(?<![\d.]){c}(?![\d.])", seg_low):
                win_start = max(0, m.start() - 8)
                win_end = min(len(seg_low), m.end() + 28)
                window = seg_low[win_start:win_end]
                # Prefer modifiers strictly attached before "day(s)" rather than "per calendar year"
                ev_mod = None
                best_dist = 10**9
                for mk, mv in _MODIFIER_MAP.items():
                    for mm in re.finditer(rf"\b{mk}\b", window):
                        # Ignore "calendar year" when validating a day-type modifier
                        after_mk = window[mm.end() : mm.end() + 10]
                        if re.match(r"^\s*years?\b", after_mk):
                            continue
                        dist = abs((win_start + mm.start()) - m.end())
                        if dist < best_dist:
                            best_dist = dist
                            ev_mod = mv
                if ev_mod is None or ev_mod == modifier:
                    return True, True
        return True, False

    return True, True


def _informative_tokens(text_low: str) -> set[str]:
    return {
        w
        for w in re.findall(r"[a-z]{4,}", text_low)
        if w not in _GENERIC_STOPWORDS
    }


def verify_claim_grounding_detailed(
    answer: str,
    question: str,
    supporting_texts: list[str],
    *,
    allow_question_scenario_echo: bool = True,
) -> ClaimVerificationResult:
    """
    Validate an answer against strictly its cited supporting texts.
    Enforces exact quantity+unit matching, category-to-quantity binding,
    question-number echo discipline, and non-numeric contradiction detection.
    """
    if not supporting_texts:
        return ClaimVerificationResult(
            passed=False,
            reasons=["No verified supporting chunk text provided."],
            failed_code="missing_evidence",
        )

    segments = _extract_segments(supporting_texts)
    evidence_full_low = "\n".join(_normalize_word_numbers(t).lower() for t in supporting_texts)
    question_nums = _extract_numeric_tokens(question)
    evidence_nums_float: list[float] = []
    for tok in _extract_numeric_tokens(evidence_full_low):
        try:
            evidence_nums_float.append(float(tok))
        except ValueError:
            pass
    question_nums_float: list[float] = []
    for tok in question_nums:
        try:
            question_nums_float.append(float(tok))
        except ValueError:
            pass

    # Precompute safe deterministic arithmetic candidates (zero eval())
    clock_deltas = _compute_safe_clock_deltas(question, evidence_full_low)
    date_intervals = _compute_safe_date_intervals(question)
    pct_amounts = _compute_safe_percentage_amounts(question, evidence_full_low)

    clauses = _split_answer_clauses(answer)
    reasons: list[str] = []
    failed_code: str | None = None

    # Pre-check clock times (e.g. 9:00 AM vs 10:00 AM)
    question_times = {t[0] for t in _CLOCK_TIME_RE.findall(question.lower())}
    cleaned_answer_no_cite = _INLINE_CITATION_RE.sub("", answer)
    for time_str, _ampm in _CLOCK_TIME_RE.findall(cleaned_answer_no_cite.lower()):
        if time_str in question_times:
            continue
        if not re.search(rf"\b{re.escape(time_str)}\b", evidence_full_low):
            reasons.append(f"Clock time '{time_str}' is not supported by cited evidence.")
            failed_code = failed_code or "unsupported_time"

    for clause in clauses:
        clause_low = clause.lower()
        clause_negated = _is_negated_clause(clause_low)
        clause_hypothetical = _is_hypothetical_clause(clause_low)
        clause_cats = _detect_categories(clause_low)

        # ------------------------------------------------------------------
        # 1. Numeric Quantity + Unit + Condition + Category Verification
        # ------------------------------------------------------------------
        # Skip standalone calendar years 2026/2027 (policy effective dates)
        for m in _QUANTITY_RE.finditer(clause):
            raw_num = m.group("num")
            num = _norm_num(raw_num)
            if num in {"2026", "2027"}:
                continue

            dollar = m.group("dollar")
            suffix = m.group("suffix")
            unit, modifier = _parse_unit_and_modifier(dollar, suffix)

            # Find all cited segments supporting exact (num, unit)
            matching_segs: list[EvidenceSegment] = []
            unit_mismatched = False
            modifier_mismatched = False
            num_anywhere = any(_number_matches_exact(num, s.low) for s in segments)

            for seg in segments:
                qty_ok, mod_ok = _unit_matches_evidence(num, unit, modifier, seg.low)
                if qty_ok and mod_ok:
                    matching_segs.append(seg)
                elif qty_ok and not mod_ok:
                    modifier_mismatched = True
                elif _number_matches_exact(num, seg.low) and unit is not None:
                    unit_mismatched = True

            if not matching_segs:
                # Number appears ONLY in user question -> allow ONLY inside negation/false-premise
                # correction or hypothetical scenario echo (never inside an affirmative claim!).
                if num in question_nums and allow_question_scenario_echo:
                    local_start = max(0, m.start() - 80)
                    local_end = min(len(clause_low), m.end() + 80)
                    local_win = clause_low[local_start:local_end]
                    if (
                        clause_negated
                        or clause_hypothetical
                        or _is_negated_clause(local_win)
                        or _is_hypothetical_clause(local_win)
                        or any(kw in clause_low for kw in ("assumption", "premise", "actually ", "instead ", "not ", "incorrect", "inaccurate", "false"))
                        or (
                            unit == "currency"
                            and pct_amounts
                            and re.search(r"\b(?:for|on|with|given)\s+(?:a|an|your|the)\s+\$", clause_low)
                            and _SCENARIO_DELTA_RE.search(clause_low)
                        )
                    ):
                        continue

                # Safe deterministic arithmetic using verified policy values & user inputs
                if allow_question_scenario_echo:
                    try:
                        val = float(num)
                        if _is_safe_derived_quantity(
                            val,
                            unit,
                            clause_low,
                            question_nums_float=question_nums_float,
                            evidence_nums_float=evidence_nums_float,
                            clock_deltas=clock_deltas,
                            date_intervals=date_intervals,
                            pct_amounts=pct_amounts,
                        ):
                            continue
                    except ValueError:
                        pass

                if modifier_mismatched:
                    reasons.append(
                        f"Day-type condition mismatch for '{num} {modifier} days' against cited evidence."
                    )
                    failed_code = failed_code or "condition_mismatch"
                elif unit_mismatched and num_anywhere:
                    reasons.append(
                        f"Unit mismatch for '{raw_num} {(suffix or '').strip()}' against cited evidence."
                    )
                    failed_code = failed_code or "unit_mismatch"
                else:
                    label = f"${raw_num}" if dollar else f"{raw_num} {(suffix or '').strip()}".strip()
                    reasons.append(f"Unsupported numeric claim '{label}' not backed by cited evidence.")
                    failed_code = failed_code or "unsupported_quantity"
                continue

            # Policy-category binding (positive claims only; negated corrections explicitly
            # say e.g. "not 8 days of sick leave" and were handled above).
            if not clause_negated and clause_cats:
                for group_name, ans_cats in clause_cats.items():
                    if group_name == "leave_action":
                        continue  # Carry-forward / encashment are verified below when sibling appears
                    # Check whether ANY matching evidence segment supports at least one claimed category
                    # (either in the segment itself or its nearest section header).
                    cat_ok = False
                    seg_saw_other_cat = False
                    for seg in matching_segs:
                        seg_cats = _detect_categories(seg.low + " " + seg.section_header).get(
                            group_name, set()
                        )
                        if not seg_cats:
                            # Neutral continuation line -> allow if full supporting chunk matches
                            cat_ok = True
                            break
                        if seg_cats & ans_cats:
                            cat_ok = True
                            break
                        seg_saw_other_cat = True
                    if not cat_ok and seg_saw_other_cat:
                        reasons.append(
                            f"Category mismatch: '{raw_num}' attributed to {group_name}={sorted(ans_cats)}, "
                            f"but cited evidence binds it to a different {group_name} category."
                        )
                        failed_code = failed_code or "category_mismatch"

        # ------------------------------------------------------------------
        # 2. Non-Numeric Contradiction / Modality / Polarity Checks
        # ------------------------------------------------------------------
        # (a) Unrestricted remote work every day vs mandatory in-office anchor days
        if (
            not clause_negated
            and _UNRESTRICTED_REMOTE_RE.search(clause_low)
            and not _EXCEPTION_QUALIFIER_RE.search(clause_low)
        ):
            ev_requires_office = any(
                _MANDATORY_RE.search(s.low)
                and any(tok in s.low for tok in ("office", "anchor", "hybrid", "tuesday", "wednesday", "thursday"))
                for s in segments
            )
            if ev_requires_office:
                reasons.append(
                    "Contradiction: answer permits unrestricted remote work every day, "
                    "but cited evidence requires mandatory in-office anchor attendance."
                )
                failed_code = failed_code or "non_numeric_contradiction"

        # (b) Permission vs. Prohibition flip on shared topic terms
        if (
            not clause_negated
            and _PERMISSION_RE.search(clause_low)
            and not _EXCEPTION_QUALIFIER_RE.search(clause_low)
        ):
            ans_terms = _informative_tokens(clause_low)
            ans_leave = clause_cats.get("leave_type", set())
            for seg in segments:
                if not _PROHIBITION_RE.search(seg.low):
                    continue
                seg_terms = _informative_tokens(seg.low)
                shared = ans_terms & seg_terms
                seg_leave = _detect_categories(seg.low + " " + seg.section_header).get("leave_type", set())
                # Avoid cross-category false alarms (e.g., Sick Leave or uncategorized holiday
                # fragment prohibited vs Earned Leave allowed). Require matching leave_type
                # or explicit universal 'all leave' / 'no leave' prohibition when answer specifies one.
                if ans_leave and not (ans_leave & seg_leave):
                    if not re.search(r"\b(?:all|any|no)\s+leave\b", seg.low):
                        continue
                # Avoid false alarm when the answer clause explicitly mentions an approved alternative
                if "approved" in clause_low and "cracked" not in clause_low and "unapproved" not in clause_low:
                    continue
                # Check specific high-signal action/subject overlap
                if len(shared) >= 2 and (
                    ("carry" in clause_low and "carry" in seg.low)
                    or ("payout" in clause_low and "payout" in seg.low)
                    or ("encash" in clause_low and "encash" in seg.low)
                    or ("overtime" in clause_low and "overtime" in seg.low)
                    or ("install" in clause_low and "install" in seg.low)
                    or ("share" in clause_low and "share" in seg.low)
                    or ("remote" in clause_low and "anchor" in seg.low)
                ):
                    reasons.append(
                        f"Contradiction: answer grants permission on topic {sorted(shared)[:4]}, "
                        f"but cited evidence prohibits it."
                    )
                    failed_code = failed_code or "polarity_contradiction"
                    break

        # (c) Mandatory requirement flipped to optional
        if _OPTIONAL_RE.search(clause_low) and not _EXCEPTION_QUALIFIER_RE.search(clause_low):
            ans_terms = _informative_tokens(clause_low)
            for seg in segments:
                if not _MANDATORY_RE.search(seg.low):
                    continue
                shared = ans_terms & _informative_tokens(seg.low)
                if len(shared) >= 2:
                    reasons.append(
                        f"Contradiction: answer marks topic {sorted(shared)[:4]} optional/not required, "
                        f"but cited evidence states it is mandatory/required."
                    )
                    failed_code = failed_code or "modality_contradiction"
                    break

    return ClaimVerificationResult(
        passed=len(reasons) == 0,
        reasons=reasons,
        failed_code=failed_code,
    )


def refusal_contains_unsupported_claims(answer: str) -> bool:
    """Detect if a model-generated refusal sneaks in policy numbers or factual policy assertions."""
    cleaned = _INLINE_CITATION_RE.sub("", answer).strip()
    if not cleaned:
        return False
    if _NUMBER_TOKEN_RE.search(cleaned):
        return True
    if _POLICY_ASSERTION_RE.search(cleaned):
        return True
    return False
