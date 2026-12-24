"""Generate 6 realistic fictional policy PDFs for NexaCore Technologies (Stage 6A.3 unseen test fixtures).

Intentionally uses different policy values, terminology, document layouts, and rules from
TechNova Solutions so generalization and cross-company conflict behavior can be tested rigorously.
"""

from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    HRFlowable,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

OUT_DIR = Path(__file__).resolve().parent.parent / "data" / "test_fixtures" / "nexacore"

NAVY = colors.HexColor("#0F2942")
TEAL = colors.HexColor("#0D7A6E")
SLATE = colors.HexColor("#334155")
MUTED = colors.HexColor("#64748B")
BG_LIGHT = colors.HexColor("#F1F5F9")
BG_TEAL = colors.HexColor("#ECFDF5")
BG_WARN = colors.HexColor("#FEF3C7")
BORDER = colors.HexColor("#CBD5E1")
AMBER_DARK = colors.HexColor("#92400E")


def _styles():
    base = getSampleStyleSheet()
    return {
        "brand": ParagraphStyle("nc_brand", parent=base["Normal"], fontSize=8.5, textColor=colors.white, fontName="Helvetica-Bold", leading=11),
        "title": ParagraphStyle("nc_title", parent=base["Heading1"], fontSize=17, textColor=colors.white, fontName="Helvetica-Bold", spaceAfter=2, leading=21),
        "meta": ParagraphStyle("nc_meta", parent=base["Normal"], fontSize=8.5, textColor=colors.HexColor("#CBD5E1"), leading=11),
        "h2": ParagraphStyle("nc_h2", parent=base["Heading2"], fontSize=11.5, textColor=NAVY, fontName="Helvetica-Bold", spaceBefore=10, spaceAfter=4, leading=14),
        "h2_teal": ParagraphStyle("nc_h2_teal", parent=base["Heading2"], fontSize=11.5, textColor=TEAL, fontName="Helvetica-Bold", spaceBefore=10, spaceAfter=4, leading=14),
        "body": ParagraphStyle("nc_body", parent=base["Normal"], fontSize=9.5, textColor=SLATE, spaceAfter=5, leading=13.5),
        "bullet": ParagraphStyle("nc_bullet", parent=base["Normal"], fontSize=9.3, textColor=SLATE, leftIndent=14, bulletIndent=4, spaceAfter=3.5, leading=13),
        "cell": ParagraphStyle("nc_cell", parent=base["Normal"], fontSize=8.6, textColor=SLATE, leading=11.5),
        "cell_bold": ParagraphStyle("nc_cell_b", parent=base["Normal"], fontSize=8.6, textColor=colors.white, fontName="Helvetica-Bold", leading=11.5),
        "callout": ParagraphStyle("nc_callout", parent=base["Normal"], fontSize=9.0, textColor=NAVY, leading=12.5),
        "warn": ParagraphStyle("nc_warn", parent=base["Normal"], fontSize=9.0, textColor=AMBER_DARK, leading=12.5),
        "faq_q": ParagraphStyle("nc_faq_q", parent=base["Normal"], fontSize=9.6, textColor=NAVY, fontName="Helvetica-Bold", spaceBefore=7, spaceAfter=2, leading=13),
    }


def _banner(title: str, doc_id: str, owner: str, s: dict, accent=NAVY):
    tbl = Table(
        [
            [Paragraph("NEXACORE TECHNOLOGIES INC.  |  WORKPLACE OPERATIONS HANDBOOK", s["brand"])],
            [Paragraph(title, s["title"])],
            [Paragraph(f"Document Code: {doc_id}  |  Effective: February 1, 2026  |  Steward: {owner}  |  Scope: Regular Full-Time Staff", s["meta"])],
        ],
        colWidths=[6.9 * inch],
    )
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), accent),
        ("LEFTPADDING", (0, 0), (-1, -1), 14),
        ("RIGHTPADDING", (0, 0), (-1, -1), 14),
        ("TOPPADDING", (0, 0), (0, 0), 10),
        ("BOTTOMPADDING", (0, -1), (0, -1), 10),
        ("TOPPADDING", (0, 1), (0, 2), 2),
        ("BOTTOMPADDING", (0, 0), (0, 1), 2),
    ]))
    return tbl


def _callout(text: str, s: dict, bg=BG_TEAL, border_col=TEAL, style_key="callout"):
    tbl = Table([[Paragraph(text, s[style_key])]], colWidths=[6.9 * inch])
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), bg),
        ("LINEBEFORE", (0, 0), (0, -1), 3.5, border_col),
        ("LEFTPADDING", (0, 0), (-1, -1), 11),
        ("RIGHTPADDING", (0, 0), (-1, -1), 11),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
    ]))
    return tbl


def _footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 7.8)
    canvas.setFillColor(MUTED)
    canvas.drawString(0.8 * inch, 0.48 * inch, "NexaCore Technologies Inc. — Internal Policy Reference (Fictional Test Fixture)")
    canvas.drawRightString(letter[0] - 0.8 * inch, 0.48 * inch, f"Page {doc.page}")
    canvas.restoreState()


def _make_doc(filename: str) -> SimpleDocTemplate:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    return SimpleDocTemplate(
        str(OUT_DIR / filename),
        pagesize=letter,
        leftMargin=0.8 * inch,
        rightMargin=0.8 * inch,
        topMargin=0.7 * inch,
        bottomMargin=0.72 * inch,
    )


def build_time_away_guide(s: dict):
    doc = _make_doc("NexaCore_Time_Away_Guide.pdf")
    story = [
        _banner("Time Away, Sabbatical & Family Leave Guide", "NC-OPS-101", "People Success", s, NAVY),
        Spacer(1, 10),
        Paragraph("1. Philosophy & Eligibility", s["h2"]),
        Paragraph(
            "NexaCore Technologies structures employee time off around sustainable pace and predictable team coverage. "
            "All regular full-time team members earn Paid Rest Allowance, Wellness Credits, and protected family leave "
            "from their start date. Part-time associates accrue time off proportionally to scheduled weekly hours.",
            s["body"],
        ),
        Paragraph("2. Annual Time-Away Allocation Table", s["h2"]),
    ]
    rows = [
        [Paragraph("Leave Bucket", s["cell_bold"]), Paragraph("Annual Grant", s["cell_bold"]), Paragraph("Rollover Limit", s["cell_bold"]), Paragraph("Resignation Payout", s["cell_bold"])],
        [Paragraph("Paid Rest Allowance (Annual)", s["cell"]), Paragraph("24 business days", s["cell"]), Paragraph("Up to 6 business days (use by Jan 31)", s["cell"]), Paragraph("Up to 10 unused business days", s["cell"])],
        [Paragraph("Wellness Credits (Sick)", s["cell"]), Paragraph("12 business days", s["cell"]), Paragraph("No rollover permitted", s["cell"]), Paragraph("No cash payout", s["cell"])],
        [Paragraph("Personal Buffer Days", s["cell"]), Paragraph("4 business days", s["cell"]), Paragraph("No rollover permitted", s["cell"]), Paragraph("No cash payout", s["cell"])],
    ]
    t = Table(rows, colWidths=[1.85 * inch, 1.35 * inch, 2.0 * inch, 1.7 * inch])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG_LIGHT]),
        ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
        ("PADDING", (0, 0), (-1, -1), 6.5),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    story += [
        t,
        Spacer(1, 8),
        _callout(
            "<b>Advance Booking Rule:</b> Requests for 4 or more consecutive Paid Rest Allowance days must be filed "
            "in LatticeHR at least 12 business days ahead. Unscheduled rollover days beyond 6 business days lapse automatically "
            "after December 31; carried-over days must be used by January 31 of the following year.",
            s,
        ),
        Paragraph("3. Wellness Credits & Medical Verification", s["h2"]),
        Paragraph(
            "Employees using Wellness Credits must alert their squad lead before 9:30 AM local time on the day of absence. "
            "An absence exceeding 4 consecutive business days requires a signed medical practitioner certificate uploaded to "
            "LatticeHR within 2 business days of returning to duty. Wellness Credits do not carry over and are never cashed out.",
            s["body"],
        ),
        PageBreak(),
        Paragraph("4. Parental Bonding & Bereavement Support", s["h2_teal"]),
        Paragraph(
            "NexaCore Technologies provides paid Family Care Bonding Leave following birth, adoption, or foster placement. "
            "Eligible full-time employees must complete at least 6 months of continuous service before the qualifying event.",
            s["body"],
        ),
        Paragraph("• <b>Primary Caregiver Bonding Leave:</b> 18 weeks at 100% base salary, taken continuously or split into two blocks within 12 months.", s["bullet"]),
        Paragraph("• <b>Secondary Caregiver Bonding Leave:</b> 10 weeks at 100% base salary, usable within 12 months of the qualifying event.", s["bullet"]),
        Paragraph("• <b>Bereavement Support (Immediate Family):</b> 7 business days of paid leave (spouse, partner, child, parent, sibling).", s["bullet"]),
        Paragraph("• <b>Bereavement Support (Extended Family):</b> 3 business days of paid leave (grandparent, aunt, uncle, in-law).", s["bullet"]),
        Paragraph("5. Tenured Sabbatical Leave Program", s["h2_teal"]),
        Paragraph(
            "Regular full-time employees who complete 5 continuous years of service become eligible for a 4-week paid "
            "Sabbatical Leave to rest, study, or recharge. Sabbatical Leave must be scheduled at least 60 calendar days in "
            "advance with VP approval and cannot be combined with resignation notice or cashed out upon separation.",
            s["body"],
        ),
        Paragraph("6. Request & Approval Steps", s["h2_teal"]),
        Paragraph("1. Confirm handoff coverage inside the shared squad calendar before submitting leave dates.", s["bullet"]),
        Paragraph("2. Log the time-away request in LatticeHR under My Time > Book Absence.", s["bullet"]),
        Paragraph("3. Direct managers respond within 3 business days; leave requests longer than 10 consecutive business days also require department director sign-off.", s["bullet"]),
    ]
    doc.build(story, onFirstPage=_footer, onLaterPages=_footer)


def build_calendar_observances(s: dict):
    doc = _make_doc("NexaCore_Calendar_And_Observances.pdf")
    story = [
        _banner("Global Observances & Recharge Pause Policy", "NC-OPS-102", "People Success", s, TEAL),
        Spacer(1, 10),
        Paragraph("1. Annual Fixed Company Observances (11 Days)", s["h2_teal"]),
        Paragraph(
            "NexaCore Technologies observes 11 paid fixed company observances each calendar year. "
            "Because offices close for these dates, salaried and eligible hourly staff receive regular base holiday pay.",
            s["body"],
        ),
    ]
    holidays = [
        ["Date", "Observance Name", "Region"],
        ["January 1", "New Year's Day", "Global"],
        ["January 19", "Martin Luther King Jr. Day", "Global"],
        ["February 16", "Founders Heritage Day", "Global"],
        ["May 25", "Memorial Day", "Global"],
        ["June 19", "Juneteenth Freedom Day", "Global"],
        ["July 3", "Mid-Year Independence Day", "Global"],
        ["September 7", "Labor Day", "Global"],
        ["October 12", "Indigenous Peoples' Day", "Global"],
        ["November 11", "Veterans Appreciation Day", "Global"],
        ["November 26", "Thanksgiving Day", "Global"],
        ["December 25", "December Holiday", "Global"],
    ]
    rows = [[Paragraph(c, s["cell_bold"] if i == 0 else s["cell"]) for c in r] for i, r in enumerate(holidays)]
    t = Table(rows, colWidths=[1.4 * inch, 3.6 * inch, 1.9 * inch])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), TEAL),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG_LIGHT]),
        ("GRID", (0, 0), (-1, -1), 0.45, BORDER),
        ("PADDING", (0, 0), (-1, -1), 5.5),
    ]))
    story += [
        t,
        Spacer(1, 8),
        Paragraph("2. Weekend Substitution Rule", s["h2_teal"]),
        Paragraph(
            "When a fixed company observance falls on a Saturday, NexaCore observes the paid day off on the preceding Friday. "
            "When a fixed observance falls on a Sunday, the paid day off shifts to the following Monday.",
            s["body"],
        ),
        PageBreak(),
        Paragraph("3. Flex Observance Credits (3 Days)", s["h2_teal"]),
        Paragraph(
            "In addition to the 11 fixed observances, every full-time employee receives 3 Flex Observance Credits per calendar year "
            "to recognize cultural, religious, or personal milestones. Submit Flex Observance Credits in LatticeHR at least "
            "5 business days before the chosen date. Unused Flex Observance Credits expire on December 31 with zero rollover "
            "and zero cash payout.",
            s["body"],
        ),
        Paragraph("4. August Recharge Pause", s["h2_teal"]),
        Paragraph(
            "NexaCore Technologies runs a company-wide August Recharge Pause from August 10 through August 14 each summer "
            "for non-operational squads. Production Reliability and Support Engineering staff covering rotating shifts during "
            "August Recharge Pause earn 1-for-1 recovery days off that must be used by November 30 of the same year.",
            s["body"],
        ),
        _callout(
            "<b>Observance Duty &amp; Recovery Credit:</b> Non-exempt hourly employees required to work during a fixed company "
            "observance receive 2.0x holiday premium pay in addition to regular observance pay. Exempt salaried engineers "
            "assigned to holiday incident rotation receive 1 full Recovery Day for every 3 or more hours of active incident duty, "
            "subject to manager verification within 45 calendar days.",
            s,
            bg=BG_LIGHT,
            border_col=NAVY,
        ),
    ]
    doc.build(story, onFirstPage=_footer, onLaterPages=_footer)


def build_distributed_work_charter(s: dict):
    doc = _make_doc("NexaCore_Distributed_Work_Charter.pdf")
    story = [
        _banner("Flex-First 2-3 & Distributed Work Charter", "NC-OPS-103", "Workplace Experience", s, NAVY),
        Spacer(1, 10),
        Paragraph("1. Flex-First 2-3 Model & Hub Days", s["h2"]),
        Paragraph(
            "NexaCore Technologies operates a Flex-First 2-3 hybrid schedule. Full-time employees assigned within 40 miles "
            "of a NexaCore hub must work on-site at least 2 days per week on mandatory Hub Days: Monday and Thursday. "
            "Tuesday, Wednesday, and Friday may be worked remotely from a safe, private workspace.",
            s["body"],
        ),
        Paragraph(
            "New hires become eligible for the Flex-First 2-3 schedule after completing their first 45 calendar days "
            "of onboarding. Fully distributed exceptions apply only when explicitly stated in the signed offer letter "
            "and approved by the VP of People Success.",
            s["body"],
        ),
        Paragraph("2. Work-From-Anywhere Sprint", s["h2"]),
        Paragraph(
            "Eligible employees in good standing may request up to 15 working days per calendar year to work remotely "
            "from another domestic or pre-approved international city as part of a Work-From-Anywhere Sprint. "
            "Requests require at least 10 business days of advance approval from the employee's VP, and core collaboration "
            "overlap must be maintained.",
            s["body"],
        ),
        PageBreak(),
        Paragraph("3. Connectivity Stipend & Home Workspace Grant", s["h2"]),
        Paragraph(
            "To maintain reliable remote connectivity and safe ergonomics, NexaCore reimburses qualifying remote expenses "
            "through Navan Expense with itemized receipts:",
            s["body"],
        ),
    ]
    rows = [
        [Paragraph("Allowance", s["cell_bold"]), Paragraph("Maximum Benefit", s["cell_bold"]), Paragraph("Frequency & Submission Rule", s["cell_bold"])],
        [Paragraph("Monthly Connectivity Stipend", s["cell"]), Paragraph("Up to $85 per month", s["cell"]), Paragraph("High-speed home internet; upload receipt by the 10th of the next month", s["cell"])],
        [Paragraph("Home Workspace Grant", s["cell"]), Paragraph("Up to $950 one-time", s["cell"]), Paragraph("Standing desk, external monitor, lighting, or accessories after start date", s["cell"])],
        [Paragraph("Ergonomic Seating Refresh", s["cell"]), Paragraph("Up to $350", s["cell"]), Paragraph("Eligible once every 4 years of continuous employment", s["cell"])],
    ]
    t = Table(rows, colWidths=[2.0 * inch, 1.5 * inch, 3.4 * inch])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG_LIGHT]),
        ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
        ("PADDING", (0, 0), (-1, -1), 6.5),
    ]))
    story += [
        t,
        Spacer(1, 8),
        _callout(
            "<b>Connectivity Stipend Guardrail:</b> Mobile phone bundles, streaming TV add-ons, and personal router "
            "financing plans are not reimbursed under the $85 monthly Connectivity Stipend. Claims submitted later than "
            "30 calendar days after the billing date may be declined.",
            s,
            bg=BG_WARN,
            border_col=AMBER_DARK,
            style_key="warn",
        ),
    ]
    doc.build(story, onFirstPage=_footer, onLaterPages=_footer)


def build_first_90_days_playbook(s: dict):
    doc = _make_doc("NexaCore_First_90_Days_Playbook.pdf")
    story = [
        _banner("New Hire Ramp Period & Onboarding Playbook", "NC-OPS-104", "Talent Enablement", s, TEAL),
        Spacer(1, 10),
        Paragraph("1. Pre-Boarding & Day-1 Readiness", s["h2_teal"]),
        Paragraph(
            "NexaCore Technologies starts preparing new hire accounts immediately after offer acceptance. "
            "Managed workstation provisioning and SSO access tickets are confirmed within 48 hours of offer signature. "
            "Equipment ships via tracked courier at least 5 business days before Day 1 for distributed hires.",
            s["body"],
        ),
        Paragraph("• <b>Buddy Program Pairing:</b> Every new associate is paired with a peer Mentorship Buddy on Day 1 for the first 60 calendar days.", s["bullet"]),
        Paragraph("• <b>Identity Verification:</b> Complete government ID verification inside WorkVerify no later than Day 3.", s["bullet"]),
        Paragraph("• <b>Initial Goal Map:</b> Draft 30/60/90 role milestones with your squad lead during Week 2.", s["bullet"]),
        Spacer(1, 6),
        Paragraph("2. Security Readiness Labs (Due Within 10 Calendar Days)", s["h2_teal"]),
        Paragraph(
            "All newly hired employees must complete three mandatory Security Readiness Labs inside NexaLearn within "
            "10 calendar days of their start date:",
            s["body"],
        ),
        Paragraph("• <b>Lab 1 — Phishing & Credential Defense (40 mins):</b> Covers hardware token usage, MFA fatigue, and phishing reporting.", s["bullet"]),
        Paragraph("• <b>Lab 2 — Customer Data Classification (50 mins):</b> Covers PII minimization, encryption, and incident escalation.", s["bullet"]),
        Paragraph("• <b>Lab 3 — Workplace Respect & Ethics (35 mins):</b> Covers harassment prevention, code of conduct, and whistleblowing channels.", s["bullet"]),
        PageBreak(),
        Paragraph("3. Overdue Training Escalation", s["h2_teal"]),
        Paragraph(
            "Failure to complete all three mandatory Security Readiness Labs within 15 calendar days of start triggers an "
            "automated escalation email to the department director and temporarily freezes discretionary expense cards and "
            "travel booking permissions until completion is recorded.",
            s["body"],
        ),
        Paragraph("4. 120-Day Ramp Period & Confirmation Review", s["h2_teal"]),
        Paragraph(
            "All regular full-time employees enter an initial 120-calendar-day Ramp Period (probationary evaluation window) "
            "starting on their hire date. Hiring leads conduct a structured midpoint check-in at Day 60 to review progress, "
            "blockers, and onboarding support.",
            s["body"],
        ),
        Paragraph(
            "A formal written Confirmation Review is completed by Day 112 of employment. Outcomes include full confirmation, "
            "a 30-day targeted coaching extension, or separation. During the 120-calendar-day Ramp Period, either party "
            "may end employment with 1 week (7 calendar days) of written notice.",
            s["body"],
        ),
        _callout(
            "<b>Ramp Milestone Summary:</b> Day 1 Buddy paired (60-day duration) -> Day 10 Security Readiness Labs due -> "
            "Day 15 overdue director escalation &amp; expense freeze -> Day 45 Flex-First 2-3 eligibility -> Day 60 midpoint check-in -> "
            "Day 112 formal Confirmation Review -> Day 120 Ramp Period concludes.",
            s,
        ),
    ]
    doc.build(story, onFirstPage=_footer, onLaterPages=_footer)


def build_device_security_standard(s: dict):
    doc = _make_doc("NexaCore_Device_And_Security_Standard.pdf")
    story = [
        _banner("Managed Workstations & Security Standard", "NC-SEC-201", "SecOps & IT Fleet", s, NAVY),
        Spacer(1, 10),
        Paragraph("1. Issued Hardware & Refresh Cycle", s["h2"]),
        Paragraph(
            "NexaCore Technologies issues one Managed Workstation (MacBook Pro or Lenovo ThinkPad) plus a USB-C docking station, "
            "charger, and FIDO2 Hardware Token for multi-factor authentication. Managed Workstations follow a 48-month (4-year) "
            "standard hardware refresh cycle. Employees requesting unapproved software installs must submit a ticket to IT Fleet; "
            "pirated or cracked utilities are strictly prohibited.",
            s["body"],
        ),
        Paragraph("2. Endpoint Security Controls", s["h2"]),
    ]
    sec_rows = [
        [Paragraph("Control", s["cell_bold"]), Paragraph("Mandatory Standard", s["cell_bold"])],
        [Paragraph("Screen Auto-Lock Timeout", s["cell"]), Paragraph("3 minutes of inactivity maximum on all laptops and mobile devices", s["cell"])],
        [Paragraph("Password Management", s["cell"]), Paragraph("Company-issued password manager mandatory; password reuse strictly prohibited", s["cell"])],
        [Paragraph("Personal Cloud Storage", s["cell"]), Paragraph("Uploading company files to personal Google Drive, Dropbox, or iCloud is strictly prohibited", s["cell"])],
        [Paragraph("Full-Disk Encryption & EDR", s["cell"]), Paragraph("Enabled automatically via MDM; tampering or disabling agents triggers SecOps review", s["cell"])],
    ]
    st = Table(sec_rows, colWidths=[2.3 * inch, 4.6 * inch])
    st.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG_LIGHT]),
        ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
        ("PADDING", (0, 0), (-1, -1), 6.5),
    ]))
    story += [
        st,
        PageBreak(),
        Paragraph("3. Lost, Stolen, or Damaged Equipment", s["h2"]),
        _callout(
            "<b>URGENT INCIDENT SLA:</b> Any lost or stolen Managed Workstation or Hardware Token must be reported to "
            "SecOps (#secops-urgent or security@nexacore.example) within <b>1 hour</b> of discovery so credentials and tokens "
            "can be revoked immediately. Theft events also require a filed police report uploaded within <b>12 hours</b>.",
            s,
            bg=BG_WARN,
            border_col=AMBER_DARK,
            style_key="warn",
        ),
        Spacer(1, 8),
        Paragraph(
            "For accidental physical damage (such as liquid spills or cracked screens), NexaCore waives repair fees for "
            "1 incident every 24 months. Any additional accidental damage incidents within the same 24-month window incur "
            "a 25% employee co-pay capped at $300 per incident.",
            s["body"],
        ),
        Paragraph("4. Return of Hardware Upon Offboarding", s["h2"]),
        Paragraph(
            "Upon resignation, termination, or contract completion, all company-issued hardware (Managed Workstation, charger, "
            "dock, monitor, Hardware Token, and office access pass) must be returned cleanly. Distributed employees receive "
            "a prepaid return box 7 business days prior to their final day and must hand off the shipment to the carrier "
            "within 5 business days following separation.",
            s["body"],
        ),
    ]
    doc.build(story, onFirstPage=_footer, onLaterPages=_footer)


def build_schedule_timekeeping(s: dict):
    doc = _make_doc("NexaCore_Schedule_And_Timekeeping.pdf")
    story = [
        _banner("Schedule, Attendance & Timekeeping FAQ", "NC-OPS-105", "People Success", s, TEAL),
        Spacer(1, 10),
        Paragraph("Q: What are NexaCore's standard hours and Core Collaboration Window?", s["faq_q"]),
        Paragraph(
            "Full-time staff work a standard 40-hour week across Monday through Friday. While individual start and finish "
            "times are flexible, all teams observe a mandatory Core Collaboration Window from 10:00 AM to 4:00 PM local time "
            "for live stand-ups, design reviews, and customer handoffs.",
            s["body"],
        ),
        Paragraph("Q: What is the Tardiness Buffer and when should I notify my lead?", s["faq_q"]),
        Paragraph(
            "NexaCore allows a 10-minute Tardiness Buffer past a scheduled shift start or stand-up commitment. "
            "If you expect to arrive more than 10 minutes late, you must message your squad lead in Slack at least "
            "45 minutes beforehand. Accumulating more than 4 unexcused tardies within a rolling 60-day window triggers "
            "a formal attendance coaching plan.",
            s["body"],
        ),
        Paragraph("Q: How do meal breaks and time tracking work?", s["faq_q"]),
        Paragraph(
            "Non-exempt hourly employees must log daily clock-in, meal break, and clock-out entries in ClockGrid. "
            "Any scheduled shift exceeding 5 hours requires an uninterrupted, unpaid 45-minute meal break taken before "
            "the 5th hour ends.",
            s["body"],
        ),
        PageBreak(),
        Paragraph("Q: How is overtime calculated and approved?", s["faq_q"]),
        Paragraph(
            "Non-exempt hourly employees earn 1.5x overtime pay for hours worked beyond 40 hours in a workweek or "
            "8 hours in a single workday. Written manager pre-approval is required for any overtime expected to exceed "
            "2 hours in a calendar week. Exempt salaried employees are not eligible for overtime pay.",
            s["body"],
        ),
        HRFlowable(width="100%", thickness=0.6, color=BORDER, spaceBefore=6, spaceAfter=6),
        Paragraph("Q: What counts as unreported absence or job abandonment?", s["faq_q"]),
        Paragraph(
            "Failing to report to work or notify your squad lead for 2 consecutive scheduled business days without "
            "documented emergency justification is classified as an unreported absence and may be treated as voluntary "
            "job abandonment following a documented People Success outreach attempt.",
            s["body"],
        ),
        Spacer(1, 8),
        _callout(
            "<b>Quick Attendance Reference:</b> Core Collaboration Window 10:00 AM–4:00 PM | Tardiness Buffer 10 minutes | "
            "Late notice 45 minutes prior | Coaching plan after &gt;4 unexcused tardies in 60 days | Unpaid meal break 45 minutes "
            "(&gt;5 hr shift) | Overtime 1.5x (&gt;40 hrs/wk or &gt;8 hrs/day; pre-approve &gt;2 hrs/wk) | Unreported absence: "
            "2 consecutive business days.",
            s,
        ),
    ]
    doc.build(story, onFirstPage=_footer, onLaterPages=_footer)


def main():
    s = _styles()
    build_time_away_guide(s)
    build_calendar_observances(s)
    build_distributed_work_charter(s)
    build_first_90_days_playbook(s)
    build_device_security_standard(s)
    build_schedule_timekeeping(s)
    files = sorted(OUT_DIR.glob("*.pdf"))
    print(f"Generated {len(files)} NexaCore PDFs in {OUT_DIR}:")
    for f in files:
        print(f"  - {f.name} ({f.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
