"""The exported brief as a document, not a wall of text.

Two renderers, both standard library only:

  pdf_bytes(doc)   a typeset PDF: title block, sections, requirement blocks,
                   page margins, and a running footer with the page number and
                   the baseline fingerprint.
  docx_bytes(doc)  a real .docx (OOXML in a zip) with named styles and a footer
                   that Word updates, not HTML renamed to .doc.

Both read the document `briefdoc.build()` already produced, so the screen, the
PDF, the Word file and the share link cannot drift apart.
"""
from __future__ import annotations

import io
import re
import zipfile
from typing import Any, Dict, List, Tuple
from xml.sax.saxutils import escape as xml_escape

# The palette the app already uses. One accent, one ink.
INK = (0.098, 0.169, 0.271)      # #192b45
INK_SOFT = (0.353, 0.404, 0.475)  # body grey
MUTED = (0.545, 0.596, 0.663)
ACCENT = (0.957, 0.467, 0.086)   # #f47716
RULE = (0.882, 0.855, 0.816)

A4 = (595.28, 841.89)
MARGIN_L = 56.0
MARGIN_R = 56.0
MARGIN_T = 64.0
MARGIN_B = 68.0
FOOTER_Y = 34.0


# ---------------------------------------------------------------------------
# Small shared helpers
# ---------------------------------------------------------------------------

def _txt(value: Any) -> str:
    """One line of clean text: collapsed spaces, no control characters."""
    text = str(value or "")
    text = text.replace("\u2019", "'").replace("\u2018", "'")
    text = text.replace("\u201c", '"').replace("\u201d", '"')
    text = text.replace("\u2013", "-").replace("\u2014", "-")
    text = text.replace("\u2026", "...").replace("\u00a0", " ")
    text = re.sub(r"\s+", " ", text).strip()
    return "".join(ch for ch in text if ch == "\t" or ord(ch) >= 32)


def _hours(item: Dict[str, Any]) -> str:
    effort = item.get("effort") or {}
    low, high = int(effort.get("low") or 0), int(effort.get("high") or 0)
    if not high:
        return "effort not estimated"
    if low == high:
        return "%d h" % high
    return "%d-%d h" % (low, high)


def _meta_line(item: Dict[str, Any]) -> str:
    parts = [str(item.get("id") or ""), str(item.get("status_label") or ""), str(item.get("category") or "")]
    parts.append(_hours(item))
    return "  ·  ".join(part for part in parts if part)


# ---------------------------------------------------------------------------
# PDF
# ---------------------------------------------------------------------------

# Helvetica advance widths (1/1000 em). Close enough to the real AFM for
# wrapping, with a safety factor applied so a line never crosses the margin.
_W = {
    " ": 278, "!": 278, '"': 355, "#": 556, "$": 556, "%": 889, "&": 667, "'": 191,
    "(": 333, ")": 333, "*": 389, "+": 584, ",": 278, "-": 333, ".": 278, "/": 278,
    "0": 556, "1": 556, "2": 556, "3": 556, "4": 556, "5": 556, "6": 556, "7": 556,
    "8": 556, "9": 556, ":": 278, ";": 278, "<": 584, "=": 584, ">": 584, "?": 556,
    "@": 1015, "A": 667, "B": 667, "C": 722, "D": 722, "E": 667, "F": 611, "G": 778,
    "H": 722, "I": 278, "J": 500, "K": 667, "L": 556, "M": 833, "N": 722, "O": 778,
    "P": 667, "Q": 778, "R": 722, "S": 667, "T": 611, "U": 722, "V": 667, "W": 944,
    "X": 667, "Y": 667, "Z": 611, "[": 278, "\\": 278, "]": 278, "^": 469, "_": 556,
    "`": 333, "a": 556, "b": 556, "c": 500, "d": 556, "e": 556, "f": 278, "g": 556,
    "h": 556, "i": 222, "j": 222, "k": 500, "l": 222, "m": 833, "n": 556, "o": 556,
    "p": 556, "q": 556, "r": 333, "s": 500, "t": 278, "u": 556, "v": 500, "w": 722,
    "x": 500, "y": 500, "z": 500, "{": 334, "|": 260, "}": 334, "~": 584,
}


def _width(text: str, size: float, bold: bool = False) -> float:
    total = sum(_W.get(ch, 556) for ch in text)
    return (total / 1000.0) * size * (1.04 if bold else 1.02)


def _wrap(text: str, size: float, width: float, bold: bool = False) -> List[str]:
    words = _txt(text).split(" ")
    lines: List[str] = []
    current = ""
    for word in words:
        if not word:
            continue
        candidate = word if not current else current + " " + word
        if _width(candidate, size, bold) <= width:
            current = candidate
            continue
        if current:
            lines.append(current)
        # A single word longer than the column is broken on the character grid.
        while _width(word, size, bold) > width and len(word) > 1:
            cut = len(word)
            while cut > 1 and _width(word[:cut], size, bold) > width:
                cut -= 1
            lines.append(word[:cut])
            word = word[cut:]
        current = word
    if current:
        lines.append(current)
    return lines or [""]


def _pdf_str(text: str) -> bytes:
    """A PDF literal string in WinAnsi, with the three specials escaped."""
    raw = text.encode("cp1252", "replace")
    out = raw.replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")
    return out


class _Pdf:
    def __init__(self) -> None:
        self.pages: List[List[str]] = []
        self.footer_note = "BriefReady  ·  Scope brief"
        self.ops: List[str] = []
        self.y = A4[1] - MARGIN_T

    # -- primitives ---------------------------------------------------------
    @property
    def width(self) -> float:
        return A4[0] - MARGIN_L - MARGIN_R

    def new_page(self) -> None:
        self.pages.append(self.ops)
        self.ops = []
        self.y = A4[1] - MARGIN_T

    def space(self, amount: float) -> None:
        self.y -= amount
        if self.y < MARGIN_B:
            self.new_page()

    def text(self, x: float, y: float, value: str, font: str, size: float,
             colour: Tuple[float, float, float] = INK) -> None:
        self.ops.append(
            "BT /%s %.2f Tf %.3f %.3f %.3f rg 1 0 0 1 %.2f %.2f Tm (%s) Tj ET"
            % (font, size, colour[0], colour[1], colour[2], x, y, _pdf_str(value).decode("latin-1"))
        )

    def rule(self, x1: float, y: float, x2: float, colour=RULE, weight: float = 0.6) -> None:
        self.ops.append(
            "%.3f %.3f %.3f RG %.2f w %.2f %.2f m %.2f %.2f l S"
            % (colour[0], colour[1], colour[2], weight, x1, y, x2, y)
        )

    def para(self, text: str, size: float = 10.5, leading: float = 15.0,
             colour=INK_SOFT, bold: bool = False, indent: float = 0.0,
             width: float = 0.0) -> None:
        font = "F2" if bold else "F1"
        column = (width or self.width) - indent
        for line in _wrap(text, size, column, bold):
            if self.y - leading < MARGIN_B:
                self.new_page()
            self.y -= leading
            self.text(MARGIN_L + indent, self.y, line, font, size, colour)

    def bullets(self, lines: List[str], size: float = 10.5, leading: float = 14.0,
                indent: float = 12.0) -> None:
        for line in lines:
            first = True
            for piece in _wrap(line, size, self.width - indent - 12):
                if self.y - leading < MARGIN_B:
                    self.new_page()
                self.y -= leading
                if first:
                    self.text(MARGIN_L + indent, self.y, "\u2022", "F1", size, ACCENT)
                    first = False
                self.text(MARGIN_L + indent + 12, self.y, piece, "F1", size, INK_SOFT)

    def keep(self, height: float) -> None:
        """Never start a block so low that its heading would be orphaned."""
        if self.y - height < MARGIN_B:
            self.new_page()

    # -- output -------------------------------------------------------------
    def to_bytes(self) -> bytes:
        self.pages.append(self.ops)
        total = len(self.pages)

        # Footers are written last: the page count is only known at the end.
        for index, ops in enumerate(self.pages, start=1):
            footer_left = self.footer_note
            footer_right = "Page %d of %d" % (index, total)
            self.ops = ops
            self.text(MARGIN_L, FOOTER_Y, footer_left, "F1", 7.5, MUTED)
            right = _width(footer_right, 7.5)
            self.text(A4[0] - MARGIN_R - right, FOOTER_Y, footer_right, "F1", 7.5, MUTED)
            self.rule(MARGIN_L, FOOTER_Y + 12, A4[0] - MARGIN_R)
            self.ops = []

        count = len(self.pages)
        catalog_id = 1
        pages_id = 2
        page_ids = [3 + i for i in range(count)]
        content_ids = [3 + count + i for i in range(count)]
        font_ids = (3 + 2 * count, 4 + 2 * count, 5 + 2 * count)

        bodies: Dict[int, bytes] = {}
        kids = " ".join("%d 0 R" % pid for pid in page_ids)
        bodies[pages_id] = ("<< /Type /Pages /Count %d /Kids [%s] >>" % (count, kids)).encode("latin-1")
        bodies[catalog_id] = ("<< /Type /Catalog /Pages %d 0 R >>" % pages_id).encode("latin-1")
        for index, ops in enumerate(self.pages):
            stream = "\n".join(ops).encode("latin-1")
            bodies[content_ids[index]] = (
                b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream"
            )
            bodies[page_ids[index]] = (
                "<< /Type /Page /Parent %d 0 R /MediaBox [0 0 %.2f %.2f] "
                "/Resources << /Font << /F1 %d 0 R /F2 %d 0 R /F3 %d 0 R >> >> /Contents %d 0 R >>"
                % (pages_id, A4[0], A4[1], font_ids[0], font_ids[1], font_ids[2], content_ids[index])
            ).encode("latin-1")
        bodies[font_ids[0]] = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
        bodies[font_ids[1]] = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"
        bodies[font_ids[2]] = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>"

        total_objects = 3 + 2 * count + 2
        out = io.BytesIO()
        out.write(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
        offsets: List[int] = [0] * (total_objects + 1)
        for object_id in range(1, total_objects + 1):
            offsets[object_id] = out.tell()
            out.write(("%d 0 obj\n" % object_id).encode("latin-1"))
            out.write(bodies[object_id])
            out.write(b"\nendobj\n")
        xref_at = out.tell()
        out.write(("xref\n0 %d\n" % (total_objects + 1)).encode("latin-1"))
        out.write(b"0000000000 65535 f \n")
        for object_id in range(1, total_objects + 1):
            out.write(("%010d 00000 n \n" % offsets[object_id]).encode("latin-1"))
        out.write(
            ("trailer\n<< /Size %d /Root %d 0 R >>\nstartxref\n%d\n%%%%EOF\n"
             % (total_objects + 1, catalog_id, xref_at)).encode("latin-1")
        )
        return out.getvalue()


def pdf_bytes(doc: Dict[str, Any]) -> bytes:
    """The full document, or the short client brief when that is the variant."""
    if doc.get("variant") == "short":
        return _pdf_short(doc)
    pdf = _Pdf()
    pdf.footer_note = "BriefReady  ·  Scope brief  ·  baseline %s" % (doc.get("fingerprint") or "-")
    summary = doc.get("summary") or {}
    counts = (doc.get("scope") or {}).get("counts") or {}

    # --- title block
    pdf.y -= 6
    pdf.text(MARGIN_L, pdf.y, "SCOPE BRIEF", "F2", 8.5, ACCENT)
    pdf.y -= 26
    for line in _wrap(doc.get("title") or "Scope brief", 21, pdf.width, True)[:3]:
        pdf.text(MARGIN_L, pdf.y, line, "F2", 21, INK)
        pdf.y -= 25

    meta_bits = ["Prepared %s" % (doc.get("prepared_at") or "")]
    if doc.get("prepared_for"):
        meta_bits.append("for %s" % doc["prepared_for"])
    meta_bits.append("Baseline %s" % (doc.get("fingerprint") or "-"))
    meta_bits.append("%d requirements" % int(summary.get("requirements") or 0))
    pdf.y -= 4
    pdf.text(MARGIN_L, pdf.y, "   ·   ".join(meta_bits), "F1", 8.5, MUTED)
    pdf.y -= 10
    pdf.rule(MARGIN_L, pdf.y, A4[0] - MARGIN_R, ACCENT, 1.4)

    # --- headline and standfirst
    pdf.y -= 22
    for line in _wrap(doc.get("headline") or "", 12, pdf.width, True):
        pdf.text(MARGIN_L, pdf.y, line, "F2", 12, INK)
        pdf.y -= 17
    pdf.space(4)
    pdf.para(
        "This is the scope we read from your brief. Requirements marked In the brief come from your own words. "
        "Anything under Not in the brief is a proposal: answer the question beside it and it becomes part of the "
        "plan, or strike it out.",
        size=10, leading=14.5, colour=INK_SOFT,
    )
    pdf.space(6)

    # --- at a glance
    glance = [
        "%d stated in the brief" % int(counts.get("confirmed") or 0),
        "%d need your answer" % int(counts.get("unclear") or 0),
        "%d not in the brief" % int(counts.get("missing") or 0),
        "%d-%d hours" % (int(summary.get("effort_low") or 0), int(summary.get("effort_high") or 0)),
        "%d dependency links" % int(summary.get("dependencies") or 0),
    ]
    pdf.space(10)
    pdf.rule(MARGIN_L, pdf.y, A4[0] - MARGIN_R)
    pdf.y -= 15
    pdf.text(MARGIN_L, pdf.y, "AT A GLANCE", "F2", 8, MUTED)
    pdf.y -= 13
    pdf.para("   ·   ".join(glance), size=9.5, leading=13, colour=INK_SOFT)

    # --- scope, group by group
    for group in (doc.get("scope") or {}).get("groups") or []:
        items = group.get("items") or []
        if not items:
            continue
        pdf.space(16)
        pdf.keep(90)
        pdf.rule(MARGIN_L, pdf.y, A4[0] - MARGIN_R, INK, 0.8)
        pdf.y -= 18
        pdf.text(MARGIN_L, pdf.y, (group.get("label") or "").upper(), "F2", 11, INK)
        count_text = "%d requirement%s" % (len(items), "" if len(items) == 1 else "s")
        pdf.text(A4[0] - MARGIN_R - _width(count_text, 8.5), pdf.y, count_text, "F1", 8.5, MUTED)
        pdf.y -= 6

        for item in items:
            pdf.space(14)
            pdf.keep(72)
            for line in _wrap(item.get("title") or "", 11.5, pdf.width, True):
                pdf.y -= 15
                pdf.text(MARGIN_L, pdf.y, line, "F2", 11.5, INK)
            pdf.y -= 11
            pdf.text(MARGIN_L, pdf.y, _meta_line(item), "F1", 8.2, MUTED)

            pdf.space(4)
            pdf.para(item.get("why") or "", size=10, leading=14, colour=INK_SOFT)

            if item.get("from_brief"):
                pdf.space(7)
                top = pdf.y - 6
                pdf.para('"%s"' % item["from_brief"], size=9.5, leading=13.5, colour=INK_SOFT, indent=16)
                pdf.ops.append(
                    "%.3f %.3f %.3f RG 1.6 w %.2f %.2f m %.2f %.2f l S"
                    % (ACCENT[0], ACCENT[1], ACCENT[2], MARGIN_L + 2, top, MARGIN_L + 2, pdf.y + 3)
                )

            if item.get("acceptance"):
                pdf.space(12)
                pdf.text(MARGIN_L, pdf.y - 4, "DONE WHEN", "F2", 8, MUTED)
                pdf.y -= 7
                pdf.bullets(item["acceptance"])

            notes = []
            if item.get("assumptions"):
                notes.append("Assumed: " + "; ".join(item["assumptions"]))
            if item.get("depends_on"):
                notes.append("Needs first: " + ", ".join(item["depends_on"]) + ".")
            for note in notes:
                pdf.space(3)
                pdf.para(note, size=9, leading=12.5, colour=MUTED)

    # --- questions
    questions = doc.get("questions") or []
    if questions:
        pdf.space(18)
        pdf.keep(90)
        pdf.rule(MARGIN_L, pdf.y, A4[0] - MARGIN_R, INK, 0.8)
        pdf.y -= 18
        pdf.text(MARGIN_L, pdf.y, "QUESTIONS TO ANSWER", "F2", 11, INK)
        pdf.text(MARGIN_L + _width("QUESTIONS TO ANSWER", 11, True) + 8, pdf.y,
                 "%d" % len(questions), "F1", 9, MUTED)
        pdf.y -= 4
        for question in questions:
            text = "%d.  %s" % (question.get("number") or 0, question.get("question") or "")
            if question.get("requirement"):
                text += "   (%s)" % question["requirement"]
            pdf.space(5)
            pdf.para(text, size=10, leading=14, colour=INK_SOFT, indent=14, width=pdf.width - 14)

    # --- risks
    risks = doc.get("risks") or []
    if risks:
        pdf.space(18)
        pdf.keep(90)
        pdf.rule(MARGIN_L, pdf.y, A4[0] - MARGIN_R, INK, 0.8)
        pdf.y -= 18
        pdf.text(MARGIN_L, pdf.y, "WHAT CAN GO WRONG", "F2", 11, INK)
        pdf.y -= 4
        for risk in risks:
            pdf.space(4)
            pdf.para("%s (%s)" % (risk.get("title") or "", risk.get("severity") or ""),
                     size=10, leading=13.5, colour=INK, bold=True)
            pdf.para(risk.get("reason") or "", size=9.5, leading=13, colour=INK_SOFT, indent=10)

    # --- diff
    diff = doc.get("diff") or {}
    rows = diff.get("rows") or []
    if rows:
        pdf.space(18)
        pdf.keep(90)
        pdf.rule(MARGIN_L, pdf.y, A4[0] - MARGIN_R, INK, 0.8)
        pdf.y -= 18
        pdf.text(MARGIN_L, pdf.y, "WHAT CHANGED, AGAINST %s" % str(diff.get("against") or "").upper(), "F2", 11, INK)
        pdf.y -= 4
        counts = diff.get("counts") or {}
        pdf.para(
            "%d from the brief, %d added, %d changed, %d removed."
            % (counts.get("from_brief", 0), counts.get("added", 0), counts.get("changed", 0), counts.get("removed", 0)),
            size=9.5, leading=13, colour=MUTED,
        )
        # Two columns, one row per change: what the earlier version said on the
        # left, what the plan says now on the right, the reason underneath. A
        # client reads across, not down.
        gutter = 14.0
        column = (A4[0] - MARGIN_L - MARGIN_R - gutter) / 2.0
        right_x = MARGIN_L + column + gutter
        pdf.y -= 16
        pdf.keep(30)
        pdf.text(MARGIN_L, pdf.y, "THE BRIEF AS RECEIVED", "F2", 8, MUTED)
        pdf.text(right_x, pdf.y, "THE UPDATED BRIEF", "F2", 8, MUTED)
        pdf.y -= 6
        for row in rows:
            before_text = str(row.get("before") or row.get("title") or "")
            after_text = str(row.get("after") or row.get("title") or "")
            reason = str(row.get("detail") or "")
            # A line that came from the brief needs no second copy of the same
            # sentence underneath it: the left column is the reason.
            if row.get("kind") == "from_brief" or reason == before_text or reason.startswith(before_text.rstrip(".")):
                reason = ""
            left_lines = _wrap(before_text, 9, column)
            right_lines = _wrap(after_text, 9, column)
            reason_lines = _wrap(reason, 8.5, column * 2 + gutter)
            height = max(len(left_lines), len(right_lines)) * 11.5 + len(reason_lines) * 10.5 + 16
            pdf.keep(height)
            pdf.rule(MARGIN_L, pdf.y - 1, A4[0] - MARGIN_R, RULE, 0.4)
            pdf.y -= 12
            start = pdf.y
            for index, line in enumerate(left_lines):
                pdf.text(MARGIN_L, start - index * 11.5, line, "F1", 9, MUTED)
            for index, line in enumerate(right_lines):
                pdf.text(right_x, start - index * 11.5, line, "F1", 9, INK)
            pdf.y = start - max(len(left_lines), len(right_lines)) * 11.5
            for line in reason_lines:
                pdf.y -= 10.5
                pdf.text(MARGIN_L, pdf.y, line, "F1", 8.5, INK_SOFT)
            pdf.y -= 6

    # --- effort
    pdf.space(18)
    pdf.keep(70)
    pdf.rule(MARGIN_L, pdf.y, A4[0] - MARGIN_R, INK, 0.8)
    pdf.y -= 18
    pdf.text(MARGIN_L, pdf.y, "EFFORT", "F2", 11, INK)
    pdf.y -= 4
    pdf.para(
        "%d to %d engineering hours, illustrative: a range built from work items, with shared work counted once."
        % (int(summary.get("effort_low") or 0), int(summary.get("effort_high") or 0)),
        size=10, leading=14, colour=INK_SOFT,
    )
    if doc.get("effort_note"):
        pdf.para(doc["effort_note"], size=9, leading=12.5, colour=MUTED)

    # --- closing line
    pdf.space(16)
    pdf.rule(MARGIN_L, pdf.y, A4[0] - MARGIN_R)
    pdf.y -= 13
    pdf.para("Baseline %s · generated by BriefReady from the brief and the engine's reading of it."
             % (doc.get("fingerprint") or "-"), size=8, leading=11, colour=MUTED)

    return pdf.to_bytes()


# ---------------------------------------------------------------------------
# DOCX
# ---------------------------------------------------------------------------

_NS = (
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
)


def _run(text: str, style: str = "", bold: bool = False, italic: bool = False,
         size: int = 0, colour: str = "", caps: bool = False) -> str:
    props = []
    if bold:
        props.append("<w:b/>")
    if italic:
        props.append("<w:i/>")
    if caps:
        props.append("<w:caps/>")
    if colour:
        props.append('<w:color w:val="%s"/>' % colour)
    if size:
        props.append('<w:sz w:val="%d"/><w:szCs w:val="%d"/>' % (size, size))
    rpr = "<w:rPr>%s</w:rPr>" % "".join(props) if props else ""
    return '<w:r>%s<w:t xml:space="preserve">%s</w:t></w:r>' % (rpr, xml_escape(text))


def _para(runs: str, style: str = "", space_before: int = 0, space_after: int = 120,
          indent: int = 0, border: bool = False, keep_next: bool = False,
          rule_below: str = "", rule_above: str = "") -> str:
    props = []
    if style:
        props.append('<w:pStyle w:val="%s"/>' % style)
    if keep_next:
        props.append("<w:keepNext/>")
    edges = []
    if border:
        edges.append('<w:left w:val="single" w:sz="18" w:space="8" w:color="F47716"/>')
    if rule_above:
        edges.append('<w:top w:val="single" w:sz="4" w:space="6" w:color="%s"/>' % rule_above)
    if rule_below:
        edges.append('<w:bottom w:val="single" w:sz="8" w:space="8" w:color="%s"/>' % rule_below)
    if edges:
        props.append("<w:pBdr>%s</w:pBdr>" % "".join(edges))
    props.append('<w:spacing w:before="%d" w:after="%d" w:line="276" w:lineRule="auto"/>' % (space_before, space_after))
    if indent:
        props.append('<w:ind w:left="%d"/>' % indent)
    return "<w:p><w:pPr>%s</w:pPr>%s</w:p>" % ("".join(props), runs)


def _docx_styles() -> str:
    def style(style_id: str, name: str, size: int, colour: str, bold: bool = False,
              before: int = 0, after: int = 120, keep: bool = False, caps: bool = False) -> str:
        # Word and LibreOffice both need the name at style level, outside pPr:
        # an unnamed style loses its paragraph properties when the file is read.
        runs = []
        if bold:
            runs.append("<w:b/>")
        if caps:
            runs.append("<w:caps/>")
        runs.append('<w:sz w:val="%d"/><w:szCs w:val="%d"/>' % (size, size))
        runs.append('<w:color w:val="%s"/>' % colour)
        para_props = ['<w:spacing w:before="%d" w:after="%d" w:line="276" w:lineRule="auto"/>' % (before, after)]
        if keep:
            para_props.append("<w:keepNext/>")
        return (
            '<w:style w:type="paragraph" w:styleId="%s">'
            '<w:name w:val="%s"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>'
            "<w:pPr>%s</w:pPr><w:rPr>%s</w:rPr>"
            "</w:style>"
        ) % (style_id, name, "".join(para_props), "".join(runs))

    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:styles %s>'
        "<w:docDefaults><w:rPrDefault><w:rPr>"
        '<w:rFonts w:ascii="Helvetica" w:hAnsi="Helvetica" w:cs="Helvetica"/>'
        '<w:sz w:val="21"/><w:szCs w:val="21"/><w:color w:val="455468"/>'
        "</w:rPr></w:rPrDefault>"
        '<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault>'
        "</w:docDefaults>"
        '%s%s%s%s%s%s%s%s'
        "</w:styles>"
    ) % (
        _NS,
        style("Title", "Title", 40, "192B45", bold=True, after=80, keep=True),
        style("Subtitle", "Subtitle", 18, "8B95A3", after=160),
        style("Heading1", "heading 1", 26, "192B45", bold=True, before=360, after=120, keep=True),
        style("Heading2", "heading 2", 22, "192B45", bold=True, before=260, after=80, keep=True),
        style("Heading3", "heading 3", 20, "192B45", bold=True, before=200, after=40, keep=True),
        style("Meta", "Meta", 16, "8B95A3", after=80),
        style("Quote", "Quote", 19, "455468", after=120),
        style("ListBullet", "List Bullet", 21, "455468", after=60),
    )


def _docx_footer(fingerprint: str) -> str:
    fp = xml_escape(fingerprint or "-")
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:ftr %s><w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="4" w:space="6" w:color="E1DAD0"/></w:pBdr>'
        '<w:spacing w:before="80" w:after="0"/></w:pPr>'
        "%s"
        '<w:r><w:rPr><w:sz w:val="14"/><w:color w:val="8B95A3"/></w:rPr><w:t xml:space="preserve">     Page </w:t></w:r>'
        '<w:fldSimple w:instr=" PAGE "><w:r><w:rPr><w:sz w:val="14"/><w:color w:val="8B95A3"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>'
        '<w:r><w:rPr><w:sz w:val="14"/><w:color w:val="8B95A3"/></w:rPr><w:t xml:space="preserve"> of </w:t></w:r>'
        '<w:fldSimple w:instr=" NUMPAGES "><w:r><w:rPr><w:sz w:val="14"/><w:color w:val="8B95A3"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>'
        "</w:p></w:ftr>"
    ) % (
        _NS,
        _run("BriefReady  ·  Scope brief  ·  baseline %s" % fp, size=14, colour="8B95A3"),
    )


def _docx_full_body(doc: Dict[str, Any]) -> List[str]:
    summary = doc.get("summary") or {}
    counts = (doc.get("scope") or {}).get("counts") or {}
    body: List[str] = []

    body.append(_para(_run("SCOPE BRIEF", bold=True, size=17, colour="F47716"), space_after=60))
    body.append(_para(_run(_txt(doc.get("title") or "Scope brief"), bold=True, size=40, colour="192B45"),
                      style="Title", space_after=80))
    meta = "Prepared %s" % (doc.get("prepared_at") or "")
    if doc.get("prepared_for"):
        meta += " for %s" % doc["prepared_for"]
    meta += "   ·   Baseline %s   ·   %d requirements" % (
        doc.get("fingerprint") or "-", int(summary.get("requirements") or 0))
    body.append(_para(_run(meta, size=16, colour="8B95A3"), space_after=200, rule_below="F47716"))
    body.append(_para(_run(doc.get("headline") or "", bold=True, size=22, colour="192B45"), space_after=120))
    body.append(_para(
        _run("This is the scope we read from your brief. Requirements marked In the brief come from your own words. "
             "Anything under Not in the brief is a proposal: answer the question beside it and it becomes part of "
             "the plan, or strike it out.", size=20),
        space_after=200))

    body.append(_para(_run("AT A GLANCE", bold=True, size=16, colour="8B95A3", caps=True), space_after=60))
    body.append(_para(_run(
        "%d stated in the brief   ·   %d need your answer   ·   %d not in the brief   ·   %d-%d hours   ·   %d links"
        % (int(counts.get("confirmed") or 0), int(counts.get("unclear") or 0), int(counts.get("missing") or 0),
           int(summary.get("effort_low") or 0), int(summary.get("effort_high") or 0),
           int(summary.get("dependencies") or 0)), size=19),
        space_after=240))

    for group in (doc.get("scope") or {}).get("groups") or []:
        items = group.get("items") or []
        if not items:
            continue
        body.append(_para(_run((group.get("label") or "").upper(), bold=True, size=24, colour="192B45"),
                          style="Heading1", space_before=320, space_after=120, keep_next=True,
                          rule_above="E1DAD0"))
        for item in items:
            body.append(_para(_run(_txt(item.get("title") or ""), bold=True, size=21, colour="192B45"),
                              style="Heading2", space_before=240, space_after=20, keep_next=True))
            body.append(_para(_run(_meta_line(item), size=16, colour="8B95A3"), style="Meta", space_after=80))
            body.append(_para(_run(_txt(item.get("why") or ""), size=20), space_after=100))
            if item.get("from_brief"):
                body.append(_para(_run('"%s"' % _txt(item["from_brief"]), italic=True, size=19),
                                  border=True, indent=240, space_after=120))
            if item.get("acceptance"):
                body.append(_para(_run("DONE WHEN", bold=True, size=15, colour="8B95A3", caps=True),
                                  space_before=60, space_after=40, keep_next=True))
                for line in item["acceptance"]:
                    body.append(_para(_run("•  " + _txt(line), size=19), indent=240, space_after=30))
            if item.get("assumptions"):
                body.append(_para(_run("Assumed: " + "; ".join(_txt(a) for a in item["assumptions"]),
                                       size=17, colour="8B95A3"), space_before=60, space_after=40))
            if item.get("depends_on"):
                body.append(_para(_run("Needs first: " + ", ".join(_txt(d) for d in item["depends_on"]) + ".",
                                       size=17, colour="8B95A3"), space_after=60))

    questions = doc.get("questions") or []
    if questions:
        body.append(_para(_run("QUESTIONS TO ANSWER", bold=True, size=24, colour="192B45"),
                          style="Heading1", space_before=320, space_after=120, keep_next=True,
                          rule_above="E1DAD0"))
        for question in questions:
            body.append(_para(
                _run("%d.  %s" % (question.get("number") or 0, _txt(question.get("question") or "")), size=20),
                indent=240, space_after=40))
            if question.get("requirement"):
                body.append(_para(_run("Requirement %s" % question["requirement"], size=15, colour="8B95A3"),
                                  indent=240, space_after=80))

    risks = doc.get("risks") or []
    if risks:
        body.append(_para(_run("WHAT CAN GO WRONG", bold=True, size=24, colour="192B45"),
                          style="Heading1", space_before=320, space_after=120, keep_next=True,
                          rule_above="E1DAD0"))
        for risk in risks:
            body.append(_para(_run("%s (%s)" % (_txt(risk.get("title") or ""), risk.get("severity") or ""),
                                   bold=True, size=20), space_after=20))
            body.append(_para(_run(_txt(risk.get("reason") or ""), size=19), indent=240, space_after=100))

    diff = doc.get("diff") or {}
    rows = diff.get("rows") or []
    if rows:
        body.append(_para(_run("WHAT CHANGED, AGAINST %s" % _txt(diff.get("against") or "").upper(),
                               bold=True, size=24, colour="192B45"),
                          style="Heading1", space_before=320, space_after=120, keep_next=True,
                          rule_above="E1DAD0"))
        dcounts = diff.get("counts") or {}
        body.append(_para(_run("%d from the brief, %d added, %d changed, %d removed."
                               % (dcounts.get("from_brief", 0), dcounts.get("added", 0),
                                  dcounts.get("changed", 0), dcounts.get("removed", 0)),
                               size=17, colour="8B95A3"), space_after=120))
        for row in rows:
            body.append(_para(_run("BEFORE  ", bold=True, size=15, colour="8B95A3"), space_after=10))
            body.append(_para(_run(_txt(row.get("before") or row.get("title") or ""), size=18),
                              indent=240, space_after=60))
            body.append(_para(_run("NOW  ", bold=True, size=15, colour="8B95A3"), space_after=10))
            body.append(_para(_run(_txt(row.get("after") or row.get("title") or ""), size=18),
                              indent=240, space_after=60))
            body.append(_para(_run(_txt(row.get("detail") or ""), size=17, colour="8B95A3"),
                              indent=240, space_after=120))

    body.append(_para(_run("EFFORT", bold=True, size=24, colour="192B45"),
                      style="Heading1", space_before=320, space_after=120, keep_next=True))
    body.append(_para(_run(
        "%d to %d engineering hours, illustrative: a range built from work items, with shared work counted once."
        % (int(summary.get("effort_low") or 0), int(summary.get("effort_high") or 0)), size=20), space_after=80))
    if doc.get("effort_note"):
        body.append(_para(_run(_txt(doc["effort_note"]), size=17, colour="8B95A3"), space_after=120))
    body.append(_para(_run("Baseline %s · generated by BriefReady from the brief and the engine's reading of it."
                           % (doc.get("fingerprint") or "-"), size=15, colour="8B95A3"),
                      space_before=240, space_after=0))

    return body


def docx_bytes(doc: Dict[str, Any]) -> bytes:
    body = _docx_short_body(doc) if doc.get("variant") == "short" else _docx_full_body(doc)

    sect = (
        "<w:sectPr>"
        '<w:footerReference w:type="default" r:id="rIdFooter1"/>'
        '<w:pgSz w:w="11906" w:h="16838"/>'
        '<w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="708" w:footer="708" w:gutter="0"/>'
        "</w:sectPr>"
    )
    document_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        "<w:document %s><w:body>%s%s</w:body></w:document>" % (_NS, "".join(body), sect)
    )

    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
        '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
        "</Types>"
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
        "</Relationships>"
    )
    document_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        '<Relationship Id="rIdFooter1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'
        "</Relationships>"
    )
    core = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
        'xmlns:dc="http://purl.org/dc/elements/1.1/">'
        "<dc:title>%s</dc:title><dc:creator>BriefReady</dc:creator>"
        "</cp:coreProperties>" % xml_escape(_txt(doc.get("title") or "Scope brief"))
    )

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", content_types)
        archive.writestr("_rels/.rels", rels)
        archive.writestr("word/document.xml", document_xml)
        archive.writestr("word/styles.xml", _docx_styles())
        archive.writestr("word/_rels/document.xml.rels", document_rels)
        archive.writestr("word/footer1.xml", _docx_footer(doc.get("fingerprint") or ""))
        archive.writestr("docProps/core.xml", core)
    return buffer.getvalue()


# ---------------------------------------------------------------------------
# The short client brief
# ---------------------------------------------------------------------------

def _short_hours(row: Dict[str, Any]) -> str:
    effort = row.get("hours") or {}
    low, high = int(effort.get("low") or 0), int(effort.get("high") or 0)
    if not high:
        return "not estimated"
    return "%d-%d h" % (low, high) if low != high else "%d h" % high


def _short_section(pdf: "_Pdf", label: str, right_text: str = "") -> None:
    """A section rule and its heading, kept with the first line under it."""
    pdf.space(15)
    pdf.keep(78)
    pdf.rule(MARGIN_L, pdf.y, A4[0] - MARGIN_R, INK, 0.8)
    pdf.y -= 16
    pdf.text(MARGIN_L, pdf.y, label.upper(), "F2", 10.5, INK)
    if right_text:
        right = _width(right_text, 8.2)
        pdf.text(A4[0] - MARGIN_R - right, pdf.y, right_text, "F1", 8.2, MUTED)
    pdf.y -= 5


def _pdf_short(doc: Dict[str, Any]) -> bytes:
    """One to two pages: what we will build, what we need, what can go wrong.

    The same document object as the full brief, laid out for a reader who will
    give it one page and a reply. Everything that did not fit says where it is.
    """
    pdf = _Pdf()
    pdf.footer_note = "BriefReady  ·  Client brief  ·  baseline %s" % (doc.get("fingerprint") or "-")

    pdf.y -= 4
    pdf.text(MARGIN_L, pdf.y, "CLIENT BRIEF", "F2", 8.5, ACCENT)
    pdf.y -= 25
    for line in _wrap(doc.get("title") or "Client brief", 20, pdf.width, True)[:2]:
        pdf.text(MARGIN_L, pdf.y, line, "F2", 20, INK)
        pdf.y -= 23

    meta_bits = ["Prepared %s" % (doc.get("prepared_at") or "")]
    if doc.get("prepared_for"):
        meta_bits.append("for %s" % doc["prepared_for"])
    meta_bits.append("Baseline %s" % (doc.get("fingerprint") or "-"))
    pdf.y -= 1
    pdf.text(MARGIN_L, pdf.y, "   ·   ".join(meta_bits), "F1", 8.5, MUTED)
    pdf.y -= 9
    pdf.rule(MARGIN_L, pdf.y, A4[0] - MARGIN_R, ACCENT, 1.4)

    pdf.y -= 20
    for line in _wrap(doc.get("headline") or "", 11.5, pdf.width, True):
        pdf.text(MARGIN_L, pdf.y, line, "F2", 11.5, INK)
        pdf.y -= 16
    if doc.get("lead"):
        pdf.space(1)
        pdf.para(doc["lead"], size=9.5, leading=13, colour=MUTED)

    rows = doc.get("build") or []
    if rows:
        _short_section(pdf, doc.get("build_label") or "What we will build", "%d" % len(rows))
        for row in rows:
            pdf.space(5)
            pdf.keep(38)
            hours = _short_hours(row)
            right = _width(hours, 8.2)
            for line in _wrap(row.get("title") or "", 10.5, pdf.width - right - 14, True):
                pdf.y -= 13.5
                pdf.text(MARGIN_L, pdf.y, line, "F2", 10.5, INK)
            pdf.text(A4[0] - MARGIN_R - right, pdf.y, hours, "F1", 8.2, MUTED)
            if row.get("done_when"):
                for line in _wrap("Done when %s" % row["done_when"], 9.3, pdf.width - 12):
                    pdf.y -= 11.7
                    pdf.text(MARGIN_L + 12, pdf.y, line, "F1", 9.3, INK_SOFT)
        if doc.get("build_note"):
            pdf.space(5)
            pdf.para(doc["build_note"], size=9, leading=12, colour=MUTED)

    questions = doc.get("questions") or []
    if questions:
        _short_section(pdf, "What we need from you",
                       "%d of %d" % (len(questions), int(doc.get("questions_total") or 0)))
        for question in questions:
            text = "%d.  %s" % (question.get("number") or 0, question.get("question") or "")
            pdf.space(4)
            pdf.para(text, size=9.6, leading=12.6, colour=INK_SOFT, indent=12, width=pdf.width - 12)
        if doc.get("more_questions"):
            pdf.space(2)
            pdf.para("%d more questions in the full brief." % doc["more_questions"],
                     size=8.6, leading=11, colour=MUTED, indent=12)

    risks = doc.get("risks") or []
    if risks:
        _short_section(pdf, "What can go wrong", "%d" % len(risks))
        pdf.bullets(["%s (%s): %s" % (risk.get("title") or "", risk.get("severity") or "",
                                       risk.get("reason") or "") for risk in risks],
                    size=9.3, leading=12.2, indent=4)

    effort = doc.get("effort") or {}
    _short_section(pdf, "Effort")
    pdf.para("%d to %d engineering hours, illustrative: a range built from work items, with shared work counted once."
             % (int(effort.get("low") or 0), int(effort.get("high") or 0)),
             size=9.6, leading=12.8, colour=INK_SOFT)
    if effort.get("note") and "illustrative" not in effort["note"].lower():
        pdf.para(effort["note"], size=8.8, leading=11.6, colour=MUTED)

    if doc.get("next"):
        pdf.space(12)
        pdf.rule(MARGIN_L, pdf.y, A4[0] - MARGIN_R)
        pdf.y -= 12
        pdf.para(doc["next"], size=9.3, leading=12.4, colour=INK, bold=True)
    pdf.space(6)
    pdf.para("Baseline %s · generated by BriefReady from the brief and the engine's reading of it."
             % (doc.get("fingerprint") or "-"), size=8, leading=11, colour=MUTED)

    return pdf.to_bytes()


def _docx_short_body(doc: Dict[str, Any]) -> List[str]:
    body: List[str] = []
    body.append(_para(_run("CLIENT BRIEF", bold=True, size=17, colour="F47716"), space_after=60))
    body.append(_para(_run(_txt(doc.get("title") or "Client brief"), bold=True, size=40, colour="192B45"),
                      style="Title", space_after=80))
    meta = "Prepared %s" % (doc.get("prepared_at") or "")
    if doc.get("prepared_for"):
        meta += " for %s" % doc["prepared_for"]
    meta += "   ·   Baseline %s" % (doc.get("fingerprint") or "-")
    body.append(_para(_run(meta, size=16, colour="8B95A3"), space_after=200, rule_below="F47716"))
    body.append(_para(_run(_txt(doc.get("headline") or ""), bold=True, size=22, colour="192B45"), space_after=80))
    if doc.get("lead"):
        body.append(_para(_run(_txt(doc["lead"]), size=19, colour="8B95A3"), space_after=200))

    rows = doc.get("build") or []
    if rows:
        body.append(_para(_run((doc.get("build_label") or "What we will build").upper(),
                               bold=True, size=24, colour="192B45"),
                          style="Heading1", space_before=280, space_after=100, keep_next=True,
                          rule_above="E1DAD0"))
        for row in rows:
            body.append(_para(_run("%s   ·   %s" % (_txt(row.get("title") or ""), _short_hours(row)),
                                   bold=True, size=20, colour="192B45"),
                              style="Heading3", space_before=160, space_after=20, keep_next=True))
            if row.get("done_when"):
                body.append(_para(_run("Done when %s" % _txt(row["done_when"]), size=18, colour="455468"),
                                  indent=200, space_after=60))
        if doc.get("build_note"):
            body.append(_para(_run(_txt(doc["build_note"]), size=17, colour="8B95A3"), space_after=80))

    questions = doc.get("questions") or []
    if questions:
        body.append(_para(_run("WHAT WE NEED FROM YOU", bold=True, size=24, colour="192B45"),
                          style="Heading1", space_before=280, space_after=100, keep_next=True,
                          rule_above="E1DAD0"))
        for question in questions:
            body.append(_para(_run("%d.  %s" % (question.get("number") or 0,
                                                _txt(question.get("question") or "")), size=19),
                              indent=200, space_after=40))
        if doc.get("more_questions"):
            body.append(_para(_run("%d more questions in the full brief." % doc["more_questions"],
                                   size=16, colour="8B95A3"), indent=200, space_after=80))

    risks = doc.get("risks") or []
    if risks:
        body.append(_para(_run("WHAT CAN GO WRONG", bold=True, size=24, colour="192B45"),
                          style="Heading1", space_before=280, space_after=100, keep_next=True,
                          rule_above="E1DAD0"))
        for risk in risks:
            body.append(_para(_run("%s (%s): %s" % (_txt(risk.get("title") or ""),
                                                    risk.get("severity") or "",
                                                    _txt(risk.get("reason") or "")), size=18),
                              indent=200, space_after=50))

    effort = doc.get("effort") or {}
    body.append(_para(_run("EFFORT", bold=True, size=24, colour="192B45"),
                      style="Heading1", space_before=280, space_after=100, keep_next=True))
    body.append(_para(_run(
        "%d to %d engineering hours, illustrative: a range built from work items, with shared work counted once."
        % (int(effort.get("low") or 0), int(effort.get("high") or 0)), size=19), space_after=60))
    if effort.get("note"):
        body.append(_para(_run(_txt(effort["note"]), size=17, colour="8B95A3"), space_after=100))
    if doc.get("next"):
        body.append(_para(_run(_txt(doc["next"]), bold=True, size=19, colour="192B45"),
                          space_before=200, space_after=60, rule_above="E1DAD0"))
    body.append(_para(_run("Baseline %s · generated by BriefReady from the brief and the engine's reading of it."
                           % (doc.get("fingerprint") or "-"), size=15, colour="8B95A3"),
                      space_before=160, space_after=0))
    return body


def page_count(doc: Dict[str, Any]) -> int:
    """How many A4 pages this document makes, so the app can say the real number."""
    return len(re.findall(rb"/Type\s*/Page[^s]", pdf_bytes(doc)))
