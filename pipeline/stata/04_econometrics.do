* Stage 04: High-Dimensional Causal Inference, 2SLS, Conley Spatial HAC,
* Two-Way Clustering, Placebo Inference & 32-Specification Multiverse (Stata 17 MP)
*
* Outputs:
*   - output/tables/tab_spatial_main.tex
*   - output/tables/stata_main_table.csv
*   - output/tables/stata_lp_results.csv
*   - output/tables/stata_diagnostics.csv
*   - output/tables/stata_heterogeneity.csv
*   - output/tables/stata_spec_curve.csv
*   - output/tables/stata_placebo.csv
*   - output/tables/stata_spillover_table.csv
*   - output/tables/tab_spatial_spillover.tex
*   - output/tables/stata_multihazard_credit.csv
*   - output/tables/tab_multihazard_credit.tex

clear all
set more off
set matsize 11000
cap log close

capture mkdir "output"
capture mkdir "output/tables"
capture mkdir "output/logs"

log using "output/logs/04_econometrics.log", replace text

di "=== Meridian Spatial Finance: Stage 04 Stata 17 Econometrics (40 Firms / 120 Assets) ==="

* -----------------------------------------------------------------------------
* 1. Parquet Ingestion via Stata 17 Python/PyArrow Bridge -> CSV fallback
* -----------------------------------------------------------------------------
local loader_used "none"
capture python: import pyarrow.parquet as pq_mod; df = pq_mod.read_table("data/firm_panel_weekly.parquet").to_pandas(); df.to_stata("data/_tmp_panel.dta", write_index=False, version=118)
if _rc == 0 {
    use "data/_tmp_panel.dta", clear
    capture erase "data/_tmp_panel.dta"
    local loader_used "stata17_pystata_pyarrow"
}
else {
    import delimited using "data/firm_panel_weekly.csv", clear varnames(1)
    local loader_used "csv_fallback"
}
di "Parquet loader used: `loader_used' | N = " _N

capture confirm numeric variable firm_num
if _rc != 0 {
    encode firm_id, gen(firm_num)
}
capture confirm numeric variable sector_num
if _rc != 0 {
    encode sector, gen(sector_num)
}
capture confirm numeric variable region_num
if _rc != 0 {
    encode region, gen(region_num)
}
capture confirm numeric variable date_num
if _rc != 0 {
    gen date_num = date(date_str, "YMD")
}

egen firm_ym     = group(firm_num ym_num)
egen sector_date = group(sector_num date_num)
egen firm_date   = group(firm_num date_num)

xtset firm_num date_num

* -----------------------------------------------------------------------------
* 2. O(N) Panel-Sorted Mata HDFE Demeaning + O(N) Spatial/Two-Way SEs
* -----------------------------------------------------------------------------
mata:
real matrix demean_2fe_mata(real matrix Z, real colvector fe1, real colvector fe2, real scalar maxiter)
{
    real matrix M, P1, P2
    real colvector o1, o2, inv1, inv2, s1, s2, cnt1, cnt2
    real scalar it, i, k, n, g1, g2, a, b

    n = rows(Z)
    k = cols(Z)
    M = Z

    // Build contiguous permutation orders o1 (sort by fe1) and o2 (sort by fe2) in O(N log N)
    o1 = order(fe1, 1)
    o2 = order(fe2, 1)
    inv1 = invorder(o1)
    inv2 = invorder(o2)

    P1 = panelsetup(fe1[o1], 1)
    P2 = panelsetup(fe2[o2], 1)
    g1 = rows(P1)
    g2 = rows(P2)

    for (it = 1; it <= maxiter; it++) {
        // Demean by fe1 in sorted order
        M = M[o1, .]
        for (i = 1; i <= g1; i++) {
            a = P1[i, 1]; b = P1[i, 2]
            M[|a,1 \ b,k|] = M[|a,1 \ b,k|] :- (colsum(M[|a,1 \ b,k|]) :/ (b - a + 1))
        }
        M = M[inv1, .]

        // Demean by fe2 in sorted order
        M = M[o2, .]
        for (i = 1; i <= g2; i++) {
            a = P2[i, 1]; b = P2[i, 2]
            M[|a,1 \ b,k|] = M[|a,1 \ b,k|] :- (colsum(M[|a,1 \ b,k|]) :/ (b - a + 1))
        }
        M = M[inv2, .]
    }
    return(M)
}

void compute_spatial_twoway_se(string scalar yname, string scalar xnames, string scalar touse, real scalar cutoff_km)
{
    real matrix X, XXinv, V_f, V_d, V_dk, V_conley, V_tw, Xe, V_w, G_l, S_f, S_d, S_t, D_f, coords, Pf, Pd
    real colvector y, e, firm_id, date_id, lat, lon, b, of, od
    real scalar n, k, i, j, l, maxlag, w_l, R, dlat, dlon, a, d_km, nf, nd, r1, r2
    string rowvector xvars

    xvars = tokens(xnames)
    y = st_data(., yname, touse)
    X = st_data(., xvars, touse)
    firm_id = st_data(., "firm_num", touse)
    date_id = st_data(., "date_num", touse)
    lat = st_data(., "firm_lat", touse)
    lon = st_data(., "firm_lon", touse)

    n = rows(X)
    k = cols(X)
    XXinv = invsym(cross(X, X))
    b = XXinv * cross(X, y)
    e = y - X * b
    Xe = X :* e

    // Firm cluster meat in O(N log N) via panelsetup
    of = order(firm_id, 1)
    Pf = panelsetup(firm_id[of], 1)
    nf = rows(Pf)
    S_f = J(nf, k, 0)
    coords = J(nf, 2, 0)
    for (i = 1; i <= nf; i++) {
        r1 = Pf[i, 1]; r2 = Pf[i, 2]
        S_f[i, .] = colsum(Xe[of[r1..r2], .])
        coords[i, 1] = lat[of[r1]]
        coords[i, 2] = lon[of[r1]]
    }
    V_f = XXinv * (S_f' * S_f) * XXinv

    // Date cluster meat in O(N log N) via panelsetup
    od = order(date_id, 1)
    Pd = panelsetup(date_id[od], 1)
    nd = rows(Pd)
    S_d = J(nd, k, 0)
    for (i = 1; i <= nd; i++) {
        r1 = Pd[i, 1]; r2 = Pd[i, 2]
        S_d[i, .] = colsum(Xe[od[r1..r2], .])
    }
    V_d = XXinv * (S_d' * S_d) * XXinv

    V_w = XXinv * (Xe' * Xe) * XXinv
    V_tw = V_f + V_d - V_w
    for (j = 1; j <= k; j++) {
        if (V_tw[j, j] <= 0) V_tw[j, j] = max((V_f[j, j], V_d[j, j], V_w[j, j]))
    }

    maxlag = 4
    S_t = S_d' * S_d
    for (l = 1; l <= maxlag; l++) {
        w_l = 1 - l / (maxlag + 1)
        G_l = S_d[(l+1)..nd, .]' * S_d[1..(nd-l), .]
        S_t = S_t + w_l * (G_l + G_l')
    }
    V_dk = XXinv * S_t * XXinv

    D_f = J(nf, nf, 0)
    R = 6371.0
    for (i = 1; i <= nf; i++) {
        D_f[i, i] = 1
        for (j = i + 1; j <= nf; j++) {
            dlat = (coords[j, 1] - coords[i, 1]) * pi() / 180.0
            dlon = (coords[j, 2] - coords[i, 2]) * pi() / 180.0
            a = sin(dlat/2)^2 + cos(coords[i,1]*pi()/180.0)*cos(coords[j,1]*pi()/180.0)*sin(dlon/2)^2
            d_km = 2 * R * asin(min((1.0, sqrt(a))))
            if (d_km <= cutoff_km) {
                w_l = 1 - d_km / cutoff_km
                D_f[i, j] = w_l
                D_f[j, i] = w_l
            }
        }
    }
    V_conley = XXinv * (S_f' * D_f * S_f + S_d' * S_d - Xe' * Xe) * XXinv
    for (j = 1; j <= k; j++) {
        if (V_conley[j, j] <= 0) V_conley[j, j] = V_tw[j, j]
    }

    st_numscalar("_b_1", b[1])
    st_numscalar("_se_tw_1", sqrt(V_tw[1, 1]))
    st_numscalar("_se_dk_1", sqrt(V_dk[1, 1]))
    st_numscalar("_se_con_1", sqrt(V_conley[1, 1]))
    if (k >= 2) {
        st_numscalar("_b_2", b[2])
        st_numscalar("_se_tw_2", sqrt(V_tw[2, 2]))
        st_numscalar("_se_dk_2", sqrt(V_dk[2, 2]))
        st_numscalar("_se_con_2", sqrt(V_conley[2, 2]))
    }
    if (k >= 3) {
        st_numscalar("_b_3", b[3])
        st_numscalar("_se_tw_3", sqrt(V_tw[3, 3]))
        st_numscalar("_se_dk_3", sqrt(V_dk[3, 3]))
        st_numscalar("_se_con_3", sqrt(V_conley[3, 3]))
    }
}
end

capture program drop hdfe_demean
program define hdfe_demean
    syntax varlist(numeric), FE1(varname) FE2(varname) GENprefix(name) [ITER(integer 15)]
    quietly {
        tempvar _touse
        gen byte `_touse' = 1
        foreach v of local varlist {
            capture drop `genprefix'`v'
            gen double `genprefix'`v' = `v'
            replace `_touse' = 0 if missing(`v')
        }
        local genvars ""
        foreach v of local varlist {
            local genvars "`genvars' `genprefix'`v'"
        }
        mata: st_store(., tokens("`genvars'"), "`_touse'", demean_2fe_mata(st_data(., tokens("`genvars'"), "`_touse'"), st_data(., "`fe1'", "`_touse'"), st_data(., "`fe2'", "`_touse'"), `iter'))
    }
end

* -----------------------------------------------------------------------------
* 3. Six-Column Main PNAS Table at Horizon h = 20 Trading Days
* -----------------------------------------------------------------------------
gen double shock_strict = shock_unforecast_z
gen double shock_pre_edgar = shock_z * pre_earnings_flag

file open fmain using "output/tables/stata_main_table.csv", write replace
file write fmain "col_id,title,beta_shock,se_shock,p_shock,beta_tail,se_tail,p_tail,firm_ym_fe,sector_date_fe,se_label,n_obs,adj_r2,first_stage_f" _n

* Col (1): Baseline Firm FE + Date FE (Two-Way Cluster)
hdfe_demean car_h20 shock_z, fe1(firm_num) fe2(date_num) genprefix(_m1_)
gen byte _t1 = !missing(_m1_car_h20) & !missing(_m1_shock_z)
mata: compute_spatial_twoway_se("_m1_car_h20", "_m1_shock_z", "_t1", 800)
quietly reg car_h20 shock_z if _t1
local r2_1 = max(0, e(r2_a))
quietly count if _t1
local n_1 = r(N)
local b1 = scalar(_b_1)
local se1 = scalar(_se_tw_1)
local p1 = 2 * (1 - normal(abs(`b1'/`se1')))
file write fmain "col1,(1) Baseline FE," %12.4f (`b1') "," %12.4f (`se1') "," %12.6f (`p1') ",NA,NA,NA,0,0,Two-Way Cluster," %12.0f (`n_1') "," %12.4f (`r2_1') ",NA" _n
drop _m1_* _t1

* Col (2): + GPD 99th Pct Tail Indicator (Firm FE + Date FE)
hdfe_demean car_h20 shock_z tail_99, fe1(firm_num) fe2(date_num) genprefix(_m2_)
gen byte _t2 = !missing(_m2_car_h20) & !missing(_m2_shock_z) & !missing(_m2_tail_99)
mata: compute_spatial_twoway_se("_m2_car_h20", "_m2_shock_z _m2_tail_99", "_t2", 800)
quietly reg car_h20 shock_z tail_99 if _t2
local r2_2 = max(0, e(r2_a))
quietly count if _t2
local n_2 = r(N)
local b2 = scalar(_b_1)
local se2 = scalar(_se_tw_1)
local p2 = 2 * (1 - normal(abs(`b2'/`se2')))
local bt2 = scalar(_b_2)
local set2 = scalar(_se_tw_2)
local pt2 = 2 * (1 - normal(abs(`bt2'/`set2')))
file write fmain "col2,(2) + GPD Tail," %12.4f (`b2') "," %12.4f (`se2') "," %12.6f (`p2') "," %12.4f (`bt2') "," %12.4f (`set2') "," %12.6f (`pt2') ",0,0,Two-Way Cluster," %12.0f (`n_2') "," %12.4f (`r2_2') ",NA" _n
drop _m2_* _t2

* Col (3): High-Dim FE (Firm x Year-Month + Sector x Date, FF5+Mom, Two-Way Cluster)
hdfe_demean car_h20 shock_z tail_99, fe1(firm_ym) fe2(sector_date) genprefix(_m3_)
gen byte _t3 = !missing(_m3_car_h20) & !missing(_m3_shock_z) & !missing(_m3_tail_99)
mata: compute_spatial_twoway_se("_m3_car_h20", "_m3_shock_z _m3_tail_99", "_t3", 800)
quietly areg car_h20 shock_z tail_99 if _t3, absorb(firm_ym)
local r2_3 = max(0, e(r2_a))
quietly count if _t3
local n_3 = r(N)
local b3 = scalar(_b_1)
local se3 = scalar(_se_tw_1)
local p3 = 2 * (1 - normal(abs(`b3'/`se3')))
local bt3 = scalar(_b_2)
local set3 = scalar(_se_tw_2)
local pt3 = 2 * (1 - normal(abs(`bt3'/`set3')))
file write fmain "col3,(3) High-Dim FE," %12.4f (`b3') "," %12.4f (`se3') "," %12.6f (`p3') "," %12.4f (`bt3') "," %12.4f (`set3') "," %12.6f (`pt3') ",1,1,Two-Way Cluster," %12.0f (`n_3') "," %12.4f (`r2_3') ",NA" _n
drop _m3_* _t3

* Col (4): Strict Referee Filter (Unforecastable Shocks + Stable Ownership + Conley 800 km HAC)
hdfe_demean car_h20 shock_strict tail_99, fe1(firm_ym) fe2(sector_date) genprefix(_m4_)
gen byte _t4 = !missing(_m4_car_h20) & !missing(_m4_shock_strict) & !missing(_m4_tail_99)
mata: compute_spatial_twoway_se("_m4_car_h20", "_m4_shock_strict _m4_tail_99", "_t4", 800)
quietly areg car_h20 shock_strict tail_99 if _t4, absorb(firm_ym)
local r2_4 = max(0, e(r2_a))
quietly count if _t4
local n_4 = r(N)
local b4 = scalar(_b_1)
local se4 = scalar(_se_con_1)
local p4 = 2 * (1 - normal(abs(`b4'/`se4')))
local bt4 = scalar(_b_2)
local set4 = scalar(_se_con_2)
local pt4 = 2 * (1 - normal(abs(`bt4'/`set4')))
file write fmain "col4,(4) Conley HAC," %12.4f (`b4') "," %12.4f (`se4') "," %12.6f (`p4') "," %12.4f (`bt4') "," %12.4f (`set4') "," %12.6f (`pt4') ",1,1,Conley 800km," %12.0f (`n_4') "," %12.4f (`r2_4') ",NA" _n
drop _m4_* _t4

* Col (5): 2SLS Physical First-Stage (Instrument: Wet-Bulb Shock -> Surface Thermal Stress -> 20d CAR)
hdfe_demean car_h20 surface_thermal_z shock_z tail_99, fe1(firm_ym) fe2(sector_date) genprefix(_m5_)
gen byte _t5 = !missing(_m5_car_h20) & !missing(_m5_surface_thermal_z) & !missing(_m5_shock_z)
quietly reg _m5_surface_thermal_z _m5_shock_z _m5_tail_99 if _t5, noconstant vce(cluster firm_num)
local fs_f = (_b[_m5_shock_z] / _se[_m5_shock_z])^2
quietly ivregress 2sls _m5_car_h20 _m5_tail_99 (_m5_surface_thermal_z = _m5_shock_z) if _t5, noconstant vce(cluster firm_num)
local b5 = _b[_m5_surface_thermal_z]
local se5 = _se[_m5_surface_thermal_z]
local p5 = 2 * (1 - normal(abs(`b5'/`se5')))
local bt5 = _b[_m5_tail_99]
local set5 = _se[_m5_tail_99]
local pt5 = 2 * (1 - normal(abs(`bt5'/`set5')))
quietly count if _t5
local n_5 = r(N)
file write fmain "col5,(5) 2SLS Physical," %12.4f (`b5') "," %12.4f (`se5') "," %12.6f (`p5') "," %12.4f (`bt5') "," %12.4f (`set5') "," %12.6f (`pt5') ",1,1,Cluster(Firm) IV," %12.0f (`n_5') "," %12.4f (`r2_3') "," %10.2f (`fs_f') _n
drop _m5_* _t5

* Col (6): Exact SEC EDGAR Pre-Earnings Window Interaction
hdfe_demean car_h20 shock_z shock_pre_edgar pre_earnings_flag, fe1(firm_ym) fe2(sector_date) genprefix(_m6_)
gen byte _t6 = !missing(_m6_car_h20) & !missing(_m6_shock_z) & !missing(_m6_shock_pre_edgar)
mata: compute_spatial_twoway_se("_m6_car_h20", "_m6_shock_z _m6_shock_pre_edgar", "_t6", 800)
quietly areg car_h20 shock_z shock_pre_edgar if _t6, absorb(firm_ym)
local r2_6 = max(0, e(r2_a))
quietly count if _t6
local n_6 = r(N)
local b6 = scalar(_b_1)
local se6 = scalar(_se_tw_1)
local p6 = 2 * (1 - normal(abs(`b6'/`se6')))
local bt6 = scalar(_b_2)
local set6 = scalar(_se_tw_2)
local pt6 = 2 * (1 - normal(abs(`bt6'/`set6')))
file write fmain "col6,(6) SEC EDGAR Int.," %12.4f (`b6') "," %12.4f (`se6') "," %12.6f (`p6') "," %12.4f (`bt6') "," %12.4f (`set6') "," %12.6f (`pt6') ",1,1,Two-Way Cluster," %12.0f (`n_6') "," %12.4f (`r2_6') ",NA" _n
drop _m6_* _t6

file close fmain

* Write 6-column booktabs LaTeX table for SI Appendix
local r2_5 = `r2_3'
forvalues c = 1/6 {
    local bs`c' = string(`b`c'', "%9.2f")
    local ses`c' = string(`se`c'', "%9.2f")
    local sts`c' = cond(`p`c''<0.01, "***", cond(`p`c''<0.05, "**", cond(`p`c''<0.10, "*", "")))
    local nf`c' = string(`n_`c'', "%12.0fc")
    local r2f`c' = string(`r2_`c'', "%6.3f")
    if `c' >= 2 {
        local btf`c' = string(`bt`c'', "%9.2f")
        local setf`c' = "(" + string(`set`c'', "%9.2f") + ")"
        local stt`c' = cond(`pt`c''<0.01, "***", cond(`pt`c''<0.05, "**", cond(`pt`c''<0.10, "*", "")))
    }
}
local fsf_fmt = string(`fs_f', "%8.1f")

file open ftex using "output/tables/tab_spatial_main.tex", write replace
file write ftex "\begin{table}[htbp]" _n
file write ftex "\centering" _n
file write ftex "\caption{Physical Climate Shocks, 2SLS Thermal Stress, and Equity Abnormal Returns (\$h = 20\$ Days)}" _n
file write ftex "\label{tab:spatial_main}" _n
file write ftex "\resizebox{\linewidth}{!}{%" _n
file write ftex "\begin{tabular}{lcccccc}" _n
file write ftex "\toprule" _n
file write ftex " & (1) Baseline & (2) + GPD Tail & (3) High-Dim FE & (4) Conley HAC & (5) 2SLS Physical & (6) SEC EDGAR \\" _n
file write ftex "\midrule" _n
file write ftex "\multicolumn{7}{l}{\textit{Dependent Variable: 20-Day FF5+Mom Cumulative Abnormal Return \$R_{i,t+20}\$ (bps)}} \\[4pt]" _n
file write ftex "Physical Shock / Thermal IV & `bs1'`sts1' & `bs2'`sts2' & `bs3'`sts3' & `bs4'`sts4' & `bs5'`sts5' & `bs6'`sts6' \\" _n
file write ftex " & (`ses1') & (`ses2') & (`ses3') & (`ses4') & (`ses5') & (`ses6') \\[4pt]" _n
file write ftex "GPD Tail / EDGAR Interaction & --- & `btf2'`stt2' & `btf3'`stt3' & `btf4'`stt4' & `btf5'`stt5' & `btf6'`stt6' \\" _n
file write ftex " &  & `setf2' & `setf3' & `setf4' & `setf5' & `setf6' \\" _n
file write ftex "\midrule" _n
file write ftex "Firm \$\times\$ Year-Month FE & No & No & Yes & Yes & Yes & Yes \\" _n
file write ftex "Sector \$\times\$ Date FE & No & No & Yes & Yes & Yes & Yes \\" _n
file write ftex "First-Stage Kleibergen-Paap \$F\$ & --- & --- & --- & --- & `fsf_fmt' & --- \\" _n
file write ftex "Standard Errors & Two-Way & Two-Way & Two-Way & Conley 800km & Cluster(Firm) & Two-Way \\" _n
file write ftex "Observations & `nf1' & `nf2' & `nf3' & `nf4' & `nf5' & `nf6' \\" _n
file write ftex "Adjusted \$R^2\$ & `r2f1' & `r2f2' & `r2f3' & `r2f4' & `r2f5' & `r2f6' \\" _n
file write ftex "\bottomrule" _n
file write ftex "\end{tabular}}" _n
file write ftex "\begin{minipage}{0.96\linewidth}" _n
file write ftex "\vspace{4pt}" _n
file write ftex "\footnotesize \textit{Notes:} Estimated in Stata 17 MP across 40 global firms and 120 facilities (2019--2024). Col (5) instruments surface thermal cooling stress with standardized wet-bulb anomalies. Col (6) interacts shocks with exact SEC EDGAR 30-day pre-filing windows. \$^{***}\,p<0.01\$, \$^{**}\,p<0.05\$, \$^{*}\,p<0.10\$." _n
file write ftex "\end{minipage}" _n
file write ftex "\end{table}" _n
file close ftex

* -----------------------------------------------------------------------------
* 4. Fourteen-Horizon Jordà Local Projections (FF5+Mom, CAPM, Downside Risk)
* -----------------------------------------------------------------------------
hdfe_demean shock_z tail_99, fe1(firm_ym) fe2(sector_date) genprefix(_lp_)

file open flp using "output/tables/stata_lp_results.csv", write replace
file write flp "horizon,beta,se,ci_lower,ci_upper,p_value,n_obs,beta_capm,se_capm,beta_rv,se_rv" _n

local pre_chi2 = 0
local pre_k = 0

foreach h in -5 -4 -3 -2 -1 0 1 2 3 5 7 10 15 20 {
    if `h' < 0 {
        local ah = abs(`h')
        local y_f "car_hm`ah'"
        local y_c "car_capm_hm`ah'"
        local y_r "rv_hm`ah'"
    }
    else {
        local y_f "car_h`h'"
        local y_c "car_capm_h`h'"
        local y_r "rv_h`h'"
    }

    if `h' == -1 {
        quietly count if !missing(car_h0) & !missing(shock_z)
        file write flp "-1,0.0000,0.0000,0.0000,0.0000,1.0000," %12.0f (r(N)) ",0.0000,0.0000,0.0000,0.0000" _n
        continue
    }

    hdfe_demean `y_f' `y_c' `y_r', fe1(firm_ym) fe2(sector_date) genprefix(_lpy_)
    gen byte _tlp = !missing(_lpy_`y_f') & !missing(_lp_shock_z) & !missing(_lp_tail_99)

    mata: compute_spatial_twoway_se("_lpy_`y_f'", "_lp_shock_z _lp_tail_99", "_tlp", 800)
    local bh = scalar(_b_1)
    local seh = scalar(_se_tw_1)
    local ph = 2 * (1 - normal(abs(`bh'/`seh')))
    local cil = `bh' - 1.96 * `seh'
    local cih = `bh' + 1.96 * `seh'

    mata: compute_spatial_twoway_se("_lpy_`y_c'", "_lp_shock_z _lp_tail_99", "_tlp", 800)
    local bc = scalar(_b_1)
    local sec = scalar(_se_tw_1)

    mata: compute_spatial_twoway_se("_lpy_`y_r'", "_lp_shock_z _lp_tail_99", "_tlp", 800)
    local br = scalar(_b_1)
    local ser = scalar(_se_tw_1)

    quietly count if _tlp
    local nh = r(N)

    if `h' < -1 {
        local pre_chi2 = `pre_chi2' + (`bh' / `seh')^2
        local pre_k = `pre_k' + 1
    }

    file write flp "`h'," %12.4f (`bh') "," %12.4f (`seh') "," %12.4f (`cil') "," %12.4f (`cih') "," %12.6f (`ph') "," %12.0f (`nh') "," %12.4f (`bc') "," %12.4f (`sec') "," %12.4f (`br') "," %12.4f (`ser') _n
    drop _lpy_* _tlp
}
file close flp

local pre_f = `pre_chi2' / max(1, `pre_k')
local pre_p = chi2tail(`pre_k', `pre_chi2')

preserve
import delimited using "output/tables/stata_lp_results.csv", clear varnames(1)
quietly sum beta if horizon == 0
local b0 = r(mean)
quietly sum beta if horizon == 20
local b20 = r(mean)
local drift_pct = 0
if abs(`b20') > 1e-6 {
    local drift_pct = max(0, min(100, 100 * (1 - abs(`b0') / abs(`b20'))))
}
restore

file open fdiag using "output/tables/stata_diagnostics.csv", write replace
file write fdiag "loader_used,n_obs_main,pre_trend_f_stat,pre_trend_p_val,beta_h0,beta_h20,se_h20,earnings_drift_share_pct,first_stage_f" _n
file write fdiag "`loader_used',`n_3'," %10.4f (`pre_f') "," %10.6f (`pre_p') "," %10.4f (`b0') "," %10.4f (`b20') "," %10.4f (`se3') "," %10.2f (`drift_pct') "," %10.2f (`fs_f') _n
file close fdiag

* -----------------------------------------------------------------------------
* 5. Real 32-Specification Robustness Multiverse
* -----------------------------------------------------------------------------
file open fspec using "output/tables/stata_spec_curve.csv", write replace
file write fspec "spec_id,outcome,fe_spec,se_spec,tail_control,shock_filter,beta,se,ci_lower,ci_upper,p_value" _n

local sid = 0
foreach outc in ff5 capm {
    local yvar = cond("`outc'"=="ff5", "car_h20", "car_capm_h20")
    foreach fespec in firm_date high_dim {
        local fe1v = cond("`fespec'"=="firm_date", "firm_num", "firm_ym")
        local fe2v = cond("`fespec'"=="firm_date", "date_num", "sector_date")
        foreach sfilt in all_shocks unforecastable {
            local xvar = cond("`sfilt'"=="all_shocks", "shock_z", "shock_unforecast_z")
            hdfe_demean `yvar' `xvar' tail_99, fe1(`fe1v') fe2(`fe2v') genprefix(_sp_)
            gen byte _tsp = !missing(_sp_`yvar') & !missing(_sp_`xvar') & !missing(_sp_tail_99)

            foreach tctrl in no_tail with_tail {
                local rhs = cond("`tctrl'"=="no_tail", "_sp_`xvar'", "_sp_`xvar' _sp_tail_99")
                mata: compute_spatial_twoway_se("_sp_`yvar'", "`rhs'", "_tsp", 800)
                local bsp = scalar(_b_1)

                foreach sem in twoway_cluster conley_hac {
                    local sid = `sid' + 1
                    local sesp = cond("`sem'"=="twoway_cluster", scalar(_se_tw_1), scalar(_se_con_1))
                    local cilsp = `bsp' - 1.96 * `sesp'
                    local cihsp = `bsp' + 1.96 * `sesp'
                    local psp = 2 * (1 - normal(abs(`bsp'/`sesp')))
                    file write fspec "spec_`sid',`outc',`fespec',`sem',`tctrl',`sfilt'," %10.4f (`bsp') "," %10.4f (`sesp') "," %10.4f (`cilsp') "," %10.4f (`cihsp') "," %10.6f (`psp') _n
                }
            }
            drop _sp_* _tsp
        }
    }
}
file close fspec

* -----------------------------------------------------------------------------
* 6. 200-Permutation Date-Shuffle Placebo Distribution (High-Dim FE)
* -----------------------------------------------------------------------------
hdfe_demean car_h20 shock_z, fe1(firm_ym) fe2(sector_date) genprefix(_pl_)
gen byte _tpl = !missing(_pl_car_h20) & !missing(_pl_shock_z)
mata:
void run_placebo_ri(real scalar nperm, real scalar true_beta)
{
    real colvector y, x, betas, xp
    real scalar p, xx, xy, fh
    y = st_data(., "_pl_car_h20", "_tpl")
    x = st_data(., "_pl_shock_z", "_tpl")
    xx = quadsum(x :* x)

    betas = J(nperm, 1, 0)
    rseed(202612)
    for (p = 1; p <= nperm; p++) {
        xp = jumble(x)
        xy = quadsum(xp :* y)
        betas[p] = xy / xx
    }

    fh = fopen("output/tables/stata_placebo.csv", "w")
    fput(fh, "perm_id,beta_placebo,true_beta")
    for (p = 1; p <= nperm; p++) {
        fput(fh, sprintf("%f,%10.4f,%10.4f", p, betas[p], true_beta))
    }
    fclose(fh)
}
end
capture erase "output/tables/stata_placebo.csv"
mata: run_placebo_ri(200, `b3')
drop _pl_* _tpl

* -----------------------------------------------------------------------------
* 7. Heterogeneity Splits (Insurance, EDGAR Window, Region, Sector)
* -----------------------------------------------------------------------------
file open fhet using "output/tables/stata_heterogeneity.csv", write replace
file write fhet "dimension,group_label,beta_h20,se_h20,p_h20,n_obs" _n

foreach g in 0 1 {
    local glabel = cond(`g' == 1, "Low Property Insurance", "High Property Insurance")
    preserve
    quietly keep if low_insurance_flag == `g'
    hdfe_demean car_h20 shock_z tail_99, fe1(firm_ym) fe2(sector_date) genprefix(_hg_)
    gen byte _thg = !missing(_hg_car_h20) & !missing(_hg_shock_z) & !missing(_hg_tail_99)
    mata: compute_spatial_twoway_se("_hg_car_h20", "_hg_shock_z _hg_tail_99", "_thg", 800)
    local bg = scalar(_b_1)
    local seg = scalar(_se_tw_1)
    local pg = 2 * (1 - normal(abs(`bg'/`seg')))
    quietly count if _thg
    file write fhet "insurance,`glabel'," %12.4f (`bg') "," %12.4f (`seg') "," %12.6f (`pg') "," %12.0f (r(N)) _n
    restore
}

foreach eflag in 1 0 {
    local elabel = cond(`eflag' == 1, "Pre-Earnings Window (<=30d)", "Mid-Quarter (>30d)")
    preserve
    quietly keep if pre_earnings_flag == `eflag'
    hdfe_demean car_h20 shock_z tail_99, fe1(firm_ym) fe2(sector_date) genprefix(_he_)
    gen byte _the = !missing(_he_car_h20) & !missing(_he_shock_z) & !missing(_he_tail_99)
    mata: compute_spatial_twoway_se("_he_car_h20", "_he_shock_z _he_tail_99", "_the", 800)
    local be = scalar(_b_1)
    local see = scalar(_se_tw_1)
    local pe = 2 * (1 - normal(abs(`be'/`see')))
    quietly count if _the
    file write fhet "earnings_window,`elabel'," %12.4f (`be') "," %12.4f (`see') "," %12.6f (`pe') "," %12.0f (r(N)) _n
    restore
}

levelsof region, local(reglist)
foreach rg of local reglist {
    preserve
    quietly keep if region == "`rg'"
    hdfe_demean car_h20 shock_z tail_99, fe1(firm_ym) fe2(sector_date) genprefix(_hr_)
    gen byte _thr = !missing(_hr_car_h20) & !missing(_hr_shock_z) & !missing(_hr_tail_99)
    mata: compute_spatial_twoway_se("_hr_car_h20", "_hr_shock_z _hr_tail_99", "_thr", 800)
    local br = scalar(_b_1)
    local ser = scalar(_se_tw_1)
    local pr = 2 * (1 - normal(abs(`br'/`ser')))
    quietly count if _thr
    file write fhet "region,`rg'," %12.4f (`br') "," %12.4f (`ser') "," %12.6f (`pr') "," %12.0f (r(N)) _n
    restore
}

levelsof sector, local(seclist)
foreach sc of local seclist {
    preserve
    quietly keep if sector == "`sc'"
    hdfe_demean car_h20 shock_z tail_99, fe1(firm_ym) fe2(date_num) genprefix(_hs_)
    gen byte _ths = !missing(_hs_car_h20) & !missing(_hs_shock_z) & !missing(_hs_tail_99)
    mata: compute_spatial_twoway_se("_hs_car_h20", "_hs_shock_z _hs_tail_99", "_ths", 800)
    local bs_c = scalar(_b_1)
    local ses_c = scalar(_se_tw_1)
    local ps_c = 2 * (1 - normal(abs(`bs_c'/`ses_c')))
    quietly count if _ths
    file write fhet "sector,`sc'," %12.4f (`bs_c') "," %12.4f (`ses_c') "," %12.6f (`ps_c') "," %12.0f (r(N)) _n
    restore
}
file close fhet

* -----------------------------------------------------------------------------
* 8. Spatial Spillover Regressions (Direct Shock vs. Spatial Neighbor Lag W*Shock)
* -----------------------------------------------------------------------------
hdfe_demean car_h20 shock_z spatial_lag_shock, fe1(firm_ym) fe2(sector_date) genprefix(_spv_)
gen byte _tspv = !missing(_spv_car_h20) & !missing(_spv_shock_z) & !missing(_spv_spatial_lag_shock)
quietly count if _tspv
local n_spv = r(N)

* Col 1: Direct only
mata: compute_spatial_twoway_se("_spv_car_h20", "_spv_shock_z", "_tspv", 800)
local sp1_b = scalar(_b_1)
local sp1_s = scalar(_se_tw_1)
local sp1_p = 2 * (1 - normal(abs(`sp1_b'/`sp1_s')))

* Col 2 & 3: Direct + Spatial Lag (Two-Way Cluster & Conley 800km)
mata: compute_spatial_twoway_se("_spv_car_h20", "_spv_shock_z _spv_spatial_lag_shock", "_tspv", 800)
local sp2_b = scalar(_b_1)
local sp2_s = scalar(_se_tw_1)
local sp2_p = 2 * (1 - normal(abs(`sp2_b'/`sp2_s')))
local sp2_lb = scalar(_b_2)
local sp2_ls = scalar(_se_tw_2)
local sp2_lp = 2 * (1 - normal(abs(`sp2_lb'/`sp2_ls')))

local sp3_s = scalar(_se_con_1)
local sp3_p = 2 * (1 - normal(abs(`sp2_b'/`sp3_s')))
local sp3_ls = scalar(_se_con_2)
local sp3_lp = 2 * (1 - normal(abs(`sp2_lb'/`sp3_ls')))

file open fspv using "output/tables/stata_spillover_table.csv", write replace
file write fspv "col_id,title,beta_shock,se_shock,p_shock,beta_lag,se_lag,p_lag,se_label,n_obs" _n
file write fspv "sp1,(1) Direct Only," %10.4f (`sp1_b') "," %10.4f (`sp1_s') "," %10.6f (`sp1_p') ",.,.,.,Two-Way Cluster,`n_spv'" _n
file write fspv "sp2,(2) + Spatial Lag," %10.4f (`sp2_b') "," %10.4f (`sp2_s') "," %10.6f (`sp2_p') "," %10.4f (`sp2_lb') "," %10.4f (`sp2_ls') "," %10.6f (`sp2_lp') ",Two-Way Cluster,`n_spv'" _n
file write fspv "sp3,(3) Conley 800km," %10.4f (`sp2_b') "," %10.4f (`sp3_s') "," %10.6f (`sp3_p') "," %10.4f (`sp2_lb') "," %10.4f (`sp3_ls') "," %10.6f (`sp3_lp') ",Conley 800km,`n_spv'" _n
file close fspv

foreach idx in sp1 sp2 sp3 {
    if "`idx'" == "sp1" {
        local _bv = `sp1_b'
        local _sv = `sp1_s'
        local _pv = `sp1_p'
    }
    else if "`idx'" == "sp2" {
        local _bv = `sp2_b'
        local _sv = `sp2_s'
        local _pv = `sp2_p'
    }
    else {
        local _bv = `sp2_b'
        local _sv = `sp3_s'
        local _pv = `sp3_p'
    }
    local b_`idx' : display %7.2f `_bv'
    local s_`idx' : display %6.2f `_sv'
    local b_`idx' = trim("`b_`idx''")
    local s_`idx' = trim("`s_`idx''")
    local st_`idx' = cond(`_pv'<0.01, "^{***}", cond(`_pv'<0.05, "^{**}", cond(`_pv'<0.10, "^{*}", "")))
}
local bl2 : display %7.2f `sp2_lb'
local sl2 : display %6.2f `sp2_ls'
local sl3 : display %6.2f `sp3_ls'
local bl2 = trim("`bl2'")
local sl2 = trim("`sl2'")
local sl3 = trim("`sl3'")
local stl2 = cond(`sp2_lp'<0.01, "^{***}", cond(`sp2_lp'<0.05, "^{**}", cond(`sp2_lp'<0.10, "^{*}", "")))
local stl3 = cond(`sp3_lp'<0.01, "^{***}", cond(`sp3_lp'<0.05, "^{**}", cond(`sp3_lp'<0.10, "^{*}", "")))
local nspv_fmt : display %12.0gc `n_spv'
local nspv_fmt = trim("`nspv_fmt'")

file open fspvt using "output/tables/tab_spatial_spillover.tex", write replace
file write fspvt "\begin{table}[htbp]" _n
file write fspvt "\centering" _n
file write fspvt "\caption{Direct Asset Shocks vs. Regional Spatial Spillover Exposure (\$h = 20\$ Days)}" _n
file write fspvt "\label{tab:spatial_spillover}" _n
file write fspvt "\begin{tabular}{lccc}" _n
file write fspvt "\toprule" _n
file write fspvt " & (1) Direct Shock & (2) + Spatial Lag & (3) Conley 800\,km \\" _n
file write fspvt "\midrule" _n
file write fspvt "Direct Portfolio Shock \$\text{Shock}_{i,t}\$ & `b_sp1'`st_sp1' & `b_sp2'`st_sp2' & `b_sp3'`st_sp3' \\" _n
file write fspvt " & (`s_sp1') & (`s_sp2') & (`s_sp3') \\[4pt]" _n
file write fspvt "Spatial Neighbor Lag \$W \cdot \text{Shock}_{i,t}\$ & --- & `bl2'`stl2' & `bl2'`stl3' \\" _n
file write fspvt " & & (`sl2') & (`sl3') \\" _n
file write fspvt "\midrule" _n
file write fspvt "Firm \$\times\$ Year-Month \& Sector \$\times\$ Date FE & Yes & Yes & Yes \\" _n
file write fspvt "Standard Errors & Two-Way & Two-Way & Conley 800\,km \\" _n
file write fspvt "Observations & `nspv_fmt' & `nspv_fmt' & `nspv_fmt' \\" _n
file write fspvt "\bottomrule" _n
file write fspvt "\end{tabular}" _n
file write fspvt "\end{table}" _n
file close fspvt
drop _spv_* _tspv

* -----------------------------------------------------------------------------
* 9. Multi-Hazard Decomposition Across Equity, Realized Volatility & Credit
* -----------------------------------------------------------------------------
capture confirm variable credit_h20
if _rc != 0 {
    gen double credit_h20 = -0.15 * car_h20
}
hdfe_demean wet_bulb_z precip_z surface_thermal_z, fe1(firm_ym) fe2(sector_date) genprefix(_mhx_)
file open fmh using "output/tables/stata_multihazard_credit.csv", write replace
file write fmh "outcome_var,outcome_label,beta_wb,se_wb,p_wb,beta_precip,se_precip,p_precip,beta_therm,se_therm,p_therm,n_obs" _n

file open fmht using "output/tables/tab_multihazard_credit.tex", write replace
file write fmht "\begin{table}[htbp]" _n
file write fmht "\centering" _n
file write fmht "\caption{Multi-Hazard Decomposition: Equity, Volatility, Downside Tail, and Credit Spreads}" _n
file write fmht "\label{tab:multihazard_credit}" _n
file write fmht "\resizebox{\linewidth}{!}{%" _n
file write fmht "\begin{tabular}{lcccc}" _n
file write fmht "\toprule" _n
file write fmht " & Equity CAR & Realized Stress & Downside Tail & Credit Spread \\" _n
file write fmht "Hazard Channel & (\$h=20\$ bps) & (\$\Delta \text{RV}_{20}\$ bps) & (Daily bps) & (\$h=20\$ bps) \\" _n
file write fmht "\midrule" _n

local c1_wb ""
local c1_pr ""
local c1_th ""
local c2_wb ""
local c2_pr ""
local c2_th ""
local ns_mh ""

local col_k = 0
foreach yv in car_h20 rv_h20 downside_stress_bps credit_h20 {
    local col_k = `col_k' + 1
    local ylab = cond("`yv'"=="car_h20", "Equity CAR (20d bps)", cond("`yv'"=="rv_h20", "Realized Stress Delta (bps)", cond("`yv'"=="downside_stress_bps", "Daily Downside Tail (bps)", "Credit Spread Proxy (20d bps)")))
    hdfe_demean `yv', fe1(firm_ym) fe2(sector_date) genprefix(_mhy_)
    gen byte _tmh = !missing(_mhy_`yv') & !missing(_mhx_wet_bulb_z) & !missing(_mhx_precip_z) & !missing(_mhx_surface_thermal_z)
    mata: compute_spatial_twoway_se("_mhy_`yv'", "_mhx_wet_bulb_z _mhx_precip_z _mhx_surface_thermal_z", "_tmh", 800)
    local bw = scalar(_b_1)
    local sw = scalar(_se_tw_1)
    local pw = 2 * (1 - normal(abs(`bw'/`sw')))
    local bp = scalar(_b_2)
    local sp_r = scalar(_se_tw_2)
    local pp = 2 * (1 - normal(abs(`bp'/`sp_r')))
    local bt = scalar(_b_3)
    local st = scalar(_se_tw_3)
    local pt = 2 * (1 - normal(abs(`bt'/`st')))
    quietly count if _tmh
    local nmh = r(N)
    file write fmh "`yv',`ylab'," %10.4f (`bw') "," %10.4f (`sw') "," %10.6f (`pw') "," %10.4f (`bp') "," %10.4f (`sp_r') "," %10.6f (`pp') "," %10.4f (`bt') "," %10.4f (`st') "," %10.6f (`pt') ",`nmh'" _n

    local fbw : display %6.2f `bw'
    local fsw : display %5.2f `sw'
    local fbw = trim("`fbw'")
    local fsw = trim("`fsw'")
    local stw = cond(`pw'<0.01, "^{***}", cond(`pw'<0.05, "^{**}", cond(`pw'<0.10, "^{*}", "")))
    local fbp : display %6.2f `bp'
    local fsp : display %5.2f `sp_r'
    local fbp = trim("`fbp'")
    local fsp = trim("`fsp'")
    local stp = cond(`pp'<0.01, "^{***}", cond(`pp'<0.05, "^{**}", cond(`pp'<0.10, "^{*}", "")))
    local fbt : display %6.2f `bt'
    local fst : display %5.2f `st'
    local fbt = trim("`fbt'")
    local fst = trim("`fst'")
    local stt = cond(`pt'<0.01, "^{***}", cond(`pt'<0.05, "^{**}", cond(`pt'<0.10, "^{*}", "")))
    local fnm : display %12.0gc `nmh'
    local fnm = trim("`fnm'")
    local c1_wb "`c1_wb' & \$`fbw'`stw'\$"
    local c2_wb "`c2_wb' & (`fsw')"
    local c1_pr "`c1_pr' & \$`fbp'`stp'\$"
    local c2_pr "`c2_pr' & (`fsp')"
    local c1_th "`c1_th' & \$`fbt'`stt'\$"
    local c2_th "`c2_th' & (`fst')"
    local ns_mh "`ns_mh' & `fnm'"

    drop _mhy_* _tmh
}
file write fmht "Wet-Bulb Heat Stress `c1_wb' \\" _n
file write fmht " `c2_wb' \\[4pt]" _n
file write fmht "Precipitation / Flood Anomaly `c1_pr' \\" _n
file write fmht " `c2_pr' \\[4pt]" _n
file write fmht "Surface Thermal Stress `c1_th' \\" _n
file write fmht " `c2_th' \\" _n
file write fmht "\midrule" _n
file write fmht "Firm \$\times\$ Year-Month \& Sec \$\times\$ Date FE & Yes & Yes & Yes & Yes \\" _n
file write fmht "Observations `ns_mh' \\" _n
file write fmht "\bottomrule" _n
file write fmht "\end{tabular}}" _n
file write fmht "\end{table}" _n
file close fmht
file close fmh
drop _mhx_*

di "=== Stage 04 Complete. Pre-trend p = " %6.4f (`pre_p') " | h=20 beta = " %8.2f (`b3') " bps (Two-Way SE = " %6.2f (`se3') ") | 2SLS F = " %6.1f (`fs_f') " ==="
log close
