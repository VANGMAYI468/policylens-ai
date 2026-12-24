"""Generate six realistic multi-page TechNova Solutions policy PDFs."""

from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


POLICIES_DIR = Path(__file__).resolve().parent.parent / "data" / "policies"


def _build_styles():
    base = getSampleStyleSheet()
    return {
        "brand": ParagraphStyle(
            "Brand",
            parent=base["Normal"],
            fontSize=9,
            textColor=colors.HexColor("#1E40AF"),
            spaceAfter=4,
            fontName="Helvetica-Bold",
        ),
        "title": ParagraphStyle(
            "DocTitle",
            parent=base["Title"],
            fontSize=20,
            leading=24,
            textColor=colors.HexColor("#0F172A"),
            spaceAfter=8,
            alignment=0,
        ),
        "meta": ParagraphStyle(
            "Meta",
            parent=base["Normal"],
            fontSize=9.5,
            leading=13,
            textColor=colors.HexColor("#475569"),
            spaceAfter=14,
        ),
        "h2": ParagraphStyle(
            "Heading2Custom",
            parent=base["Heading2"],
            fontSize=13,
            leading=17,
            textColor=colors.HexColor("#1E3A8A"),
            spaceBefore=12,
            spaceAfter=6,
            fontName="Helvetica-Bold",
        ),
        "body": ParagraphStyle(
            "BodyCustom",
            parent=base["Normal"],
            fontSize=10.5,
            leading=15,
            textColor=colors.HexColor("#1E293B"),
            spaceAfter=8,
        ),
        "bullet": ParagraphStyle(
            "BulletCustom",
            parent=base["Normal"],
            fontSize=10.5,
            leading=15,
            leftIndent=16,
            textColor=colors.HexColor("#1E293B"),
            spaceAfter=5,
        ),
    }


def _styled_table(rows: list[list[str]], col_widths: list[float]) -> Table:
    table = Table(rows, colWidths=col_widths)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A8A")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9.5),
                ("LEADING", (0, 0), (-1, -1), 13),
                ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#F8FAFC")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    return table


def _render_pdf(filename: str, elements_fn) -> Path:
    POLICIES_DIR.mkdir(parents=True, exist_ok=True)
    output_path = POLICIES_DIR / filename
    doc = SimpleDocTemplate(
        str(output_path),
        pagesize=LETTER,
        leftMargin=0.8 * inch,
        rightMargin=0.8 * inch,
        topMargin=0.75 * inch,
        bottomMargin=0.75 * inch,
        title=filename.replace(".pdf", "").replace("_", " "),
        author="TechNova Solutions People Operations",
    )
    styles = _build_styles()
    story = elements_fn(styles)
    doc.build(story)
    return output_path


def _leave_policy(s):
    return [
        Paragraph("TECHNOVA SOLUTIONS INC. • CORPORATE POLICY MANUAL", s["brand"]),
        Paragraph("Employee Leave & Time-Off Policy", s["title"]),
        Paragraph(
            "Policy ID: TN-HR-001 | Effective Date: January 1, 2026 | Owner: People Operations | Applies To: All Full-Time Employees",
            s["meta"],
        ),
        Paragraph("1. Purpose and Scope", s["h2"]),
        Paragraph(
            "TechNova Solutions encourages employees to take planned rest, care for personal health, and support family milestones without compromising operational continuity. This policy governs all paid and unpaid leave entitlements for regular full-time employees. Part-time staff and fixed-term contractors accrue pro-rated paid time off as specified in their employment agreements.",
            s["body"],
        ),
        Paragraph("2. Annual Leave Entitlement Summary", s["h2"]),
        _styled_table(
            [
                ["Leave Category", "Annual Entitlement", "Carry-Forward Rule", "Advance Notice"],
                ["Earned / Annual Leave", "20 working days", "Up to 8 days to next year", "10 business days for >= 3 days"],
                ["Sick & Wellness Leave", "10 working days", "No carry-forward", "Same day before 10:00 AM"],
                ["Casual / Personal Leave", "6 working days", "No carry-forward", "At least 24 hours when possible"],
                ["Paid Parental Leave", "16 weeks (primary) / 8 weeks (secondary)", "Must use within 12 months", "30 calendar days"],
                ["Bereavement Leave", "5 working days per event", "N/A", "Immediate manager notice"],
            ],
            [1.6 * inch, 1.8 * inch, 1.7 * inch, 1.7 * inch],
        ),
        Spacer(1, 10),
        Paragraph("3. Earned Leave Accrual, Carry-Forward, and Encashment", s["h2"]),
        Paragraph(
            "Earned Leave accrues monthly at a rate of 1.67 days per completed month of service. Newly hired employees may begin utilizing accrued Earned Leave after completing their initial 30 calendar days of employment, unless an exception is approved by their Department Head. At the end of each calendar year on December 31, employees may carry forward a maximum of 8 unused Earned Leave days into the following year. Any unused Earned Leave balance exceeding 8 days expires automatically unless statutory local labor law requires payout. Upon voluntary resignation or separation in good standing, accrued and unused Earned Leave up to a cap of 15 days is encashed in the final payroll settlement based on base daily salary.",
            s["body"],
        ),
        PageBreak(),
        Paragraph("4. Sick Leave and Medical Documentation", s["h2"]),
        Paragraph(
            "Sick Leave covers personal illness, medical appointments, recovery from surgery, and mental health rest days. Employees who fall ill must notify their reporting manager and update their status in the Workday HR portal before 10:00 AM local time on the first day of absence. For absences lasting 3 or more consecutive business days, employees must upload a licensed physician's fitness-to-return or medical certificate in the HR portal within 48 hours of returning to work. Unused Sick Leave does not carry over and is not eligible for cash payout upon separation.",
            s["body"],
        ),
        Paragraph("5. Parental, Adoption, and Bereavement Leave", s["h2"]),
        Paragraph(
            "TechNova Solutions provides 16 weeks of 100% paid Parental Leave for primary caregivers and 8 weeks of 100% paid Parental Leave for secondary caregivers following the birth, adoption, or foster placement of a child. Employees must have completed at least 6 months of continuous full-time service prior to the leave start date to receive full company-funded top-up pay. Parental leave may be taken in one continuous block or split into two blocks within 12 months of the qualifying event, subject to a written schedule submitted to People Operations at least 30 days ahead.",
            s["body"],
        ),
        Paragraph(
            "Bereavement Leave provides up to 5 consecutive paid working days following the passing of an immediate family member (spouse, domestic partner, parent, child, sibling, grandparent, or parent-in-law). Additional unpaid compassionate leave of up to 10 days may be granted upon request.",
            s["body"],
        ),
        Paragraph("6. Leave Request & Approval Workflow", s["h2"]),
        Paragraph("• Step 1: Check team calendar coverage and confirm handover backup for critical deliverables.", s["bullet"]),
        Paragraph("• Step 2: Submit the leave request in Workday HR Portal under Time Off > Request Absence.", s["bullet"]),
        Paragraph("• Step 3: Direct manager reviews and approves or suggests alternate dates within 2 business days.", s["bullet"]),
        Paragraph("• Step 4: Leave exceeding 10 consecutive working days requires secondary sign-off from the Department VP.", s["bullet"]),
        Paragraph(
            "Unapproved absences or failure to notify a manager for 3 consecutive scheduled workdays without emergency justification will be treated as job abandonment under the Attendance Policy (TN-HR-006).",
            s["body"],
        ),
    ]


def _holiday_policy(s):
    return [
        Paragraph("TECHNOVA SOLUTIONS INC. • CORPORATE POLICY MANUAL", s["brand"]),
        Paragraph("Company Holiday & Floating Holiday Policy", s["title"]),
        Paragraph(
            "Policy ID: TN-HR-002 | Effective Date: January 1, 2026 | Owner: People Operations | Applies To: All Employees",
            s["meta"],
        ),
        Paragraph("1. Overview", s["h2"]),
        Paragraph(
            "TechNova Solutions observes 10 designated paid company holidays and provides 2 flexible Floating Holidays each calendar year. Our holiday calendar balances national observances with individual cultural, religious, and personal celebrations.",
            s["body"],
        ),
        Paragraph("2. Official 2026 Company Holiday Calendar", s["h2"]),
        _styled_table(
            [
                ["Holiday Name", "2026 Observed Date", "Day of Week", "Holiday Type"],
                ["New Year's Day", "January 1, 2026", "Thursday", "Fixed Company Holiday"],
                ["Martin Luther King Jr. Day", "January 19, 2026", "Monday", "Fixed Company Holiday"],
                ["Presidents' Day", "February 16, 2026", "Monday", "Fixed Company Holiday"],
                ["Memorial Day", "May 25, 2026", "Monday", "Fixed Company Holiday"],
                ["Juneteenth National Independence Day", "June 19, 2026", "Friday", "Fixed Company Holiday"],
                ["Independence Day (Observed)", "July 3, 2026", "Friday", "Fixed (Saturday Observed Friday)"],
                ["Labor Day", "September 7, 2026", "Monday", "Fixed Company Holiday"],
                ["Thanksgiving Day", "November 26, 2026", "Thursday", "Fixed Company Holiday"],
                ["Day After Thanksgiving", "November 27, 2026", "Friday", "Fixed Company Holiday"],
                ["Christmas Day", "December 25, 2026", "Friday", "Fixed Company Holiday"],
            ],
            [2.3 * inch, 1.5 * inch, 1.1 * inch, 1.9 * inch],
        ),
        Spacer(1, 10),
        Paragraph("3. Weekend Holiday Observance Rule", s["h2"]),
        Paragraph(
            "Whenever a fixed company holiday falls on a Saturday, TechNova Solutions observes the holiday on the preceding Friday. Whenever a fixed company holiday falls on a Sunday, TechNova Solutions observes the holiday on the following Monday. For example, because July 4, 2026 falls on a Saturday, offices will be closed on Friday, July 3, 2026.",
            s["body"],
        ),
        PageBreak(),
        Paragraph("4. Floating Holidays (2 Days Per Year)", s["h2"]),
        Paragraph(
            "In addition to the 10 fixed holidays, every regular full-time employee receives 2 paid Floating Holidays per calendar year. Floating Holidays may be used for cultural festivals, religious observances (such as Diwali, Eid, Lunar New Year, or Yom Kippur), birthdays, or personal milestones.",
            s["body"],
        ),
        Paragraph("• Employees hired on or before June 30 receive both (2) Floating Holidays in their joining year.", s["bullet"]),
        Paragraph("• Employees hired between July 1 and October 31 receive one (1) Floating Holiday in their joining year.", s["bullet"]),
        Paragraph("• Employees hired on or after November 1 become eligible for Floating Holidays on January 1 of the next year.", s["bullet"]),
        Paragraph("• Floating Holidays must be requested at least 5 business days in advance and expire on December 31 with no carry-forward or cash payout.", s["bullet"]),
        Paragraph("5. Year-End Winter Wellness Shutdown", s["h2"]),
        Paragraph(
            "TechNova Solutions observes a discretionary Winter Wellness Week from December 26 through December 31 for non-operational teams. Essential Cloud Reliability and Customer Support teams operating on a rotating skeleton schedule during Winter Wellness Week receive 1-for-1 compensatory days off usable until March 31 of the following year.",
            s["body"],
        ),
        Paragraph("6. Holiday Work & Compensatory Time Off", s["h2"]),
        Paragraph(
            "Non-exempt hourly employees required to work on an official company holiday receive 1.5x holiday premium pay in addition to regular holiday pay, or may elect equivalent compensatory time off where permitted by law. Exempt salaried staff scheduled for on-call incident coverage on a company holiday receive 1 full Compensatory Off day for every 4 or more hours of active incident response, subject to manager approval within 30 days.",
            s["body"],
        ),
    ]


def _wfh_policy(s):
    return [
        Paragraph("TECHNOVA SOLUTIONS INC. • CORPORATE POLICY MANUAL", s["brand"]),
        Paragraph("Work From Home (WFH) & Hybrid Work Policy", s["title"]),
        Paragraph(
            "Policy ID: TN-HR-003 | Effective Date: February 1, 2026 | Owner: People & Workplace Ops | Applies To: All Corporate & Engineering Staff",
            s["meta"],
        ),
        Paragraph("1. Hybrid Work Model (3-2 Schedule)", s["h2"]),
        Paragraph(
            "TechNova Solutions operates on a structured Hybrid 3-2 model designed to balance deep individual focus with in-person collaboration. Eligible employees work on-site at their assigned TechNova office at least 3 days per week (Tuesday, Wednesday, and Thursday are designated core in-office anchor days) and may work from home up to 2 days per week (typically Monday and Friday).",
            s["body"],
        ),
        Paragraph("2. Eligibility and Fully Remote Exceptions", s["h2"]),
        Paragraph(
            "All full-time employees in good performance standing are eligible for the Hybrid 3-2 schedule after completing their first 30 days of onboarding. Fully remote roles are granted only when explicitly stated in the employment offer letter or approved in writing by the Department VP and Chief People Officer based on specialized talent or geographic needs. Employees on an active Performance Improvement Plan (PIP) may be required to work on-site 5 days per week for closer coaching.",
            s["body"],
        ),
        Paragraph("3. Core Collaboration Hours & Availability", s["h2"]),
        Paragraph(
            "While working from home, employees must remain reachable on Slack, Microsoft Teams, and email during TechNova's Core Collaboration Hours of 10:00 AM to 4:00 PM in their team's primary time zone. Cameras are expected to be turned on during external client calls, sprint retrospectives, and team 1:1 meetings unless bandwidth issues occur. Employees must maintain a quiet, distraction-free workspace free from background noise during scheduled meetings.",
            s["body"],
        ),
        PageBreak(),
        Paragraph("4. Home Office Stipend & Internet Reimbursement", s["h2"]),
        _styled_table(
            [
                ["Benefit Item", "Amount / Limit", "Frequency", "Reimbursement Process"],
                ["Home Office Ergonomics Stipend", "Up to $600 USD", "One-time upon completing 30 days", "Submit receipts in Expensify under WFH-ERG"],
                ["High-Speed Internet Reimbursement", "Up to $65 USD / month", "Monthly", "Submit monthly ISP bill in Expensify"],
                ["Ergonomic Chair Refresh", "Up to $350 USD", "Every 3 years", "Pre-approved by Workplace Ops"],
            ],
            [2.0 * inch, 1.4 * inch, 1.5 * inch, 1.9 * inch],
        ),
        Spacer(1, 10),
        Paragraph("5. Information Security & Workspace Safety While Remote", s["h2"]),
        Paragraph("• Employees must connect exclusively through the TechNova WireGuard VPN when accessing internal repositories, staging environments, or HR/finance dashboards.", s["bullet"]),
        Paragraph("• Public, unencrypted Wi-Fi networks (such as cafes or airports) must never be used without an active company VPN connection.", s["bullet"]),
        Paragraph("• Company laptops must automatically lock after 5 minutes of inactivity and must never be shared with family members or roommates.", s["bullet"]),
        Paragraph("• Sensitive customer data or confidential financial documents must not be printed at home.", s["bullet"]),
        Paragraph("6. Temporary Work From Anywhere (Up to 20 Business Days)", s["h2"]),
        Paragraph(
            "Full-time employees who have completed 6 months of tenure may apply to work remotely from a different domestic city or approved international country for up to 20 business days per calendar year ('Work From Anywhere'). Requests must be submitted in Workday at least 14 calendar days in advance for tax, export-control, and data-residency review. Working from sanctioned regions or unapproved countries without Legal clearance is strictly prohibited.",
            s["body"],
        ),
    ]


def _onboarding_policy(s):
    return [
        Paragraph("TECHNOVA SOLUTIONS INC. • CORPORATE POLICY MANUAL", s["brand"]),
        Paragraph("New Hire Onboarding & Probation Policy", s["title"]),
        Paragraph(
            "Policy ID: TN-HR-004 | Effective Date: January 15, 2026 | Owner: Talent & People Operations | Applies To: All New Hires & Hiring Managers",
            s["meta"],
        ),
        Paragraph("1. Purpose", s["h2"]),
        Paragraph(
            "TechNova Solutions' onboarding program ensures every new employee feels welcomed, equipped, and aligned with our engineering, product, and compliance standards within their first 90 days. A structured onboarding experience accelerates productivity and clarifies performance expectations from Day 1.",
            s["body"],
        ),
        Paragraph("2. Four-Phase Onboarding Timeline", s["h2"]),
        _styled_table(
            [
                ["Phase", "Timeframe", "Key Milestones & Owners"],
                ["Phase 1: Pre-Boarding", "Offer Sign to Day -1", "Background verification, IT laptop shipment, Workday profile & Okta SSO provisioning (Talent Ops & IT)."],
                ["Phase 2: Week 1 Orientation", "Days 1 to 5", "Company welcome session, security briefing, payroll/benefits enrollment, 1:1 with manager, and Buddy pairing."],
                ["Phase 3: Role Immersion", "Days 6 to 30", "Codebase/domain walkthroughs, shadowing customer or sprint ceremonies, and completion of mandatory compliance courses."],
                ["Phase 4: 30-60-90 Execution", "Days 31 to 90", "Delivery of first scoped project milestone, 45-day check-in, and formal 90-day probation confirmation review."],
            ],
            [1.6 * inch, 1.3 * inch, 3.9 * inch],
        ),
        Spacer(1, 10),
        Paragraph("3. Onboarding Buddy Program", s["h2"]),
        Paragraph(
            "Every new hire is paired with a peer Onboarding Buddy from an adjacent or same team for their first 60 days. The Onboarding Buddy is not the new hire's evaluator; instead, the Buddy serves as an informal cultural guide who answers everyday workflow questions, introduces key cross-functional stakeholders, and checks in twice per week during the first month.",
            s["body"],
        ),
        PageBreak(),
        Paragraph("4. Mandatory Compliance Training (Due Within 14 Days)", s["h2"]),
        Paragraph(
            "All new employees must complete four mandatory modules inside TechNova Learning Hub within 14 calendar days of their start date:",
            s["body"],
        ),
        Paragraph("• Information Security & Phishing Awareness (45 mins) — covers password hygiene, VPN rules, and incident reporting.", s["bullet"]),
        Paragraph("• Code of Conduct & Anti-Harassment Training (60 mins) — covers respectful workplace standards and reporting channels.", s["bullet"]),
        Paragraph("• Data Privacy & SOC 2 / GDPR Fundamentals (30 mins) — mandatory for handling customer or employee data.", s["bullet"]),
        Paragraph("• Workplace Health, Safety & Ergonomics (20 mins) — covers office evacuation and home workstation posture.", s["bullet"]),
        Paragraph(
            "Failure to complete mandatory training within 21 days triggers an automated escalation to the employee's manager and pauses eligibility for discretionary travel or equipment upgrades.",
            s["body"],
        ),
        Paragraph("5. 90-Day Probationary Period & Confirmation Review", s["h2"]),
        Paragraph(
            "All regular full-time hires undergo an initial 90-calendar-day onboarding and evaluation period. Hiring managers conduct an informal milestone check-in at Day 45 and a formal written Probation Review by Day 85. Based on role readiness, collaboration, and goal progress, the manager recommends one of three outcomes: (a) Confirmation as regular permanent staff, (b) Probation extension of 30 days with a written coaching plan, or (c) Separation prior to confirmation. Notice period during the 90-day probation period is 2 weeks (14 calendar days) for either party.",
            s["body"],
        ),
    ]


def _it_equipment_policy(s):
    return [
        Paragraph("TECHNOVA SOLUTIONS INC. • CORPORATE POLICY MANUAL", s["brand"]),
        Paragraph("IT Equipment, Asset Security & Acceptable Use Policy", s["title"]),
        Paragraph(
            "Policy ID: TN-IT-005 | Effective Date: January 1, 2026 | Owner: Enterprise IT & InfoSec | Applies To: All Employees & Contractors",
            s["meta"],
        ),
        Paragraph("1. Standard Hardware Allocation", s["h2"]),
        Paragraph(
            "TechNova Solutions provides company-owned computing hardware to every full-time employee so work can be performed securely and efficiently. Standard hardware packages are assigned by job family and shipped prior to Day 1:",
            s["body"],
        ),
        _styled_table(
            [
                ["Role Track", "Primary Laptop", "Included Accessories", "Refresh Cycle"],
                ["Engineering & Data Science", "16-inch MacBook Pro (32 GB RAM, 1 TB SSD) or Linux ThinkPad", "USB-C dock, 27-inch 4K monitor, YubiKey 5C", "Every 36 months"],
                ["Product, Design & Ops", "14-inch MacBook Pro (16 GB RAM, 512 GB SSD)", "USB-C hub, wireless keyboard/mouse, YubiKey", "Every 36 months"],
                ["Sales & Business Staff", "14-inch MacBook Air or Dell Latitude (16 GB RAM)", "Noise-canceling headset, YubiKey 5C", "Every 42 months"],
            ],
            [1.6 * inch, 2.0 * inch, 1.9 * inch, 1.3 * inch],
        ),
        Spacer(1, 10),
        Paragraph("2. Security Controls & Software Installation", s["h2"]),
        Paragraph(
            "All company laptops are enrolled in Mobile Device Management (Jamf Pro for macOS / Intune for Windows) with full-disk encryption (FileVault or BitLocker), endpoint detection (CrowdStrike Falcon), and automatic OS security patching enabled. Employees may install approved productivity and developer tools from the TechNova Self-Service Software Catalog. Installing cracked software, peer-to-peer torrent clients, crypto-miners, or unapproved browser extensions is strictly prohibited. Local administrator privileges are granted only to verified Engineering roles via just-in-time elevation.",
            s["body"],
        ),
        PageBreak(),
        Paragraph("3. Lost, Stolen, or Damaged Equipment", s["h2"]),
        Paragraph(
            "If a company laptop, phone, or hardware security key (YubiKey) is lost or stolen, the employee must notify Enterprise IT & InfoSec within 2 hours of discovery by emailing security-incident@technova.example or calling the 24/7 IT Security Hotline. Rapid reporting allows IT to remotely lock and wipe the device and revoke active SSO/VPN tokens. For theft during travel, a local police report must be filed within 24 hours and uploaded to the IT Service Desk ticket.",
            s["body"],
        ),
        Paragraph(
            "Accidental hardware damage (such as liquid spills or cracked screens) is repaired or replaced by TechNova IT at no cost to the employee for the first incident; repeated negligence within a 12-month window may require department head review.",
            s["body"],
        ),
        Paragraph("4. Prohibited Uses & Monitoring Disclosure", s["h2"]),
        Paragraph(
            "Company equipment is intended primarily for TechNova business. Limited, incidental personal use (such as checking personal email or banking during breaks) is permitted provided it does not consume significant bandwidth, violate company ethics, or expose devices to malware. TechNova Solutions reserves the right to audit, inspect, or remotely wipe any company-owned asset at any time without prior notice.",
            s["body"],
        ),
        Paragraph("5. Return of Equipment Upon Separation", s["h2"]),
        Paragraph(
            "Upon resignation, termination, or completion of a contract, employees must return all company-issued hardware (laptop, charger, monitor, docks, YubiKey, and office access badge) on or before their final working day. Remote employees receive a prepaid, insured FedEx return kit 5 business days before their last day and must ship equipment within 3 business days of separation. Failure to return company assets within 14 days may result in recovery action or deduction where permitted by law.",
            s["body"],
        ),
    ]


def _attendance_policy(s):
    return [
        Paragraph("TECHNOVA SOLUTIONS INC. • CORPORATE POLICY MANUAL", s["brand"]),
        Paragraph("Employee Attendance, Work Hours & Punctuality Policy", s["title"]),
        Paragraph(
            "Policy ID: TN-HR-006 | Effective Date: February 1, 2026 | Owner: People Operations | Applies To: All Regular Employees",
            s["meta"],
        ),
        Paragraph("1. Standard Workweek & Flexible Window", s["h2"]),
        Paragraph(
            "TechNova Solutions' standard full-time workweek is 40 hours across Monday through Friday (8 working hours per day, excluding a 30-to-60-minute meal break). To accommodate varied commutes and personal routines, corporate staff follow a Flexible Start Window between 8:00 AM and 10:00 AM, completing an 8-hour workday between 4:30 PM and 6:30 PM. Regardless of start time, all employees must be active and available during Core Collaboration Hours (10:00 AM to 4:00 PM local team time).",
            s["body"],
        ),
        Paragraph("2. Time Tracking & Badge Check-In", s["h2"]),
        Paragraph(
            "Non-exempt hourly employees must accurately record daily clock-in, meal break, and clock-out times in the Workday Time Tracking portal every day and submit timesheets by Friday at 5:00 PM. Exempt salaried employees do not punch an hourly clock, but are expected to swipe their building access badge on designated hybrid office days and log planned absences or sick days promptly in Workday.",
            s["body"],
        ),
        Paragraph("3. Grace Period, Late Arrivals, and Early Departures", s["h2"]),
        Paragraph(
            "TechNova provides a 15-minute grace period for unexpected transit delays or minor morning issues when an employee has a scheduled 9:00 AM shift or mandatory morning stand-up. If an employee anticipates arriving more than 15 minutes late or needs to depart early for an urgent appointment, they must notify their manager via Slack or Teams at least 30 minutes beforehand. More than 3 unexcused late arrivals exceeding 15 minutes within a rolling 30-day calendar period will trigger an informal manager coaching check-in; continued patterns may result in formal written corrective action.",
            s["body"],
        ),
        PageBreak(),
        Paragraph("4. Unplanned Absences & No-Call / No-Show", s["h2"]),
        Paragraph(
            "When an employee cannot work due to sudden illness or family emergency, they must notify their direct manager before 10:00 AM on the day of absence (or at least 2 hours prior to shift start for Customer Support & Operations shifts). Texting a teammate alone without notifying the reporting manager does not satisfy notification requirements.",
            s["body"],
        ),
        Paragraph(
            "An absence without prior approval or same-day notification is classified as a 'No-Call / No-Show'. Three (3) consecutive business days of No-Call / No-Show without documented emergency incapacity will be considered voluntary job abandonment and may result in immediate termination of employment.",
            s["body"],
        ),
        Paragraph("5. Overtime & Compensatory Time Off", s["h2"]),
        _styled_table(
            [
                ["Employee Classification", "Overtime / Extra Hours Policy", "Pre-Approval Requirement"],
                ["Non-Exempt (Hourly)", "Paid 1.5x regular hourly rate for hours > 40/week (or per state law)", "Written manager approval required BEFORE working overtime"],
                ["Exempt (Salaried)", "No hourly overtime pay; eligible for Comp-Off for pre-approved weekend/holiday deployments >= 4 hours", "Manager approval required before weekend deployment"],
            ],
            [1.6 * inch, 3.0 * inch, 2.2 * inch],
        ),
        Spacer(1, 10),
        Paragraph("6. Severe Weather & Emergency Office Closures", s["h2"]),
        Paragraph(
            "If severe weather, natural disaster, or utility failure forces a TechNova office closure, Workplace Operations will notify employees via Slack #announcements and SMS alert by 6:30 AM. Employees who are able to work safely from home are expected to transition to remote work; employees unable to work due to local power or safety emergencies will receive paid Emergency Closure Leave without deduction from Earned Leave.",
            s["body"],
        ),
    ]


def generate_all_policies() -> list[Path]:
    """Generate all six TechNova Solutions company policy PDFs."""
    specs = [
        ("TechNova_Leave_Policy.pdf", _leave_policy),
        ("TechNova_Holiday_Policy.pdf", _holiday_policy),
        ("TechNova_Work_From_Home_Policy.pdf", _wfh_policy),
        ("TechNova_Onboarding_Policy.pdf", _onboarding_policy),
        ("TechNova_IT_Equipment_Policy.pdf", _it_equipment_policy),
        ("TechNova_Attendance_Policy.pdf", _attendance_policy),
    ]
    created: list[Path] = []
    for filename, builder in specs:
        path = _render_pdf(filename, builder)
        created.append(path)
    return created


if __name__ == "__main__":
    paths = generate_all_policies()
    for p in paths:
        print(f"Generated: {p} ({p.stat().st_size} bytes)")
