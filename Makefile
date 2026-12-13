.PHONY: pdf clean site
pdf:
	cd notes && latexmk -pdf -interaction=nonstopmode -halt-on-error main.tex
	cp notes/main.pdf docs/buchdahl-notes.pdf
clean:
	cd notes && latexmk -c
site:
	cd docs && python3 -m http.server 8000
