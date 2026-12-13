# Study notes on Buchdahl's *Twenty Lectures on Thermodynamics*

Personal study notes based on H. A. Buchdahl, *Twenty Lectures on Thermodynamics*
(Pergamon Press, 1975), in two forms:

- **A PDF** (`notes/main.pdf`, also `docs/buchdahl-notes.pdf`): one chapter per lecture,
  following the book's order and notation, with derivations worked step by step, original
  TikZ/pgfplots diagrams, summaries of Buchdahl's ancillary Notes, and every end-of-lecture
  problem paraphrased with a worked solution. Contents, equations, figures, Notes and
  lectures are hyperlinked, and there is an index.
- **An interactive website** (`docs/`, served by GitHub Pages): one page per lecture with
  interactive SVG diagrams (drag states, move sliders, run animations).

These notes are **not a copy of the book**. Explanations, derivations and diagrams are
written afresh. Only short formal statements (definitions, laws, principles) are quoted,
and each is marked as Buchdahl's with its lecture. Read the book for the full argument.

The notes were made from a poor-quality scan. Equations that were garbled in the scan were
rebuilt from the argument and re-derived; each such place is flagged in an orange box and
listed at the end of the PDF.

## Layout

```
notes/
  main.tex          front matter, notation, contents, back matter
  preamble.tex      packages, colours, boxes, macros, TikZ styles
  lectures/lecNN.tex  one file per lecture
docs/
  index.html        site home
  lectures/lecNN.html  one page per lecture
  assets/style.css, assets/common.js   shared style and helpers (no build step)
```

## Building

PDF (needs a TeX Live with tikz, pgfplots, tcolorbox, imakeidx, cleveref):

```
make pdf
```

Website, locally:

```
make site   # then open http://localhost:8000
```

Colour code in the PDF: gold boxes are quotations of Buchdahl's formal statements; blue
boxes are laws as he states them; green boxes are results in our own words; grey boxes
summarise his Notes; orange boxes flag reconstructed equations.
