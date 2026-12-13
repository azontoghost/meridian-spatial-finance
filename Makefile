# Meridian Spatial Finance — Polyglot Reproducibility Makefile
PYTHON ?= python
RSCRIPT ?= "C:/Program Files/R/R-4.5.2/bin/x64/Rscript.exe"
STATA ?= "C:/Program Files/Stata17/StataMP-64.exe"
QUARTO ?= "C:/Program Files/RStudio/resources/app/bin/quarto/bin/quarto.exe"
XELATEX ?= xelatex.exe

.PHONY: all stage1 stage2 stage3 stage4 figures monitor test paper web sidecar clean

all: stage1 stage2 stage3 stage4 figures monitor test paper web

stage1:
	$(PYTHON) pipeline/python/01_assets.py --mode auto

stage2: stage1
	$(PYTHON) pipeline/python/02_satellite.py --mode auto

stage3: stage2
	$(PYTHON) -c "import pandas as pd; pd.read_parquet('data/assets_owners.parquet').to_csv('data/_r_assets.csv', index=False); pd.read_parquet('data/asset_shocks_daily.parquet').to_csv('data/_r_shocks.csv', index=False); pd.read_parquet('data/market_returns_daily.parquet').to_csv('data/_r_market.csv', index=False)"
	$(RSCRIPT) --vanilla pipeline/r/03_spatial_agg.R
	$(PYTHON) -c "import pandas as pd; pd.read_csv('data/firm_panel_weekly.csv').to_parquet('data/firm_panel_weekly.parquet', index=False)"

stage4: stage3
	$(STATA) /e do pipeline/stata/04_econometrics.do

figures: stage4
	$(PYTHON) pipeline/python/05_generate_figures.py

monitor: stage2
	$(PYTHON) pipeline/python/06_daily_monitor.py --mode auto

test:
	pytest -v tests/test_pipeline_integrity.py

paper: figures
	$(QUARTO) render paper/pnas_manuscript.qmd --to html
	$(QUARTO) render paper/pnas_manuscript.qmd --to latex
	$(QUARTO) render paper/pnas_si_appendix.qmd --to html
	$(QUARTO) render paper/pnas_si_appendix.qmd --to latex
	$(QUARTO) render paper/pnas_seminar_slides.qmd --to revealjs
	cd paper && $(XELATEX) -interaction=nonstopmode pnas_manuscript.tex && $(XELATEX) -interaction=nonstopmode pnas_manuscript.tex
	cd paper && $(XELATEX) -interaction=nonstopmode pnas_si_appendix.tex && $(XELATEX) -interaction=nonstopmode pnas_si_appendix.tex

web: figures monitor
	npm run lint
	npm run build

sidecar:
	$(PYTHON) pipeline/server.py

clean:
	rm -f data/*.parquet data/*.csv output/figures/*.png output/figures/*.pdf output/tables/*
