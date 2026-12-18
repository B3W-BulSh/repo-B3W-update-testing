"""Shared Word layout for the GoBox deliverables (FPT University SWP391 FA25).

``DocBuilder`` wraps python-docx and offers the primitives every document of
the set uses: page setup, styles, cover, record of changes, table of contents,
footer, headings, body text, lists, tables, figure placeholders and a
deterministic save.
"""
from __future__ import annotations

import io
import re
import zipfile
from datetime import datetime
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Cm, Pt, RGBColor, Twips

from . import markdown as md

# ---- measured from the lecturer template (twips) -------------------------
PAGE_W, PAGE_H = 11906, 16838
MARGIN_TOP, MARGIN_RIGHT, MARGIN_BOTTOM, MARGIN_LEFT = 1132, 1416, 1440, 1440
HEADER_FOOTER = 708
TEXT_W = PAGE_W - MARGIN_LEFT - MARGIN_RIGHT  # 9050

BODY_FONT = "Times New Roman"
HEAD_FONT = "Arial"
CODE_FONT = "Consolas"
RED = "C00000"
BLUE = "1F4D78"
SHADE_RULES = "E7E6E6"
SHADE_TABLE = "FFE8E1"


# ---------------------------------------------------------------------------
# XML helpers
# ---------------------------------------------------------------------------
def _el(tag: str, **attrs) -> OxmlElement:
    e = OxmlElement(tag)
    for k, v in attrs.items():
        e.set(qn(k.replace("_", ":", 1)), str(v))
    return e


def _set_fonts(rpr_parent, name: str) -> None:
    """Set ascii/hAnsi/eastAsia/cs on an rFonts element, dropping theme fonts."""
    rf = rpr_parent.find(qn("w:rFonts"))
    if rf is None:
        rf = OxmlElement("w:rFonts")
        rpr_parent.insert(0, rf)
    for a in list(rf.attrib):
        del rf.attrib[a]
    for a in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
        rf.set(qn(a), name)


def _style_font(style, name, size, bold=False, italic=False, color="000000"):
    rpr = style.element.get_or_add_rPr()
    for ch in list(rpr):
        rpr.remove(ch)
    f = style.font
    f.name = name
    f.size = Pt(size)
    f.bold = bold
    f.italic = italic
    f.color.rgb = RGBColor.from_string(color)
    _set_fonts(style.element.rPr, name)


def _run_font(run, name, size=None):
    run.font.name = name
    if size:
        run.font.size = Pt(size)
    rpr = run._r.get_or_add_rPr()
    _set_fonts(rpr, name)


def _field(paragraph, instr: str, placeholder: str = "", fmt=None):
    """Append a complex field (begin / instr / separate / result / end)."""
    def r():
        run = paragraph.add_run()
        if fmt:
            fmt(run)
        return run
    r()._r.append(_el("w:fldChar", w_fldCharType="begin"))
    it = OxmlElement("w:instrText")
    it.set(qn("xml:space"), "preserve")
    it.text = f" {instr} "
    r()._r.append(it)
    r()._r.append(_el("w:fldChar", w_fldCharType="separate"))
    res = r()
    res.text = placeholder
    r()._r.append(_el("w:fldChar", w_fldCharType="end"))


# ---------------------------------------------------------------------------
# Builder
# ---------------------------------------------------------------------------
class DocBuilder:
    def __init__(self):
        self.doc = Document()
        self.fig_no = 0
        self.headings: list[tuple[int, str]] = []
        self.gaps: list[tuple[str, str]] = []  # (slot, source) with no source content
        self._setup_page()
        self._setup_styles()
        self._setup_numbering()

    # ------------------------------------------------------------- setup
    def _setup_page(self):
        s = self.doc.sections[0]
        s.page_width, s.page_height = Twips(PAGE_W), Twips(PAGE_H)
        s.top_margin, s.right_margin = Twips(MARGIN_TOP), Twips(MARGIN_RIGHT)
        s.bottom_margin, s.left_margin = Twips(MARGIN_BOTTOM), Twips(MARGIN_LEFT)
        s.header_distance = s.footer_distance = Twips(HEADER_FOOTER)

    def _setup_styles(self):
        st = self.doc.styles
        # document defaults: no theme fonts
        dd = st.element.find(qn("w:docDefaults"))
        if dd is not None:
            rpr = dd.find(qn("w:rPrDefault") + "/" + qn("w:rPr"))
            if rpr is not None:
                _set_fonts(rpr, BODY_FONT)
        normal = st["Normal"]
        _style_font(normal, BODY_FONT, 11)
        pf = normal.paragraph_format
        pf.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        pf.space_before, pf.space_after, pf.line_spacing = Pt(0), Pt(4), 1.15

        for name, size, color, before, after in (
            ("Heading 1", 16, RED, 14, 6), ("Heading 2", 13, "000000", 10, 4),
            ("Heading 3", 12, BLUE, 8, 3), ("Heading 4", 11, "000000", 6, 2)):
            h = st[name]
            _style_font(h, HEAD_FONT, size, bold=True, color=color)
            hp = h.paragraph_format
            hp.alignment = WD_ALIGN_PARAGRAPH.LEFT
            hp.space_before, hp.space_after = Pt(before), Pt(after)
            hp.line_spacing = 1.0
            hp.keep_with_next = True

        def para_style(name, size, align=None, after=0, line=1.05, bold=False,
                       italic=False, color="000000", font=BODY_FONT, keep_next=False):
            s = st.add_style(name, 1)
            s.base_style = normal
            _style_font(s, font, size, bold=bold, italic=italic, color=color)
            p = s.paragraph_format
            p.alignment = align if align is not None else WD_ALIGN_PARAGRAPH.LEFT
            p.space_before, p.space_after, p.line_spacing = Pt(0), Pt(after), line
            p.keep_with_next = keep_next
            return s

        para_style("GB Table Text", 10)
        para_style("GB Table Text Small", 9.5)
        para_style("GB List", 11, WD_ALIGN_PARAGRAPH.JUSTIFY, after=2, line=1.15)
        para_style("GB Label", 11, after=2, line=1.15, bold=True, keep_next=True)
        para_style("GB Caption", 10, WD_ALIGN_PARAGRAPH.CENTER, after=8, line=1.0, italic=True)
        para_style("GB Front Heading", 14, after=6, line=1.0, bold=True, color=RED,
                   font=HEAD_FONT, keep_next=True)
        for lvl in range(1, 5):
            s = para_style(f"GB TOC {lvl}", 11, after=0, line=1.0, bold=(lvl == 1))
            s.paragraph_format.left_indent = Twips(220 * (lvl - 1))

    def _setup_numbering(self):
        numbering = self.doc.part.numbering_part.element
        ids = [int(a.get(qn("w:abstractNumId"))) for a in numbering.findall(qn("w:abstractNum"))]
        self._abs_bullet = max(ids, default=0) + 1
        self._abs_decimal = self._abs_bullet + 1

        def lvl(i, fmt, text, left, hang):
            rpr = ('<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" '
                   'w:cs="Times New Roman" w:hint="default"/></w:rPr>' if fmt == "bullet" else "")
            return (f'<w:lvl w:ilvl="{i}"><w:start w:val="1"/><w:numFmt w:val="{fmt}"/>'
                    f'<w:lvlText w:val="{text}"/><w:lvlJc w:val="left"/>'
                    f'<w:pPr><w:ind w:left="{left}" w:hanging="{hang}"/></w:pPr>{rpr}</w:lvl>')

        def absnum(aid, levels):
            return parse_xml(f'<w:abstractNum {nsdecls("w")} w:abstractNumId="{aid}">'
                             f'<w:multiLevelType w:val="hybridMultilevel"/>{levels}</w:abstractNum>')

        bullet = absnum(self._abs_bullet, lvl(0, "bullet", "•", 567, 283)
                        + lvl(1, "bullet", "–", 1021, 283))
        decimal = absnum(self._abs_decimal, lvl(0, "decimal", "%1.", 567, 340)
                         + lvl(1, "lowerLetter", "%2)", 1021, 340))
        first_num = numbering.find(qn("w:num"))
        for a in (bullet, decimal):
            if first_num is not None:
                first_num.addprevious(a)
            else:
                numbering.append(a)
        self._bullet_num = self._new_num(self._abs_bullet, restart=False)

    def _new_num(self, abstract_id: int, restart: bool) -> int:
        numbering = self.doc.part.numbering_part.element
        ids = [int(n.get(qn("w:numId"))) for n in numbering.findall(qn("w:num"))]
        nid = max(ids, default=0) + 1
        ov = ""
        if restart:
            ov = "".join(f'<w:lvlOverride w:ilvl="{i}"><w:startOverride w:val="1"/></w:lvlOverride>'
                         for i in (0, 1))
        numbering.append(parse_xml(f'<w:num {nsdecls("w")} w:numId="{nid}">'
                                   f'<w:abstractNumId w:val="{abstract_id}"/>{ov}</w:num>'))
        return nid

    # ------------------------------------------------------- text helpers
    def runs(self, p, text: str, *, size=None, bold=False, italic=False, color=None):
        """Add inline markdown to paragraph ``p``."""
        for r in md.parse_inline(text):
            if r.br:
                p.add_run().add_break()
                continue
            run = p.add_run(md.clean_symbols(r.text))
            if r.code:
                _run_font(run, CODE_FONT, 10)
                run.bold = True if (r.bold or bold) else None
                continue
            if size:
                run.font.size = Pt(size)
            if r.bold or bold:
                run.bold = True
            if r.italic or italic:
                run.italic = True
            if color:
                run.font.color.rgb = RGBColor.from_string(color)
        return p

    def paragraph(self, text: str = "", style: str = "Normal", **kw):
        p = self.doc.add_paragraph(style=style)
        if text:
            self.runs(p, text, **kw)
        return p

    def label(self, text: str):
        return self.paragraph(text, "GB Label")

    def note(self, text: str):
        """Italic one-line note (used for slots without source content)."""
        return self.paragraph(text, italic=True)

    def not_covered(self, slot: str, source: str):
        self.gaps.append((slot, source))
        return self.note(f"Not covered in the current SRS; see {source}")

    def heading(self, level: int, text: str):
        text = md.clean_symbols(text).strip()
        self.headings.append((level, text))
        return self.doc.add_paragraph(text, style=f"Heading {level}")

    def page_break(self):
        p = self.doc.add_paragraph()
        p.add_run().add_break(WD_BREAK.PAGE)
        return p

    def spacer(self):
        p = self.doc.add_paragraph()
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.0
        _run_font(p.add_run(), BODY_FONT, 6)
        return p

    # ------------------------------------------------------------- lists
    def bullet_list(self, items, level=0):
        for it in items:
            text, children = (it.text, it.children) if hasattr(it, "text") else (it, [])
            p = self.doc.add_paragraph(style="GB List")
            self._num(p, level, self._bullet_num)
            self.runs(p, text)
            if children:
                self.bullet_list(children, level + 1)

    def numbered_list(self, items):
        nid = self._new_num(self._abs_decimal, restart=True)
        self._numbered(items, 0, nid)

    def _numbered(self, items, level, nid):
        for it in items:
            p = self.doc.add_paragraph(style="GB List")
            self._num(p, level, nid)
            self.runs(p, it.text)
            for ch in it.children:
                q = self.doc.add_paragraph(style="GB List")
                self._num(q, level + 1, nid)
                self.runs(q, ch.text)

    def _num(self, p, level, num_id):
        ppr = p._p.get_or_add_pPr()
        numpr = ppr.get_or_add_numPr()
        numpr.get_or_add_ilvl().val = level
        numpr.get_or_add_numId().val = num_id

    def list_block(self, block: md.ListBlock):
        if block.ordered:
            self.numbered_list(block.items)
        else:
            self.bullet_list(block.items)

    # ------------------------------------------------------------ tables
    def table(self, header, rows, *, widths=None, shade=SHADE_TABLE, small=False,
              aligns=None, spacer=True):
        """Pipe-table style table. Cells are inline markdown strings."""
        ncols = len(header)
        widths = widths or auto_widths(header, rows)
        t = self._make_table(len(rows) + 1, ncols, widths)
        style = "GB Table Text Small" if small else "GB Table Text"
        for ci, h in enumerate(header):
            self._cell(t.cell(0, ci), h, style, bold=True, shade=shade,
                       align=(aligns[ci] if aligns else None))
        for ri, row in enumerate(rows, start=1):
            for ci, val in enumerate(row):
                self._cell(t.cell(ri, ci), val, style, align=(aligns[ci] if aligns else None))
        self._row_props(t, header_rows=1)
        if spacer:
            self.spacer()
        return t

    def _make_table(self, nrows, ncols, widths, borders=None, vheight=None):
        t = self.doc.add_table(rows=nrows, cols=ncols)
        tbl = t._tbl
        pr = tbl.tblPr
        for ch in list(pr):
            pr.remove(ch)
        pr.append(_el("w:tblW", w_w=sum(widths), w_type="dxa"))
        pr.append(_el("w:tblInd", w_w=0, w_type="dxa"))
        b = OxmlElement("w:tblBorders")
        spec = borders or {k: ("single", 12 if k in ("top", "left", "bottom", "right") else 6, "000000")
                           for k in ("top", "left", "bottom", "right", "insideH", "insideV")}
        for k in ("top", "left", "bottom", "right", "insideH", "insideV"):
            v, sz, color = spec[k]
            b.append(_el(f"w:{k}", w_val=v, w_sz=sz, w_space=0, w_color=color))
        pr.append(b)
        pr.append(_el("w:tblLayout", w_type="fixed"))
        cm = OxmlElement("w:tblCellMar")
        for k, v in (("top", 40), ("left", 100), ("bottom", 40), ("right", 100)):
            cm.append(_el(f"w:{k}", w_w=v, w_type="dxa"))
        pr.append(cm)
        grid = tbl.tblGrid
        for gc, w in zip(grid.findall(qn("w:gridCol")), widths):
            gc.set(qn("w:w"), str(w))
        for row in t.rows:
            for ci, cell in enumerate(row.cells):
                cell.width = Twips(widths[ci])
                if vheight:
                    trpr = row._tr.get_or_add_trPr()
                    trpr.append(_el("w:trHeight", w_val=vheight, w_hRule="atLeast"))
        return t

    def _cell(self, cell, text, style, *, bold=False, italic=False, shade=None, align=None, size=None):
        tcpr = cell._tc.get_or_add_tcPr()
        if shade:
            tcpr.append(_el("w:shd", w_val="clear", w_color="auto", w_fill=shade))
        tcpr.append(_el("w:vAlign", w_val="center"))
        p = cell.paragraphs[0]
        p.style = self.doc.styles[style]
        if align and align != "left":
            p.alignment = {"center": WD_ALIGN_PARAGRAPH.CENTER, "right": WD_ALIGN_PARAGRAPH.RIGHT}[align]
        self.runs(p, text, bold=bold, italic=italic, size=size)

    def _row_props(self, t, header_rows=1):
        for i, row in enumerate(t.rows):
            trpr = row._tr.get_or_add_trPr()
            cs = _el("w:cantSplit")
            trpr.insert(0, cs)
            if i < header_rows:
                cs.addnext(_el("w:tblHeader"))

    # ----------------------------------------------------------- figures
    def figure(self, title: str, source: str):
        """Placeholder for a diagram that is not rendered yet, with caption."""
        self.fig_no += 1
        n = self.fig_no
        dash = {k: ("dashed", 6, "808080") for k in ("top", "left", "bottom", "right")}
        dash.update(insideH=("nil", 0, "auto"), insideV=("nil", 0, "auto"))
        t = self._make_table(1, 1, [TEXT_W], borders=dash, vheight=1700)
        self._cell(t.cell(0, 0), f"Figure {n}: {title}. Diagram pending; source: {source}",
                   "GB Table Text", italic=True, align="center")
        self._row_props(t, header_rows=1)
        self.paragraph(f"Figure {n}. {title}", "GB Caption")
        return n

    # ------------------------------------------------------------- cover
    def cover(self, logo: Path, project: str, doc_title: str, place_line: str):
        p = self.doc.add_paragraph(style="Normal")
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.add_run().add_picture(str(logo), width=Cm(7.0))
        for _ in range(7):
            self.doc.add_paragraph(style="Normal")
        for text, size in ((project, 28), (doc_title, 22)):
            p = self.doc.add_paragraph(style="Normal")
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r = p.add_run(text)
            _run_font(r, HEAD_FONT, size)
            r.bold = True
            r.font.color.rgb = RGBColor.from_string(RED)
        for _ in range(9):
            p = self.doc.add_paragraph(style="Normal")
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p = self.doc.add_paragraph(style="Normal")
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        _run_font(p.add_run(place_line), BODY_FONT, 14)
        self.page_break()

    def front_heading(self, text: str):
        return self.paragraph(text, "GB Front Heading")

    # --------------------------------------------------------- TOC, footer
    def toc_anchor(self):
        """Mark where the TOC goes; ``finish_toc`` fills it once headings are known."""
        self.front_heading("Table of Contents")
        self._toc_anchor = self.doc.add_paragraph(style="GB TOC 1")
        self.page_break()

    def finish_toc(self, levels: str = "1-4"):
        anchor = self._toc_anchor
        entries = [(lvl, txt) for lvl, txt in self.headings if lvl <= 4]
        instr = f'TOC \\o "{levels}" \\h \\z \\u'
        paras = []
        for lvl, txt in entries:
            p = self.doc.add_paragraph(style=f"GB TOC {lvl}")
            p.add_run(txt)
            paras.append(p)
        first, last = paras[0], paras[-1]
        # field begin/instr/separate go in front of the first entry text
        begin = first.runs[0]._r
        for e in (_el("w:fldChar", w_fldCharType="begin"),):
            r = OxmlElement("w:r")
            r.append(e)
            begin.addprevious(r)
        r = OxmlElement("w:r")
        it = OxmlElement("w:instrText")
        it.set(qn("xml:space"), "preserve")
        it.text = f" {instr} "
        r.append(it)
        begin.addprevious(r)
        r = OxmlElement("w:r")
        r.append(_el("w:fldChar", w_fldCharType="separate"))
        begin.addprevious(r)
        end = OxmlElement("w:r")
        end.append(_el("w:fldChar", w_fldCharType="end"))
        last._p.append(end)
        for p in paras:
            anchor._p.addprevious(p._p)
        anchor._p.getparent().remove(anchor._p)
        settings = self.doc.settings.element
        upd = _el("w:updateFields", w_val="true")
        for tag in ("hdrShapeDefaults", "footnotePr", "endnotePr", "compat", "docVars", "rsids"):
            succ = settings.find(qn(f"w:{tag}"))
            if succ is not None:
                succ.addprevious(upd)
                break
        else:
            settings.append(upd)

    def footer_page_number(self):
        f = self.doc.sections[0].footer
        f.is_linked_to_previous = False
        p = f.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        fmt = lambda run: _run_font(run, BODY_FONT, 11)
        _field(p, "PAGE", "1", fmt)
        run = p.add_run(" | Page")
        _run_font(run, BODY_FONT, 11)

    # ------------------------------------------------------------- output
    def set_properties(self, title: str, when: datetime, author: str = "GoBox team", subject: str = ""):
        cp = self.doc.core_properties
        cp.author = author
        cp.last_modified_by = author
        cp.title = title
        cp.subject = subject
        cp.comments = ""
        cp.keywords = ""
        cp.category = ""
        cp.created = when
        cp.modified = when
        cp.revision = 1

    def save(self, path: Path):
        buf = io.BytesIO()
        self.doc.save(buf)
        write_deterministic_zip(buf.getvalue(), Path(path))

    # ---------------------------------------------------- markdown blocks
    def blocks(self, blocks, *, small=False, shade=SHADE_TABLE, table_opts=None):
        """Render parsed markdown blocks. Headings and code blocks are skipped
        (the caller decides how to treat them)."""
        for i, b in enumerate(blocks):
            nxt = blocks[i + 1] if i + 1 < len(blocks) else None
            if isinstance(b, md.Paragraph):
                text = b.text
                if isinstance(nxt, md.Code) and text.rstrip().endswith(":"):
                    text = text.rstrip()[:-1] + "."
                self.paragraph(text)
            elif isinstance(b, md.ListBlock):
                self.list_block(b)
            elif isinstance(b, md.Table):
                opts = dict(small=small, shade=shade)
                if table_opts:
                    opts.update(table_opts(b) or {})
                self.table(b.header, b.rows, aligns=b.aligns, **opts)
            elif isinstance(b, md.Quote):
                p = self.paragraph(b.text)
                p.paragraph_format.left_indent = Cm(0.6)


# ---------------------------------------------------------------------------
def auto_widths(header, rows, total: int = TEXT_W, minimum: int = 900) -> list[int]:
    """Column widths (twips) from content length, summing exactly to ``total``."""
    n = len(header)
    scores = []
    for c in range(n):
        lens = [len(md.plain_text(header[c]))] + [len(md.plain_text(r[c])) for r in rows]
        avg = sum(lens) / len(lens)
        longest_word = max((len(w) for r in [header[c]] + [r[c] for r in rows]
                            for w in md.plain_text(r).split()), default=4)
        score = 0.6 * min(avg, 90) + 0.4 * min(max(lens), 140)
        scores.append(max(score, min(longest_word, 24) * 1.1, 6))
    tot = sum(scores)
    widths = [max(minimum, int(total * s / tot)) for s in scores]
    # fix rounding / minimum overflow so widths sum to total
    diff = total - sum(widths)
    widths[widths.index(max(widths))] += diff
    return widths


def write_deterministic_zip(data: bytes, path: Path) -> None:
    """Rewrite a .docx so equal content gives equal bytes."""
    src = zipfile.ZipFile(io.BytesIO(data))
    names = sorted(src.namelist(), key=lambda n: (
        0 if n == "[Content_Types].xml" else 1 if n == "_rels/.rels" else 2, n))
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as out:
        for name in names:
            zi = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.create_system = 0
            zi.external_attr = 0o644 << 16
            out.writestr(zi, src.read(name), compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)
