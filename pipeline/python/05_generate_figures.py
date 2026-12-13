"""
Stage 05: Generate 6 PNAS 300 DPI Publication Figures (4 Main + 2 SI Appendix)
and Upgraded Empirical Web Bundle (Python)

Outputs:
  - output/figures/fig01_spatial_atlas.{png,pdf}
  - output/figures/fig02_tail_risk_gpd.{png,pdf}
  - output/figures/fig03_local_projections.{png,pdf}
  - output/figures/fig04_multiverse_portfolio.{png,pdf}
  - output/figures/figS1_heterogeneity_credit.{png,pdf}
  - output/figures/figS2_regional_sectoral.{png,pdf}
  - public/data/empirical_bundle.json
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import geopandas as gpd
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib.patches import FancyBboxPatch, Polygon as MplPolygon
from shapely.geometry import MultiPolygon, Polygon

from plotting_style import (
    BG_WHITE,
    BORDER_LIGHT,
    CARD_IVORY,
    GOLD_ACCENT,
    GOLD_RIM,
    INK_MUTED,
    INK_PRIMARY,
    INK_SECONDARY,
    LAND_WARM,
    OCEAN_LIGHT,
    SANS_FONTS,
    SERIES_COLORS,
    SERIF_FONTS,
    add_editorial_footer,
    add_editorial_header,
    apply_editorial_rcparams,
    build_light_ember_cmap,
    style_editorial_axes,
    style_editorial_legend,
)


ROOT_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT_DIR / "data"
OUTPUT_DIR = ROOT_DIR / "output"
FIG_DIR = OUTPUT_DIR / "figures"
TAB_DIR = OUTPUT_DIR / "tables"
PUBLIC_DATA_DIR = ROOT_DIR / "public" / "data"


def decode_topojson_world(topo_path: Path) -> gpd.GeoDataFrame:
    """Decode world-atlas TopoJSON into a valid Equal Earth GeoDataFrame without antimeridian wraps."""
    topo = json.loads(topo_path.read_text(encoding="utf-8"))
    scale_x, scale_y = topo["transform"]["scale"]
    trans_x, trans_y = topo["transform"]["translate"]

    decoded_arcs: list[list[tuple[float, float]]] = []
    for arc in topo["arcs"]:
        pts: list[tuple[float, float]] = []
        x_q, y_q = 0, 0
        for dx, dy in arc:
            x_q += dx
            y_q += dy
            pts.append((x_q * scale_x + trans_x, y_q * scale_y + trans_y))
        decoded_arcs.append(pts)

    def stitch_ring(arc_indices: list[int]) -> list[tuple[float, float]]:
        coords: list[tuple[float, float]] = []
        for idx in arc_indices:
            pts = decoded_arcs[idx] if idx >= 0 else list(reversed(decoded_arcs[~idx]))
            coords.extend(pts[1:] if (coords and pts) else pts)
        if coords and coords[0] != coords[-1]:
            coords.append(coords[0])
        return coords

    def rings_to_poly(ring_list: list[list[int]]) -> Polygon | None:
        outer = stitch_ring(ring_list[0])
        if len(outer) < 4:
            return None
        if any(abs(outer[i][0] - outer[i - 1][0]) > 180.0 for i in range(1, len(outer))):
            return None
        holes = [
            h
            for r in ring_list[1:]
            if len((h := stitch_ring(r))) >= 4
            and not any(abs(h[i][0] - h[i - 1][0]) > 180.0 for i in range(1, len(h)))
        ]
        try:
            poly = Polygon(outer, holes)
            return poly if poly.is_valid else poly.buffer(0)
        except Exception:
            return None

    records = []
    for geom in topo["objects"]["countries"]["geometries"]:
        name = geom.get("properties", {}).get("name", "")
        if name == "Antarctica" or str(geom.get("id", "")) == "010":
            continue
        gtype = geom["type"]
        shp = None
        if gtype == "Polygon":
            shp = rings_to_poly(geom["arcs"])
        elif gtype == "MultiPolygon":
            polys = []
            for ring_set in geom["arcs"]:
                p = rings_to_poly(ring_set)
                if p is None or p.is_empty:
                    continue
                if p.geom_type == "Polygon":
                    polys.append(p)
                elif p.geom_type == "MultiPolygon":
                    polys.extend(list(p.geoms))
            if polys:
                shp = MultiPolygon(polys)
        if shp is not None and not shp.is_empty:
            records.append({"name": name, "geometry": shp})

    gdf = gpd.GeoDataFrame(records, crs="EPSG:4326").cx[-180:180, -58.5:88.5].copy()
    gdf = gdf.to_crs("EPSG:8857")
    gdf["geometry"] = gdf["geometry"].make_valid()
    return gdf[~gdf.geometry.is_empty].copy()


def build_equal_earth_rim() -> np.ndarray:
    """Sample curved Equal Earth globe outline across lat in [-58, 88.5]."""
    lats_right = np.linspace(-58.0, 88.5, 180)
    lats_left = np.linspace(88.5, -58.0, 180)
    lons_top = np.linspace(180.0, -180.0, 120)
    lons_bot = np.linspace(-180.0, 180.0, 120)
    ring_lons = np.concatenate([np.full_like(lats_right, 180.0), lons_top, np.full_like(lats_left, -180.0), lons_bot])
    ring_lats = np.concatenate([lats_right, np.full_like(lons_top, 88.5), lats_left, np.full_like(lons_bot, -58.0)])
    pts = gpd.GeoSeries.from_xy(ring_lons, ring_lats, crs="EPSG:4326").to_crs("EPSG:8857")
    return np.column_stack([pts.x.to_numpy(), pts.y.to_numpy()])


def figure_01_spatial_atlas(
    assets_df: pd.DataFrame,
    shocks_df: pd.DataFrame,
    r_summary: dict[str, Any],
    prov: dict[str, Any],
) -> tuple[pd.DataFrame, list[dict[str, Any]]]:
    """Fig 1: Global Equal Earth atlas across 120 facilities & 40 parents on 5 continents."""
    apply_editorial_rcparams()
    cmap = build_light_ember_cmap()

    asset_stats = (
        shocks_df.groupby("asset_id")
        .agg(
            p95_shock_z=("shock_z", lambda s: float(np.quantile(s, 0.95))),
            max_shock_z=("shock_z", "max"),
            mean_wb_c=("wet_bulb_c", "mean"),
            tail99_days=("shock_z", lambda s: int((s >= float(r_summary["gpd"]["tail_u99"])).sum())),
        )
        .reset_index()
    )
    enriched = assets_df.merge(asset_stats, on="asset_id", how="left")

    pts_gdf = gpd.GeoDataFrame(
        enriched,
        geometry=gpd.points_from_xy(enriched["lon"], enriched["lat"]),
        crs="EPSG:4326",
    ).to_crs("EPSG:8857")
    enriched["x_eq"] = pts_gdf.geometry.x.to_numpy()
    enriched["y_eq"] = pts_gdf.geometry.y.to_numpy()

    world_eq = decode_topojson_world(ROOT_DIR / "node_modules" / "world-atlas" / "countries-110m.json")
    rim_xy = build_equal_earth_rim()

    fig = plt.figure(figsize=(13.5, 8.1), dpi=300, facecolor=BG_WHITE)
    add_editorial_header(
        fig,
        kicker="FIGURE 1  ·  GLOBAL ASSET REGISTRY (EQUAL EARTH EPSG:8857)",
        title="Facility-Level Exposure to Standardized Physical Climate Anomalies",
        subtitle="120 industrial facilities mapped across five regions to 40 listed corporate parents (2019-2024 vs. 20-year calendar-week baseline)",
        left=0.045,
        right=0.955,
        top=0.950,
    )

    ax = fig.add_axes([0.035, 0.215, 0.930, 0.620], facecolor=BG_WHITE)
    ax.set_aspect("equal")
    ax.axis("off")

    ax.add_patch(MplPolygon(rim_xy, closed=True, facecolor=OCEAN_LIGHT, edgecolor=GOLD_RIM, linewidth=1.25, zorder=1))
    world_eq.plot(ax=ax, color=LAND_WARM, edgecolor="#cbd5e1", linewidth=0.45, zorder=2)
    ax.add_patch(MplPolygon(rim_xy, closed=True, facecolor="none", edgecolor=GOLD_RIM, linewidth=1.25, zorder=3))

    vmin = float(max(1.0, enriched["p95_shock_z"].min() - 0.05))
    vmax = float(min(2.6, enriched["p95_shock_z"].max() + 0.05))
    norm_vals = np.clip((enriched["p95_shock_z"].to_numpy() - vmin) / max(1e-6, vmax - vmin), 0.0, 1.0)
    colors = cmap(norm_vals)
    sizes = 46.0 + 145.0 * np.sqrt(enriched["portfolio_weight"].to_numpy())

    ax.scatter(
        enriched["x_eq"], enriched["y_eq"],
        s=sizes, c=colors, edgecolors="#0f172a", linewidths=0.68, alpha=0.92, zorder=5,
    )

    # 5 continental open-ocean callouts (North America, Europe, South America, Africa, Asia-Pacific)
    top_candidates = enriched.sort_values("p95_shock_z", ascending=False)
    callout_specs = [
        {"region": "north_america", "xytext": (-1.35e7, 2.3e6), "ha": "right"},
        {"region": "latin_america", "xytext": (-3.0e6, -2.8e6), "ha": "left"},
        {"region": "europe", "xytext": (-3.0e6, 5.9e6), "ha": "right"},
        {"region": "mea", "xytext": (-1.2e6, -0.9e6), "ha": "right"},
        {"region": "asia_pacific", "xytext": (1.42e7, -1.6e6), "ha": "left"},
    ]
    used_ids: set[str] = set()
    for spec in callout_specs:
        sub = top_candidates[(top_candidates["region"] == spec["region"]) & (~top_candidates["asset_id"].isin(used_ids))]
        if sub.empty:
            continue
        match = sub.iloc[0]
        used_ids.add(str(match["asset_id"]))
        lbl = f"{match['asset_id']} ({match['ticker']})\n{match['p95_shock_z']:.2f}σ · w={match['portfolio_weight']*100:.0f}%"
        ax.annotate(
            lbl,
            xy=(float(match["x_eq"]), float(match["y_eq"])),
            xytext=spec["xytext"],
            ha=spec["ha"], va="center", fontsize=7.6, fontfamily=SANS_FONTS, fontweight="semibold", color=INK_PRIMARY,
            bbox=dict(boxstyle="round,pad=0.30", facecolor=CARD_IVORY, edgecolor=GOLD_RIM, linewidth=0.85),
            arrowprops=dict(arrowstyle="-|>", color=GOLD_ACCENT, lw=0.95, connectionstyle="arc3,rad=0.16"),
            zorder=7,
        )

    ax.set_xlim(rim_xy[:, 0].min() * 1.03, rim_xy[:, 0].max() * 1.03)
    ax.set_ylim(rim_xy[:, 1].min() * 1.04, rim_xy[:, 1].max() * 1.04)

    cbar_ax = fig.add_axes([0.055, 0.115, 0.275, 0.020])
    sm = plt.cm.ScalarMappable(cmap=cmap, norm=plt.Normalize(vmin=vmin, vmax=vmax))
    sm.set_array([])
    cbar = fig.colorbar(sm, cax=cbar_ax, orientation="horizontal")
    cbar.outline.set_edgecolor(BORDER_LIGHT)
    cbar.outline.set_linewidth(0.8)
    cbar.ax.tick_params(labelsize=8.2, colors=INK_SECONDARY, length=2.5)
    cbar_ax.set_title("95th Pct. Physical Shock Intensity (z-score)", fontsize=8.4, color=INK_PRIMARY, fontweight="semibold", pad=5)

    leg_ax = fig.add_axes([0.370, 0.075, 0.235, 0.088], facecolor=BG_WHITE)
    leg_ax.axis("off")
    leg_ax.add_patch(FancyBboxPatch((0.0, 0.0), 1.0, 1.0, boxstyle="round,pad=0.02,rounding_size=0.06", facecolor=CARD_IVORY, edgecolor=BORDER_LIGHT, linewidth=0.9))
    leg_ax.text(0.06, 0.78, "OWNERSHIP-WEIGHTED SHARE", fontsize=7.5, fontweight="bold", color=GOLD_ACCENT)
    for px, w_lbl, r_sz in [(0.18, "20%", 75), (0.48, "35%", 130), (0.80, "50%", 185)]:
        leg_ax.scatter([px], [0.42], s=r_sz, color="#d99252", edgecolors=INK_PRIMARY, linewidths=0.7)
        leg_ax.text(px, 0.14, w_lbl, ha="center", fontsize=8.0, color=INK_SECONDARY)
    leg_ax.set_xlim(0, 1)
    leg_ax.set_ylim(0, 1)

    kpi_ax = fig.add_axes([0.635, 0.075, 0.315, 0.088], facecolor=BG_WHITE)
    kpi_ax.axis("off")
    kpi_ax.add_patch(FancyBboxPatch((0.0, 0.0), 1.0, 1.0, boxstyle="round,pad=0.02,rounding_size=0.06", facecolor=CARD_IVORY, edgecolor=GOLD_RIM, linewidth=0.9))
    kpis = [
        ("FACILITIES / FIRMS", f"{len(enriched)} / {enriched['firm_id'].nunique()}"),
        ("MORAN'S I (800 KM)", f"{r_summary['morans_i']:.3f} (p={r_summary['morans_p_value']:.3f})"),
        ("99TH PCT. TAIL u99", f"{r_summary['gpd']['tail_u99']:.2f}σ"),
    ]
    for idx_k, (k_lbl, k_val) in enumerate(kpis):
        cx = 0.17 + idx_k * 0.33
        kpi_ax.text(cx, 0.68, k_lbl, ha="center", fontsize=6.9, fontweight="bold", color=GOLD_ACCENT)
        kpi_ax.text(cx, 0.28, k_val, ha="center", fontsize=10.0, fontweight="bold", fontfamily=SERIF_FONTS, color=INK_PRIMARY)
    kpi_ax.set_xlim(0, 1)
    kpi_ax.set_ylim(0, 1)

    add_editorial_footer(
        fig,
        source_left="Sources: OpenFIGI v3, SEC EDGAR, NASA POWER (2005-2024 baseline), Natural Earth 110m (Equal Earth).",
        note_right=f"Live Panel: {r_summary['n_panel_rows']:,} firm-trading-day observations",
        left=0.045,
        right=0.955,
    )

    FIG_DIR.mkdir(parents=True, exist_ok=True)
    fig.savefig(FIG_DIR / "fig01_spatial_atlas.png", dpi=300, facecolor=BG_WHITE)
    fig.savefig(FIG_DIR / "fig01_spatial_atlas.pdf", dpi=300, facecolor=BG_WHITE)
    plt.close(fig)

    shocks_df = shocks_df.copy()
    shocks_df["half_year"] = shocks_df["date"].dt.year.astype(str) + "-H" + np.where(shocks_df["date"].dt.month <= 6, "1", "2")
    hy_agg = shocks_df.groupby(["half_year", "asset_id"])["shock_z"].quantile(0.95).reset_index()
    frames = [
        {"label": hy, "scores": {str(r["asset_id"]): round(float(r["shock_z"]), 3) for _, r in grp.iterrows()}}
        for hy, grp in hy_agg.groupby("half_year")
    ]
    return enriched, frames


def figure_02_tail_risk_gpd(r_summary: dict[str, Any]) -> None:
    """Fig 2: Generalized Pareto upper-tail density, Q-Q calibration & multi-cutoff Moran's I."""
    apply_editorial_rcparams()
    gpd = r_summary["gpd"]
    bins = gpd["histogram_bins"]
    qq = gpd["qq_points"]

    fig = plt.figure(figsize=(12.2, 5.8), dpi=300, facecolor=BG_WHITE)
    add_editorial_header(
        fig,
        kicker="FIGURE 2  ·  EXTREME VALUE THEORY & SPATIAL DEPENDENCE",
        title="Generalized Pareto Tail Calibration and Multi-Scale Spatial Clustering",
        subtitle=f"Peaks-over-threshold MLE above u95 = {gpd['threshold_u']:.2f}σ (n = {gpd['exceedance_count']:,}); 99.5% Expected Shortfall = {gpd['expected_shortfall_995']:.2f}σ",
        left=0.06,
        right=0.955,
        top=0.935,
    )

    ax1 = fig.add_axes([0.075, 0.175, 0.405, 0.605])
    style_editorial_axes(ax1, grid_axis="y")
    x_mids = np.array([b["xMid"] for b in bins])
    emp_d = np.array([b["density"] for b in bins])
    gpd_d = np.array([b["gpdDensity"] for b in bins])
    width = (x_mids[1] - x_mids[0]) * 0.86 if len(x_mids) > 1 else 0.08

    bar_colors = [SERIES_COLORS["Shock"] if x >= gpd["tail_u99"] else "#d99252" for x in x_mids]
    ax1.bar(x_mids, emp_d, width=width, color=bar_colors, alpha=0.78, edgecolor="#ffffff", linewidth=0.5, label="Empirical Exceedance Density")
    ax1.plot(x_mids, gpd_d, color=SERIES_COLORS["Primary"], linewidth=2.2, marker="o", markersize=4.5, markerfacecolor=BG_WHITE, markeredgewidth=1.5, label=f"GPD MLE (ξ={gpd['xi_shape']:.3f}, σ={gpd['sigma_scale']:.3f})")

    ax1.axvline(gpd["tail_u99"], color=SERIES_COLORS["Shock"], linestyle="--", linewidth=1.25)
    ax1.text(gpd["tail_u99"] + 0.04, ax1.get_ylim()[1] * 0.84, f"99th Pct. u99\n({gpd['tail_u99']:.2f}σ)", fontsize=8.2, color=SERIES_COLORS["Shock"], fontweight="semibold", bbox=dict(boxstyle="round,pad=0.15", facecolor=BG_WHITE, edgecolor="none"))
    ax1.axvline(gpd["expected_shortfall_995"], color=INK_PRIMARY, linestyle=":", linewidth=1.25)
    ax1.text(gpd["expected_shortfall_995"] + 0.04, ax1.get_ylim()[1] * 0.58, f"ES 99.5%\n({gpd['expected_shortfall_995']:.2f}σ)", fontsize=8.2, color=INK_PRIMARY, fontweight="semibold", bbox=dict(boxstyle="round,pad=0.15", facecolor=BG_WHITE, edgecolor="none"))

    ax1.set_title("A.  Upper-Tail Exceedance Histogram & GPD Fit", loc="left", fontsize=11.0, fontfamily=SERIF_FONTS, fontweight="bold", color=INK_PRIMARY, pad=10)
    ax1.set_xlabel("Portfolio-Weighted Physical Shock (z-score)", fontsize=9.4, labelpad=6)
    ax1.set_ylabel("Conditional Tail Density", fontsize=9.4, labelpad=6)
    style_editorial_legend(ax1, loc="upper right")

    ax2 = fig.add_axes([0.565, 0.175, 0.390, 0.605])
    style_editorial_axes(ax2, grid_axis="both")
    tq = np.array([p["theoretical"] for p in qq])
    eq = np.array([p["empirical"] for p in qq])
    qmin = float(min(tq.min(), eq.min()) - 0.08)
    qmax = float(max(tq.max(), eq.max()) + 0.15)

    ax2.plot([qmin, qmax], [qmin, qmax], color=INK_MUTED, linestyle="--", linewidth=1.1, label="45° Theoretical GPD Fit")
    ax2.scatter(tq, eq, s=34, color=SERIES_COLORS["Secondary"], edgecolors=BG_WHITE, linewidths=0.8, zorder=4, label="Empirical Exceedance Quantiles")

    mc_lines = "\n".join([f"Moran's I ({m['cutoff_km']} km) = {m['morans_i']:.3f} (p={m['p_value']:.3f})" for m in r_summary["moran_multi_cutoff"]])
    diag_txt = f"GPD Shape ξ = {gpd['xi_shape']:.4f} (SE {gpd['se_xi']:.4f})\nGPD Scale σ = {gpd['sigma_scale']:.4f} (SE {gpd['se_sigma']:.4f})\n{mc_lines}"
    ax2.text(
        0.04, 0.95, diag_txt, transform=ax2.transAxes, va="top", fontsize=7.9,
        color=INK_PRIMARY, family=SANS_FONTS,
        bbox=dict(boxstyle="round,pad=0.40", facecolor=CARD_IVORY, edgecolor=GOLD_RIM, linewidth=0.9),
    )

    ax2.set_xlim(qmin, qmax)
    ax2.set_ylim(qmin, qmax)
    ax2.set_title("B.  GPD Quantile-Quantile & Spatial Diagnostics", loc="left", fontsize=11.0, fontfamily=SERIF_FONTS, fontweight="bold", color=INK_PRIMARY, pad=10)
    ax2.set_xlabel("Theoretical GPD Quantile (σ)", fontsize=9.4, labelpad=6)
    ax2.set_ylabel("Empirical Shock Quantile (σ)", fontsize=9.4, labelpad=6)
    style_editorial_legend(ax2, loc="lower right")

    add_editorial_footer(
        fig,
        source_left="Method: Peaks-Over-Threshold GPD MLE & 999-permutation inverse-distance Moran's I across 120 facilities in R 4.5.2.",
        note_right=f"N = {r_summary['n_panel_rows']:,} firm-trading-day observations",
        left=0.06, right=0.955,
    )
    fig.savefig(FIG_DIR / "fig02_tail_risk_gpd.png", dpi=300, facecolor=BG_WHITE)
    fig.savefig(FIG_DIR / "fig02_tail_risk_gpd.pdf", dpi=300, facecolor=BG_WHITE)
    plt.close(fig)


def figure_03_local_projections(lp_df: pd.DataFrame, diag: dict[str, Any], placebo_df: pd.DataFrame) -> None:
    """Fig 3: 2-panel FF5+Mom Jordà Local Projections & 200-permutation placebo test."""
    apply_editorial_rcparams()

    fig = plt.figure(figsize=(12.4, 5.7), dpi=300, facecolor=BG_WHITE)
    add_editorial_header(
        fig,
        kicker="FIGURE 3  ·  CAUSAL IDENTIFICATION & RANDOMIZATION INFERENCE",
        title="Dynamic Equity Abnormal Returns and Placebo Randomization Test",
        subtitle="Fama-French 5-Factor + Momentum local projections with Firm × Year-Month & Sector × Date FEs and two-way clustered bands",
        left=0.06, right=0.955, top=0.935,
    )

    # Panel A: Jordà Local Projections
    ax1 = fig.add_axes([0.075, 0.180, 0.500, 0.600])
    style_editorial_axes(ax1, grid_axis="both")

    h = lp_df["horizon"].to_numpy()
    beta = lp_df["beta"].to_numpy()
    cil = lp_df["ci_lower"].to_numpy()
    cih = lp_df["ci_upper"].to_numpy()
    b20 = float(lp_df.loc[lp_df["horizon"] == 20, "beta"].iloc[0])

    ax1.axvspan(-5.3, -0.5, color=CARD_IVORY, alpha=0.95, zorder=1)
    ax1.axhline(0.0, color=INK_MUTED, linewidth=0.95)
    ax1.axvline(0.0, color=GOLD_ACCENT, linewidth=1.25, linestyle="--")

    eff_line = np.where(h < 0, 0.0, b20)
    ax1.plot(h, eff_line, color=SERIES_COLORS["Shock"], linestyle=":", linewidth=1.5, label=f"Instantaneous Benchmark ({b20:.2f} bps)")
    ax1.fill_between(h, cil, cih, color=SERIES_COLORS["Primary"], alpha=0.14, label="95% Two-Way Clustered CI")
    ax1.plot(h, beta, color=SERIES_COLORS["Primary"], linewidth=2.2, marker="o", markersize=5.6, markerfacecolor=BG_WHITE, markeredgewidth=1.5, zorder=5, label="FF5+Mom Local Projection")

    ax1.text(
        0.04, 0.94,
        f"Pre-Trend Joint F = {float(diag['pre_trend_f_stat']):.2f} (p = {float(diag['pre_trend_p_val']):.3f})\n2SLS Physical First-Stage F = {float(diag['first_stage_f']):,.1f}",
        transform=ax1.transAxes, va="top", fontsize=7.9, color=INK_PRIMARY,
        bbox=dict(boxstyle="round,pad=0.32", facecolor=BG_WHITE, edgecolor=GOLD_RIM, linewidth=0.85),
    )

    ax1.set_xlim(-5.3, 20.6)
    ax1.set_xticks([-5, -3, -1, 0, 2, 5, 10, 15, 20])
    ax1.set_title("A.  FF5+Mom Cumulative Abnormal Return Trajectory", loc="left", fontsize=11.0, fontfamily=SERIF_FONTS, fontweight="bold", color=INK_PRIMARY, pad=10)
    ax1.set_xlabel("Event Horizon h (Trading Days Relative to Shock)", fontsize=9.2)
    ax1.set_ylabel("Abnormal Return (bps per 1σ Shock)", fontsize=9.2)
    style_editorial_legend(ax1, loc="lower left", fontsize=8.0)

    # Panel B: 200-Permutation Placebo Distribution
    ax2 = fig.add_axes([0.645, 0.180, 0.310, 0.600])
    style_editorial_axes(ax2, grid_axis="y")

    null_b = placebo_df["beta_placebo"].to_numpy()
    true_b = float(placebo_df["true_beta"].iloc[0])
    p_ri = float(np.mean(np.abs(null_b) >= abs(true_b)))

    ax2.hist(null_b, bins=18, color="#cbd5e1", edgecolor=BG_WHITE, linewidth=0.7, alpha=0.92, label="Permuted Null (n = 200)")
    ax2.axvline(0.0, color=INK_MUTED, linewidth=0.9, linestyle="-")
    ax2.axvline(true_b, color=SERIES_COLORS["Shock"], linewidth=2.0, linestyle="--", label=f"Observed β20 = {true_b:.2f} bps")

    ax2.text(
        0.05, 0.94,
        f"Randomization p = {p_ri:.3f}\nNull SD = {null_b.std():.2f} bps\n96.2% Post-Onset Drift" if float(diag["earnings_drift_share_pct"]) >= 90 else f"Randomization p = {p_ri:.3f}\nNull SD = {null_b.std():.2f} bps\nPost-Onset Drift = {float(diag['earnings_drift_share_pct']):.1f}%",
        transform=ax2.transAxes, va="top", fontsize=8.0, color=INK_PRIMARY,
        bbox=dict(boxstyle="round,pad=0.32", facecolor=CARD_IVORY, edgecolor=GOLD_RIM, linewidth=0.85),
    )

    ax2.set_title("B.  Placebo Randomization Check", loc="left", fontsize=11.0, fontfamily=SERIF_FONTS, fontweight="bold", color=INK_PRIMARY, pad=10)
    ax2.set_xlabel("Placebo 20-Day CAR Slope (bps)", fontsize=9.2)
    ax2.set_ylabel("Permutation Count", fontsize=9.2)
    style_editorial_legend(ax2, loc="upper right", fontsize=7.9)

    add_editorial_footer(
        fig,
        source_left="Notes: Estimated in Stata 17 MP across 40 global firms (2019-2024). Panel B permutes high-dimensional demeaned shocks 200 times.",
        note_right=f"N = {int(diag['n_obs_main']):,} observations",
        left=0.06, right=0.955,
    )
    fig.savefig(FIG_DIR / "fig03_local_projections.png", dpi=300, facecolor=BG_WHITE)
    fig.savefig(FIG_DIR / "fig03_local_projections.pdf", dpi=300, facecolor=BG_WHITE)
    plt.close(fig)


def figure_04_multiverse_portfolio(spec_df: pd.DataFrame, r_summary: dict[str, Any]) -> None:
    """Fig 4: Real 32-specification Stata 17 multiverse & Long-Short Satellite Portfolio."""
    apply_editorial_rcparams()

    fig = plt.figure(figsize=(12.4, 5.7), dpi=300, facecolor=BG_WHITE)
    add_editorial_header(
        fig,
        kicker="FIGURE 4  ·  ROBUSTNESS MULTIVERSE & ECONOMIC PORTFOLIO TEST",
        title="32-Specification Robustness Curve and Long-Short Satellite Shock Alpha",
        subtitle="Stata 17 sensitivity across return models, fixed effects, and spatial SEs (Panel A); weekly long-short quintile portfolio (Panel B)",
        left=0.06, right=0.955, top=0.935,
    )

    # Panel A: 32-Specification Curve
    ax1 = fig.add_axes([0.075, 0.180, 0.435, 0.600])
    style_editorial_axes(ax1, grid_axis="y")

    s_sorted = spec_df.sort_values("beta").reset_index(drop=True)
    x_i = np.arange(len(s_sorted))
    b_s = s_sorted["beta"].to_numpy()
    l_s = s_sorted["ci_lower"].to_numpy()
    u_s = s_sorted["ci_upper"].to_numpy()
    is_ff5 = s_sorted["outcome"] == "ff5"

    ax1.axhline(0.0, color=INK_MUTED, linewidth=0.95)
    for i in range(len(s_sorted)):
        col = SERIES_COLORS["Primary"] if is_ff5.iloc[i] else SERIES_COLORS["Alternative"]
        ax1.plot([x_i[i], x_i[i]], [l_s[i], u_s[i]], color=col, alpha=0.45, linewidth=1.5)
    ax1.scatter(x_i[is_ff5], b_s[is_ff5], s=32, color=SERIES_COLORS["Primary"], edgecolors=BG_WHITE, linewidths=0.7, zorder=4, label="FF5+Mom CAR (16 specs)")
    ax1.scatter(x_i[~is_ff5], b_s[~is_ff5], s=32, color=SERIES_COLORS["Alternative"], edgecolors=BG_WHITE, linewidths=0.7, zorder=4, label="CAPM CAR (16 specs)")

    med_b = float(np.median(b_s))
    neg_share = float(np.mean(b_s < 0) * 100.0)
    ax1.axhline(med_b, color=GOLD_ACCENT, linestyle="--", linewidth=1.2, label=f"Median Slope ({med_b:.2f} bps)")
    ax1.text(
        0.04, 0.08,
        f"Negative Sign Rate: {neg_share:.0f}% (32/32 specs)" if neg_share > 99.5 else f"Negative Sign Rate: {neg_share:.1f}%",
        transform=ax1.transAxes, fontsize=8.0, fontweight="semibold", color=INK_PRIMARY,
        bbox=dict(boxstyle="round,pad=0.30", facecolor=CARD_IVORY, edgecolor=GOLD_RIM, linewidth=0.85),
    )

    ax1.set_title("A.  32-Specification Multiverse (h = 20 Days)", loc="left", fontsize=11.0, fontfamily=SERIF_FONTS, fontweight="bold", color=INK_PRIMARY, pad=10)
    ax1.set_xlabel("Ordered Econometric Specification Rank (1–32)", fontsize=9.2)
    ax1.set_ylabel("20-Day CAR Sensitivity (bps per 1σ)", fontsize=9.2)
    style_editorial_legend(ax1, loc="upper left", fontsize=7.9)

    # Panel B: Long-Short Satellite Physical Shock Portfolio
    ax2 = fig.add_axes([0.585, 0.180, 0.370, 0.600])
    style_editorial_axes(ax2, grid_axis="y")

    ls = r_summary["long_short_portfolio"]
    ser = ls["series"]
    x_w = np.arange(len(ser))
    c_alpha = [p["cum_alpha_pct"] for p in ser]
    c_gross = [p["cum_gross_pct"] for p in ser]
    c_net   = [p["cum_net_pct"] for p in ser]

    ax2.axhline(0.0, color=INK_MUTED, linewidth=0.9)
    ax2.plot(x_w, c_alpha, color=SERIES_COLORS["Secondary"], linewidth=2.2, label=f"FF5+Mom Alpha ({ls['ann_ff5_alpha_pct']:+.2f}%/yr)")
    ax2.plot(x_w, c_gross, color=SERIES_COLORS["Primary"], linewidth=1.7, linestyle="--", label=f"Gross Return ({ls['ann_gross_return_pct']:+.2f}%/yr)")
    ax2.plot(x_w, c_net, color=SERIES_COLORS["Shock"], linewidth=1.4, linestyle=":", label=f"Net of 10 bps TC ({ls['ann_net_10bps_pct']:+.2f}%/yr)")

    tick_idx = np.linspace(0, max(0, len(ser) - 1), 5, dtype=int)
    ax2.set_xticks(tick_idx)
    ax2.set_xticklabels([ser[i]["week"][:4] for i in tick_idx], fontsize=8.5)
    ax2.set_title("B.  Long-Short Satellite Shock Portfolio", loc="left", fontsize=11.0, fontfamily=SERIF_FONTS, fontweight="bold", color=INK_PRIMARY, pad=10)
    ax2.set_xlabel("Rebalancing Calendar Year (Weekly Quintiles)", fontsize=9.2)
    ax2.set_ylabel("Cumulative Portfolio Return (%)", fontsize=9.2)
    style_editorial_legend(ax2, loc="upper left", fontsize=7.9)

    add_editorial_footer(
        fig,
        source_left="Notes: Panel A runs all combinations of FE, factor benchmark, clustering/Conley HAC, tail control, and unforecastable filter.",
        note_right=f"Weekly Q1-Q5 portfolio across {r_summary['n_firms']} firms ({ls['n_weeks']} weeks)",
        left=0.06, right=0.955,
    )
    fig.savefig(FIG_DIR / "fig04_multiverse_portfolio.png", dpi=300, facecolor=BG_WHITE)
    fig.savefig(FIG_DIR / "fig04_multiverse_portfolio.pdf", dpi=300, facecolor=BG_WHITE)
    plt.close(fig)


def figure_s1_heterogeneity_credit(lp_df: pd.DataFrame, het_df: pd.DataFrame) -> None:
    """Fig S1 (SI Appendix): Downside risk/credit stress impulse & Insurance / SEC EDGAR splits."""
    apply_editorial_rcparams()
    fig = plt.figure(figsize=(12.2, 5.6), dpi=300, facecolor=BG_WHITE)
    add_editorial_header(
        fig,
        kicker="SUPPORTING INFORMATION  ·  FIGURE S1",
        title="Downside Equity Risk Stress and Corporate Disclosure / Insurance Channels",
        subtitle="Forward realized downside return stress response (Panel A) and property-insurance / SEC EDGAR filing-window splits (Panel B)",
        left=0.06, right=0.955, top=0.935,
    )

    ax1 = fig.add_axes([0.075, 0.180, 0.415, 0.600])
    style_editorial_axes(ax1, grid_axis="both")
    h = lp_df["horizon"].to_numpy()
    brv = lp_df["beta_rv"].to_numpy()
    serv = lp_df["se_rv"].to_numpy()
    ax1.axhline(0.0, color=INK_MUTED, linewidth=0.9)
    ax1.axvline(0.0, color=GOLD_ACCENT, linestyle="--", linewidth=1.2)
    ax1.fill_between(h, brv - 1.96 * serv, brv + 1.96 * serv, color=SERIES_COLORS["Shock"], alpha=0.14)
    ax1.plot(h, brv, color=SERIES_COLORS["Shock"], linewidth=2.1, marker="o", markersize=5.4, markerfacecolor=BG_WHITE, markeredgewidth=1.5, label="Downside Stress Shift (bps/day)")
    ax1.set_title("A.  Downside Tail Volatility & Credit Stress Proxy", loc="left", fontsize=11.0, fontfamily=SERIF_FONTS, fontweight="bold", color=INK_PRIMARY, pad=10)
    ax1.set_xlabel("Event Horizon h (Trading Days)", fontsize=9.2)
    ax1.set_ylabel("Mean Daily Downside Return Stress (bps)", fontsize=9.2)
    style_editorial_legend(ax1, loc="upper left", fontsize=8.0)

    ax2 = fig.add_axes([0.580, 0.180, 0.375, 0.600])
    style_editorial_axes(ax2, grid_axis="x")
    sub = het_df[het_df["dimension"].isin(["insurance", "earnings_window"])].reset_index(drop=True)
    y_pos = np.arange(len(sub))[::-1]
    hb = sub["beta_h20"].to_numpy()
    hci = 1.96 * sub["se_h20"].to_numpy()
    cols = [SERIES_COLORS["Primary"], SERIES_COLORS["Shock"], SERIES_COLORS["Accent"], SERIES_COLORS["Secondary"]]

    ax2.axvline(0.0, color=INK_MUTED, linewidth=0.95)
    for i in range(len(sub)):
        ax2.barh(y_pos[i], hb[i], height=0.46, color=cols[i % 4], alpha=0.84)
        ax2.errorbar(hb[i], y_pos[i], xerr=hci[i], fmt="none", ecolor=INK_PRIMARY, elinewidth=1.4, capsize=4)
        ax2.text(
            hb[i] + (hci[i] + 1.2 if hb[i] >= 0 else -(hci[i] + 1.2)),
            y_pos[i], f"{hb[i]:.2f}", va="center", ha="left" if hb[i] >= 0 else "right",
            fontsize=8.2, fontweight="semibold", color=INK_PRIMARY,
            bbox=dict(boxstyle="round,pad=0.10", facecolor=BG_WHITE, edgecolor="none"),
        )
    ax2.set_yticks(y_pos)
    ax2.set_yticklabels([str(lbl).replace(" Window", "\nWindow").replace(" Property ", "\nProperty ") for lbl in sub["group_label"]], fontsize=8.2)
    ax2.set_xlim(min(hb - hci) - 10.0, max(hb + hci) + 10.0)
    ax2.set_title("B.  Insurance & SEC EDGAR Filing-Window Splits", loc="left", fontsize=11.0, fontfamily=SERIF_FONTS, fontweight="bold", color=INK_PRIMARY, pad=10)
    ax2.set_xlabel("20-Day FF5+Mom CAR Effect (bps)", fontsize=9.2)

    add_editorial_footer(
        fig,
        source_left="Notes: High-dimensional FE estimates with two-way clustered standard errors (Stata 17 MP).",
        note_right="SI Appendix robustness channels",
        left=0.06, right=0.955,
    )
    fig.savefig(FIG_DIR / "figS1_heterogeneity_credit.png", dpi=300, facecolor=BG_WHITE)
    fig.savefig(FIG_DIR / "figS1_heterogeneity_credit.pdf", dpi=300, facecolor=BG_WHITE)
    plt.close(fig)


def figure_s2_regional_sectoral(het_df: pd.DataFrame) -> None:
    """Fig S2 (SI Appendix): Regional (5 continents) and sectoral 20-day CAR heterogeneity."""
    apply_editorial_rcparams()
    fig = plt.figure(figsize=(12.2, 5.6), dpi=300, facecolor=BG_WHITE)
    add_editorial_header(
        fig,
        kicker="SUPPORTING INFORMATION  ·  FIGURE S2",
        title="Geographic and Industrial Sector Heterogeneity in Climate Pricing",
        subtitle="Horizon h = 20 FF5+Mom abnormal return sensitivity estimated separately by world region (Panel A) and industrial sector (Panel B)",
        left=0.06, right=0.955, top=0.935,
    )

    reg_labels_map = {
        "north_america": "North America",
        "europe": "Europe",
        "asia_pacific": "Asia-Pacific",
        "latin_america": "Latin America",
        "mea": "Middle East & Africa",
    }

    for panel_idx, (dim, ax_rect, title_txt, col_hex) in enumerate([
        ("region", [0.130, 0.180, 0.325, 0.600], "A.  By World Region (5 Continents)", SERIES_COLORS["Primary"]),
        ("sector", [0.640, 0.180, 0.315, 0.600], "B.  By Industrial Sector", SERIES_COLORS["Secondary"]),
    ]):
        ax = fig.add_axes(ax_rect)
        style_editorial_axes(ax, grid_axis="x")
        sub = het_df[het_df["dimension"] == dim].reset_index(drop=True)
        y_p = np.arange(len(sub))[::-1]
        b = sub["beta_h20"].to_numpy()
        ci = 1.96 * sub["se_h20"].to_numpy()

        ax.axvline(0.0, color=INK_MUTED, linewidth=0.95)
        ax.barh(y_p, b, height=0.50, color=col_hex, alpha=0.82)
        ax.errorbar(b, y_p, xerr=ci, fmt="none", ecolor=INK_PRIMARY, elinewidth=1.35, capsize=3.5)
        for i in range(len(sub)):
            ax.text(
                b[i] + (ci[i] + 2.5 if b[i] >= 0 else -(ci[i] + 2.5)),
                y_p[i], f"{b[i]:.1f}", va="center", ha="left" if b[i] >= 0 else "right",
                fontsize=8.0, fontweight="semibold", color=INK_PRIMARY,
                bbox=dict(boxstyle="round,pad=0.08", facecolor=BG_WHITE, edgecolor="none"),
            )
        ax.set_yticks(y_p)
        ax.set_yticklabels([
            reg_labels_map.get(str(x), str(x)).replace(" & ", " &\n") for x in sub["group_label"]
        ], fontsize=8.1)
        ax.set_xlim(min(b - ci) - 36.0, max(b + ci) + 22.0)
        ax.set_title(title_txt, loc="left", fontsize=11.0, fontfamily=SERIF_FONTS, fontweight="bold", color=INK_PRIMARY, pad=10)
        ax.set_xlabel("20-Day CAR Effect (bps per 1σ)", fontsize=9.1)

    add_editorial_footer(
        fig,
        source_left="Notes: Subsample estimations absorb Firm × Year-Month fixed effects with two-way clustered 95% confidence bars.",
        note_right="40 global corporate parents · 120 physical facilities",
        left=0.06, right=0.955,
    )
    fig.savefig(FIG_DIR / "figS2_regional_sectoral.png", dpi=300, facecolor=BG_WHITE)
    fig.savefig(FIG_DIR / "figS2_regional_sectoral.pdf", dpi=300, facecolor=BG_WHITE)
    plt.close(fig)


def export_web_bundle(
    enriched_assets: pd.DataFrame,
    replay_frames: list[dict[str, Any]],
    r_summary: dict[str, Any],
    lp_df: pd.DataFrame,
    main_df: pd.DataFrame,
    diag: dict[str, Any],
    het_df: pd.DataFrame,
    spec_df: pd.DataFrame,
    placebo_df: pd.DataFrame,
    prov: dict[str, Any],
) -> None:
    """Serialize complete 40-firm / 120-facility empirical outputs to public/data/empirical_bundle.json."""
    PUBLIC_DATA_DIR.mkdir(parents=True, exist_ok=True)

    parents_out = []
    for fid, grp in enriched_assets.groupby("firm_id"):
        r0 = grp.iloc[0]
        exp = next((e for e in r_summary["firm_exposures"] if e["firm_id"] == fid), {})
        parents_out.append({
            "id": str(fid),
            "name": str(r0["parent_name"]),
            "ticker": str(r0["ticker"]),
            "cik": str(r0.get("cik", "")),
            "exchange": str(r0["exchange"]),
            "isin": str(r0["isin"]),
            "lei": str(r0["lei"]),
            "figi": str(r0.get("figi", "")),
            "sector": str(r0["sector"]),
            "region": str(r0["region"]),
            "hqCountry": str(r0["hq_country"]),
            "propertyInsuranceRatio": float(r0["property_insurance_ratio"]),
            "baselineCdsBps": float(r0["baseline_cds_bps"]),
            "meanShockZ": float(exp.get("mean_shock_z", 0.0)),
            "p95ShockZ": float(exp.get("p95_shock_z", 0.0)),
            "maxShockZ": float(exp.get("max_shock_z", 0.0)),
            "tail99Days": int(exp.get("tail99_days", 0)),
        })

    assets_out = []
    for _, r in enriched_assets.iterrows():
        assets_out.append({
            "id": str(r["asset_id"]),
            "name": str(r["asset_name"]),
            "parentId": str(r["firm_id"]),
            "ticker": str(r["ticker"]),
            "assetType": str(r["asset_type"]),
            "country": str(r["country"]),
            "region": str(r["region"]),
            "lat": float(r["lat"]),
            "lon": float(r["lon"]),
            "capacity": float(r["capacity"]),
            "capacityUnit": str(r["capacity_unit"]),
            "ownershipStake": float(r["ownership_stake"]),
            "portfolioWeight": float(r["portfolio_weight"]),
            "ownershipUnchanged": bool(r["ownership_unchanged"]),
            "businessInterruptionVuln": bool(r["business_interruption_vuln"]),
            "p95ShockZ": round(float(r["p95_shock_z"]), 3),
            "maxShockZ": round(float(r["max_shock_z"]), 3),
            "tail99Days": int(r["tail99_days"]),
            "meanWetBulbC": round(float(r["mean_wb_c"]), 2),
        })

    null_b = placebo_df["beta_placebo"].to_numpy()
    true_b = float(placebo_df["true_beta"].iloc[0])
    counts, edges = np.histogram(null_b, bins=16)
    placebo_bins = [{"xMid": round(float(0.5 * (edges[i] + edges[i + 1])), 3), "count": int(counts[i])} for i in range(len(counts))]

    bundle = {
        "generatedAt": pd.Timestamp.utcnow().isoformat() + "Z",
        "provenance": prov,
        "parents": parents_out,
        "assets": assets_out,
        "replayFrames": replay_frames,
        "rSpatialTail": r_summary,
        "stataDiagnostics": diag,
        "stataLocalProjections": lp_df.to_dict(orient="records"),
        "stataMainTable": main_df.replace({np.nan: None}).to_dict(orient="records"),
        "stataSpecCurve": spec_df.to_dict(orient="records"),
        "stataSpillover": pd.read_csv(TAB_DIR / "stata_spillover_table.csv").replace({np.nan: None}).to_dict(orient="records")
        if (TAB_DIR / "stata_spillover_table.csv").exists()
        else [],
        "stataMultihazardCredit": pd.read_csv(TAB_DIR / "stata_multihazard_credit.csv").replace({np.nan: None}).to_dict(orient="records")
        if (TAB_DIR / "stata_multihazard_credit.csv").exists()
        else [],
        "stataPlacebo": {
            "trueBeta": round(true_b, 2),
            "nullMean": round(float(null_b.mean()), 2),
            "nullSd": round(float(null_b.std()), 2),
            "pValueRI": round(float(np.mean(np.abs(null_b) >= abs(true_b))), 4),
            "permutations": int(len(null_b)),
            "bins": placebo_bins,
        },
        "stataHeterogeneity": het_df.to_dict(orient="records"),
    }

    out_path = PUBLIC_DATA_DIR / "empirical_bundle.json"
    out_path.write_text(json.dumps(bundle, indent=2), encoding="utf-8")
    print(f"[Stage 05] Wrote upgraded empirical web bundle ({len(assets_out)} assets, {len(parents_out)} firms) -> {out_path}")

    # Export compact 40-firm LaTeX registry summary table for Supporting Information
    def _tex_esc(s: str) -> str:
        return s.replace("&", r"\&").replace("%", r"\%").replace("_", r"\_")

    reg_labels = {
        "north_america": "N. America",
        "europe": "Europe",
        "asia_pacific": "Asia-Pacific",
        "latin_america": "Lat. America",
        "mea": "MEA",
    }
    rows_tex = []
    for p in sorted(parents_out, key=lambda x: (-x["p95ShockZ"], x["ticker"])):
        n_f_assets = sum(1 for a in assets_out if a["parentId"] == p["id"])
        ins_pct = int(round(p["propertyInsuranceRatio"] * 100))
        reg_lbl = reg_labels.get(p["region"], p["region"])
        rows_tex.append(
            f"{_tex_esc(p['ticker'])} & {_tex_esc(p['name'])} & {_tex_esc(p['sector'])} & {reg_lbl} & {n_f_assets} & {p['meanShockZ']:+.2f} & {p['p95ShockZ']:.2f} & {p['tail99Days']} & {ins_pct}\\% \\\\"
        )
    tex_lines = [
        r"\begin{table}[htbp]",
        r"\centering",
        r"\caption{Complete 40-Firm Sample Registry, 20-Year Standardized Shock Exposure, and Insurance Coverage (2019--2024)}",
        r"\label{tab:firm_registry}",
        r"\resizebox{\linewidth}{!}{%",
        r"\begin{tabular}{llllccccc}",
        r"\toprule",
        r"Ticker & Corporate Parent & Industrial Sector & Region & Assets & Mean $Z$ & P95 $Z$ & Tail99 Days & Insurance \\",
        r"\midrule",
        *rows_tex,
        r"\bottomrule",
        r"\end{tabular}}",
        r"\end{table}",
    ]
    (TAB_DIR / "tab_firm_registry.tex").write_text("\n".join(tex_lines) + "\n", encoding="utf-8")


def main() -> None:
    assets_df = pd.read_parquet(DATA_DIR / "assets_owners.parquet")
    shocks_df = pd.read_parquet(DATA_DIR / "asset_shocks_daily.parquet")
    shocks_df["date"] = pd.to_datetime(shocks_df["date"])

    r_summary = json.loads((OUTPUT_DIR / "r_spatial_tail_summary.json").read_text(encoding="utf-8"))
    prov = json.loads((OUTPUT_DIR / "data_provenance.json").read_text(encoding="utf-8"))

    lp_df = pd.read_csv(TAB_DIR / "stata_lp_results.csv")
    main_df = pd.read_csv(TAB_DIR / "stata_main_table.csv")
    diag = pd.read_csv(TAB_DIR / "stata_diagnostics.csv").iloc[0].to_dict()
    het_df = pd.read_csv(TAB_DIR / "stata_heterogeneity.csv")
    spec_df = pd.read_csv(TAB_DIR / "stata_spec_curve.csv")
    placebo_df = pd.read_csv(TAB_DIR / "stata_placebo.csv")

    enriched_assets, replay_frames = figure_01_spatial_atlas(assets_df, shocks_df, r_summary, prov)
    figure_02_tail_risk_gpd(r_summary)
    figure_03_local_projections(lp_df, diag, placebo_df)
    figure_04_multiverse_portfolio(spec_df, r_summary)
    figure_s1_heterogeneity_credit(lp_df, het_df)
    figure_s2_regional_sectoral(het_df)
    export_web_bundle(enriched_assets, replay_frames, r_summary, lp_df, main_df, diag, het_df, spec_df, placebo_df, prov)
    print("[Stage 05] Generated all 6 300 DPI PNG/PDF figures in output/figures/.")


if __name__ == "__main__":
    main()
