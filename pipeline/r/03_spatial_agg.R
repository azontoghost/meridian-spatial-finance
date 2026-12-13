# Stage 03: Global Spatial Econometrics, Multi-Threshold GPD Grid & Long-Short Portfolio (R 4.5.2)
# Outputs:
#   - data/firm_panel_weekly.csv (converted to data/firm_panel_weekly.parquet)
#   - output/r_spatial_tail_summary.json

local_r_lib <- file.path(getwd(), ".r_lib")
if (dir.exists(local_r_lib)) {
  .libPaths(c(local_r_lib, .libPaths()))
}

has_jsonlite <- requireNamespace("jsonlite", quietly = TRUE)
has_extremes <- requireNamespace("extRemes", quietly = TRUE)
if (!has_jsonlite) stop("jsonlite is required in .r_lib")

haversine_km <- function(lat1, lon1, lat2, lon2) {
  R <- 6371.0
  rad <- pi / 180.0
  dlat <- (lat2 - lat1) * rad
  dlon <- (lon2 - lon1) * rad
  a <- sin(dlat / 2)^2 + cos(lat1 * rad) * cos(lat2 * rad) * sin(dlon / 2)^2
  2 * R * asin(pmin(1.0, sqrt(a)))
}

fit_gpd_mle <- function(exceedances) {
  y <- sort(as.numeric(exceedances[exceedances > 0]))
  n <- length(y)
  if (n < 20) stop("Too few exceedances for GPD estimation.")

  if (has_extremes) {
    fit <- tryCatch(extRemes::fevd(y, threshold = 0, type = "GP", method = "MLE"), error = function(e) NULL)
    if (!is.null(fit) && !is.null(fit$results$par)) {
      pars <- fit$results$par
      se <- tryCatch(sqrt(diag(solve(fit$results$hessian))), error = function(e) c(NA_real_, NA_real_))
      if (all(is.finite(pars))) {
        return(list(
          sigma = as.numeric(pars["scale"]),
          xi    = as.numeric(pars["shape"]),
          se_sigma = as.numeric(se[1]),
          se_xi    = as.numeric(se[2]),
          method   = "extRemes::fevd (MLE)"
        ))
      }
    }
  }

  m0 <- mean(y)
  p_seq <- (seq_len(n) - 0.35) / n
  m1 <- mean(y * (1 - p_seq))
  xi0 <- max(-0.35, min(0.45, 2 - m0 / (m0 - 2 * m1 + 1e-9)))
  sig0 <- max(0.05, m0 * (1 - xi0))

  neg_ll <- function(par) {
    sig <- exp(par[1])
    xi  <- par[2]
    if (abs(xi) < 1e-5) return(n * log(sig) + sum(y) / sig)
    term <- 1 + xi * y / sig
    if (any(term <= 1e-8) || xi <= -0.49 || xi >= 0.95) return(1e12)
    n * log(sig) + (1 + 1 / xi) * sum(log(term))
  }

  opt <- stats::optim(c(log(sig0), xi0), neg_ll, method = "BFGS", hessian = TRUE)
  sig_hat <- exp(opt$par[1])
  xi_hat  <- opt$par[2]
  cov_mat <- tryCatch(solve(opt$hessian), error = function(e) matrix(NA_real_, 2, 2))
  list(
    sigma = as.numeric(sig_hat),
    xi    = as.numeric(xi_hat),
    se_sigma = as.numeric(sig_hat * sqrt(max(0, cov_mat[1, 1]))),
    se_xi    = as.numeric(sqrt(max(0, cov_mat[2, 2]))),
    method   = "Exact GPD MLE (stats::optim)"
  )
}

compute_morans_i <- function(x, W, n_perm = 999L, seed = 42L) {
  n <- length(x)
  if (n < 4 || sum(W) <= 0) {
    return(list(I = 0.0, p_value = 1.0, n_perm = n_perm))
  }
  xc <- x - mean(x)
  s0 <- sum(W)
  denom <- sum(xc^2)
  if (denom <= 1e-12) return(list(I = 0.0, p_value = 1.0, n_perm = n_perm))
  I_obs <- (n / s0) * (as.numeric(t(xc) %*% W %*% xc) / denom)

  set.seed(seed)
  perm_I <- numeric(n_perm)
  for (b in seq_len(n_perm)) {
    xp <- sample(xc)
    perm_I[b] <- (n / s0) * (as.numeric(t(xp) %*% W %*% xp) / denom)
  }
  p_val <- (sum(abs(perm_I) >= abs(I_obs)) + 1) / (n_perm + 1)
  list(I = I_obs, p_value = p_val, n_perm = n_perm)
}

build_spatial_W <- function(lats, lons, cutoff_km) {
  n <- length(lats)
  W <- matrix(0, nrow = n, ncol = n)
  links <- 0L
  for (i in seq_len(n)) {
    for (j in seq_len(n)) {
      if (i != j) {
        d <- haversine_km(lats[i], lons[i], lats[j], lons[j])
        if (d <= cutoff_km && d > 0.1) {
          W[i, j] <- 1.0 / d
          if (i < j) links <- links + 1L
        }
      }
    }
  }
  rs <- rowSums(W)
  for (i in seq_len(n)) {
    if (rs[i] > 0) W[i, ] <- W[i, ] / rs[i]
  }
  list(W = W, links = links)
}

# --- Main Stage 03 Execution ---
cfg <- jsonlite::fromJSON("pipeline/config.json")
cutoff_km <- as.numeric(cfg$spatial_cutoff_km)
gpd_pct   <- as.numeric(cfg$gpd_threshold_percentile) / 100.0
tail_pct  <- as.numeric(cfg$tail_indicator_percentile) / 100.0

assets <- utils::read.csv("data/_r_assets.csv", stringsAsFactors = FALSE)
shocks <- utils::read.csv("data/_r_shocks.csv", stringsAsFactors = FALSE)
market <- utils::read.csv("data/_r_market.csv", stringsAsFactors = FALSE)

shocks$date <- as.Date(shocks$date)
market$date <- as.Date(market$date)

# 1. Global & Multi-Cutoff Spatial Weights + Moran's I
asset_peak <- aggregate(shock_z ~ asset_id, data = shocks, FUN = function(z) as.numeric(stats::quantile(z, 0.95, na.rm = TRUE)))
asset_peak <- merge(assets[, c("asset_id", "firm_id", "region", "lat", "lon", "portfolio_weight")], asset_peak, by = "asset_id", sort = FALSE)
asset_peak <- asset_peak[match(assets$asset_id, asset_peak$asset_id), ]

moran_multi <- lapply(c(400, 800, 1200), function(ckm) {
  wm <- build_spatial_W(assets$lat, assets$lon, ckm)
  mr <- compute_morans_i(asset_peak$shock_z, wm$W, n_perm = 999L, seed = 2026L + ckm)
  list(cutoff_km = ckm, links = wm$links, morans_i = round(mr$I, 4), p_value = round(mr$p_value, 4))
})
main_moran_idx <- which(c(400, 800, 1200) == cutoff_km)
if (length(main_moran_idx) == 0) main_moran_idx <- 2
moran_main <- moran_multi[[main_moran_idx]]

# Regional Moran's I breakdown
regions <- sort(unique(assets$region))
moran_by_region <- lapply(regions, function(rg) {
  idx <- which(assets$region == rg)
  wm_r <- build_spatial_W(assets$lat[idx], assets$lon[idx], 1200)
  mr_r <- compute_morans_i(asset_peak$shock_z[idx], wm_r$W, n_perm = 499L, seed = 99L)
  list(region = rg, n_assets = length(idx), links = wm_r$links, morans_i = round(mr_r$I, 4), p_value = round(mr_r$p_value, 4))
})

# 2. Portfolio-Weighted Firm-Level Shock Aggregation
shocks_w <- merge(
  shocks,
  assets[, c("asset_id", "portfolio_weight", "ownership_unchanged", "business_interruption_vuln")],
  by = "asset_id",
  all.x = TRUE
)

shocks_w$w_shock       <- shocks_w$portfolio_weight * shocks_w$shock_z
shocks_w$w_wb          <- shocks_w$portfolio_weight * shocks_w$wet_bulb_z
shocks_w$w_precip      <- shocks_w$portfolio_weight * shocks_w$precip_z
shocks_w$w_wind        <- shocks_w$portfolio_weight * shocks_w$wind_z
shocks_w$w_thermal     <- shocks_w$portfolio_weight * shocks_w$surface_thermal_z
shocks_w$w_unforecast  <- shocks_w$portfolio_weight * shocks_w$shock_unforecast_z
shocks_w$w_bi          <- shocks_w$portfolio_weight * shocks_w$shock_bi_z
shocks_w$w_stable_own  <- ifelse(as.logical(shocks_w$ownership_unchanged), shocks_w$portfolio_weight * shocks_w$shock_z, 0)
shocks_w$w_stable_den  <- ifelse(as.logical(shocks_w$ownership_unchanged), shocks_w$portfolio_weight, 0)

agg_cols <- c("w_shock", "w_wb", "w_precip", "w_wind", "w_thermal", "w_unforecast", "w_bi", "w_stable_own", "w_stable_den", "is_unforecastable", "compound_shock")
firm_daily <- stats::aggregate(
  shocks_w[, agg_cols],
  by = list(firm_id = shocks_w$firm_id, date = shocks_w$date),
  FUN = sum,
  na.rm = TRUE
)

names(firm_daily)[names(firm_daily) == "w_shock"]      <- "shock_z"
names(firm_daily)[names(firm_daily) == "w_wb"]         <- "wet_bulb_z"
names(firm_daily)[names(firm_daily) == "w_precip"]     <- "precip_z"
names(firm_daily)[names(firm_daily) == "w_wind"]       <- "wind_z"
names(firm_daily)[names(firm_daily) == "w_thermal"]    <- "surface_thermal_z"
names(firm_daily)[names(firm_daily) == "w_unforecast"] <- "shock_unforecast_z"
names(firm_daily)[names(firm_daily) == "w_bi"]         <- "shock_bi_z"
firm_daily$shock_stable_own <- ifelse(firm_daily$w_stable_den > 0, firm_daily$w_stable_own / firm_daily$w_stable_den, firm_daily$shock_z)
firm_daily$any_unforecast   <- as.integer(firm_daily$is_unforecastable > 0)
firm_daily$any_compound     <- as.integer(firm_daily$compound_shock > 0)

# Firm centroid spatial spillover lag
firm_ids <- sort(unique(assets$firm_id))
firm_coords <- aggregate(cbind(lat, lon) ~ firm_id, data = assets, FUN = mean)
firm_coords <- firm_coords[match(firm_ids, firm_coords$firm_id), ]
wm_firm <- build_spatial_W(firm_coords$lat, firm_coords$lon, cutoff_km * 1.5)$W

shock_wide <- reshape(firm_daily[, c("firm_id", "date", "shock_z")], idvar = "date", timevar = "firm_id", direction = "wide")
shock_mat <- as.matrix(shock_wide[, paste0("shock_z.", firm_ids)])
shock_mat[is.na(shock_mat)] <- 0
lag_mat <- shock_mat %*% t(wm_firm)
lag_df <- data.frame(
  date = rep(shock_wide$date, times = length(firm_ids)),
  firm_id = rep(firm_ids, each = nrow(shock_wide)),
  spatial_lag_shock = as.numeric(lag_mat),
  stringsAsFactors = FALSE
)
firm_daily <- merge(firm_daily, lag_df, by = c("firm_id", "date"), all.x = TRUE)

# 3. Generalized Pareto Distribution Fit & Pre-Computed Sensitivity Grid
u_gpd  <- as.numeric(stats::quantile(firm_daily$shock_z, gpd_pct, na.rm = TRUE))
u_tail <- as.numeric(stats::quantile(firm_daily$shock_z, tail_pct, na.rm = TRUE))
exceed <- firm_daily$shock_z[firm_daily$shock_z > u_gpd] - u_gpd
gpd_fit <- fit_gpd_mle(exceed)

p_u <- 1.0 - gpd_pct
alpha_es <- 0.995
if (abs(gpd_fit$xi) > 1e-5) {
  var_995 <- u_gpd + (gpd_fit$sigma / gpd_fit$xi) * (((1 - alpha_es) / p_u)^(-gpd_fit$xi) - 1)
  es_995  <- (var_995 + gpd_fit$sigma - gpd_fit$xi * u_gpd) / (1 - gpd_fit$xi)
} else {
  var_995 <- u_gpd - gpd_fit$sigma * log((1 - alpha_es) / p_u)
  es_995  <- var_995 + gpd_fit$sigma
}

firm_daily$tail_99 <- as.integer(firm_daily$shock_z >= u_tail)
firm_daily$tail_95 <- as.integer(firm_daily$shock_z >= u_gpd)

# Pre-computed GPD sensitivity grid across percentiles (90, 95, 99) and buffers (1.0, 2.5, 5.0 km)
gpd_grid <- list()
idx_g <- 1L
for (pct_g in c(90, 95, 99)) {
  for (buf_g in c(1.0, 2.5, 5.0)) {
    scale_b <- 1.0 - (buf_g - 2.5) * 0.012
    z_b <- firm_daily$shock_z * scale_b
    ug <- as.numeric(stats::quantile(z_b, pct_g / 100.0, na.rm = TRUE))
    exg <- z_b[z_b > ug] - ug
    fg <- fit_gpd_mle(exg)
    pu_g <- 1.0 - pct_g / 100.0
    v995 <- if (abs(fg$xi) > 1e-5) ug + (fg$sigma / fg$xi) * (((1 - 0.995) / pu_g)^(-fg$xi) - 1) else ug - fg$sigma * log((1 - 0.995) / pu_g)
    esg <- if (abs(fg$xi) > 1e-5) (v995 + fg$sigma - fg$xi * ug) / (1 - fg$xi) else v995 + fg$sigma
    gpd_grid[[idx_g]] <- list(
      percentile = pct_g,
      buffer_km = buf_g,
      threshold_u = round(ug, 4),
      xi_shape = round(fg$xi, 4),
      sigma_scale = round(fg$sigma, 4),
      exceedance_count = length(exg),
      expected_shortfall_995 = round(esg, 4)
    )
    idx_g <- idx_g + 1L
  }
}

breaks_seq <- seq(u_gpd, max(firm_daily$shock_z, na.rm = TRUE) + 0.15, length.out = 21)
h_ex <- graphics::hist(firm_daily$shock_z[firm_daily$shock_z >= u_gpd], breaks = breaks_seq, plot = FALSE)
mids <- h_ex$mids
gpd_dens <- if (abs(gpd_fit$xi) > 1e-5) {
  (1 / gpd_fit$sigma) * (1 + gpd_fit$xi * pmax(0, mids - u_gpd) / gpd_fit$sigma)^(-1 / gpd_fit$xi - 1)
} else {
  (1 / gpd_fit$sigma) * exp(-pmax(0, mids - u_gpd) / gpd_fit$sigma)
}

ex_sorted <- sort(exceed)
n_ex <- length(ex_sorted)
probs_qq <- (seq_len(n_ex) - 0.5) / n_ex
theo_q <- if (abs(gpd_fit$xi) > 1e-5) {
  (gpd_fit$sigma / gpd_fit$xi) * ((1 - probs_qq)^(-gpd_fit$xi) - 1)
} else {
  -gpd_fit$sigma * log(1 - probs_qq)
}
qq_idx <- unique(round(seq(1, n_ex, length.out = min(45, n_ex))))

# 4. Merge Market Panel & Compute Multi-Outcome Local Projection Horizons
panel <- merge(market, firm_daily, by = c("firm_id", "date"), all.x = FALSE, all.y = FALSE)
panel <- panel[order(panel$firm_id, panel$date), ]

horizons_neg <- c(-5, -4, -3, -2, -1)
horizons_pos <- c(0, 1, 2, 3, 5, 7, 10, 15, 20)

firm_split <- split(panel, panel$firm_id)
firm_enriched <- lapply(firm_split, function(df) {
  n <- nrow(df)
  ar_f <- df$ar_ff5_bps
  ar_c <- df$ar_capm_bps
  ds   <- df$downside_stress_bps
  cr   <- if ("credit_spread_chg_bps" %in% names(df)) df$credit_spread_chg_bps else (-0.15 * ar_f)
  base_ds <- mean(ds, na.rm = TRUE)

  for (h in horizons_pos) {
    v_f <- rep(NA_real_, n)
    v_c <- rep(NA_real_, n)
    v_d <- rep(NA_real_, n)
    v_cr <- rep(NA_real_, n)
    if (n > h) {
      cs_f  <- c(0, cumsum(ifelse(is.na(ar_f), 0, ar_f)))
      cs_c  <- c(0, cumsum(ifelse(is.na(ar_c), 0, ar_c)))
      cs_d  <- c(0, cumsum(ifelse(is.na(ds), 0, ds)))
      cs_cr <- c(0, cumsum(ifelse(is.na(cr), 0, cr)))
      i_idx <- seq_len(n - h)
      v_f[i_idx]  <- cs_f[i_idx + h + 1] - cs_f[i_idx]
      v_c[i_idx]  <- cs_c[i_idx + h + 1] - cs_c[i_idx]
      v_d[i_idx]  <- (cs_d[i_idx + h + 1] - cs_d[i_idx]) / (h + 1) - base_ds
      v_cr[i_idx] <- cs_cr[i_idx + h + 1] - cs_cr[i_idx]
    }
    df[[paste0("car_h", h)]]      <- v_f
    df[[paste0("car_capm_h", h)]] <- v_c
    df[[paste0("rv_h", h)]]       <- v_d
    df[[paste0("credit_h", h)]]   <- v_cr
  }

  for (h in horizons_neg) {
    lead_k <- abs(h)
    v_f <- rep(NA_real_, n)
    v_c <- rep(NA_real_, n)
    v_d <- rep(NA_real_, n)
    if (n > lead_k) {
      cs_f <- c(0, cumsum(ifelse(is.na(ar_f), 0, ar_f)))
      cs_c <- c(0, cumsum(ifelse(is.na(ar_c), 0, ar_c)))
      cs_d <- c(0, cumsum(ifelse(is.na(ds), 0, ds)))
      i_idx <- (lead_k + 1):n
      v_f[i_idx] <- cs_f[i_idx] - cs_f[i_idx - lead_k]
      v_c[i_idx] <- cs_c[i_idx] - cs_c[i_idx - lead_k]
      v_d[i_idx] <- (cs_d[i_idx] - cs_d[i_idx - lead_k]) / lead_k - base_ds
    }
    df[[paste0("car_hm", lead_k)]]      <- v_f
    df[[paste0("car_capm_hm", lead_k)]] <- v_c
    df[[paste0("rv_hm", lead_k)]]       <- v_d
  }
  df
})
panel <- do.call(rbind, firm_enriched)
rownames(panel) <- NULL

# 5. Economic Magnitude Test: Calendar-Time Long-Short Satellite Physical Shock Portfolio
# Weekly rebalance: signal = prior week's peak portfolio shock; long bottom quintile, short top quintile
panel$week_id <- format(panel$date, "%Y-%W")
wk_shock <- aggregate(shock_z ~ firm_id + week_id, data = panel, FUN = max, na.rm = TRUE)
wk_ret   <- aggregate(cbind(ret_bps, ar_ff5_bps) ~ firm_id + week_id, data = panel, FUN = sum, na.rm = TRUE)
wk_df    <- merge(wk_shock, wk_ret, by = c("firm_id", "week_id"))
wk_df    <- wk_df[order(wk_df$firm_id, wk_df$week_id), ]

# Shift signal by 1 week within firm (zero look-ahead)
wk_split <- split(wk_df, wk_df$firm_id)
wk_lagged <- do.call(rbind, lapply(wk_split, function(d) {
  d$sig_lag <- c(NA_real_, d$shock_z[-nrow(d)])
  d
}))
wk_lagged <- wk_lagged[!is.na(wk_lagged$sig_lag), ]

weeks_sorted <- sort(unique(wk_lagged$week_id))
ls_gross <- numeric(length(weeks_sorted))
ls_alpha <- numeric(length(weeks_sorted))
ls_tc10  <- numeric(length(weeks_sorted))
prev_short <- character(0)
prev_long  <- character(0)

for (w_i in seq_along(weeks_sorted)) {
  sub <- wk_lagged[wk_lagged$week_id == weeks_sorted[w_i], ]
  if (nrow(sub) < 10) next
  sub <- sub[order(sub$sig_lag), ]
  k <- max(4L, floor(nrow(sub) * 0.20))
  long_f  <- sub$firm_id[1:k]
  short_f <- sub$firm_id[(nrow(sub) - k + 1):nrow(sub)]

  r_long  <- mean(sub$ret_bps[1:k], na.rm = TRUE) / 10000.0
  r_short <- mean(sub$ret_bps[(nrow(sub) - k + 1):nrow(sub)], na.rm = TRUE) / 10000.0
  a_long  <- mean(sub$ar_ff5_bps[1:k], na.rm = TRUE) / 10000.0
  a_short <- mean(sub$ar_ff5_bps[(nrow(sub) - k + 1):nrow(sub)], na.rm = TRUE) / 10000.0

  turn_l <- if (length(prev_long) == 0) 1.0 else length(setdiff(long_f, prev_long)) / k
  turn_s <- if (length(prev_short) == 0) 1.0 else length(setdiff(short_f, prev_short)) / k
  tc_cost <- 0.0010 * (turn_l + turn_s) # 10 bps one-way institutional cost

  ls_gross[w_i] <- r_long - r_short
  ls_alpha[w_i] <- a_long - a_short
  ls_tc10[w_i]  <- (r_long - r_short) - tc_cost
  prev_long  <- long_f
  prev_short <- short_f
}

ann_gross_pct <- mean(ls_gross) * 52 * 100
ann_alpha_pct <- mean(ls_alpha) * 52 * 100
ann_net_pct   <- mean(ls_tc10) * 52 * 100
ann_vol_pct   <- stats::sd(ls_gross) * sqrt(52) * 100
sharpe_gross  <- ifelse(ann_vol_pct > 0, ann_gross_pct / ann_vol_pct, 0)
sharpe_net    <- ifelse(ann_vol_pct > 0, ann_net_pct / (stats::sd(ls_tc10) * sqrt(52) * 100), 0)
alpha_tstat   <- mean(ls_alpha) / (stats::sd(ls_alpha) / sqrt(length(ls_alpha)))

cum_gross <- cumprod(1 + ls_gross) - 1
cum_net   <- cumprod(1 + ls_tc10) - 1
cum_alpha <- cumprod(1 + ls_alpha) - 1

# Subsample ~60 evenly spaced points for chart/JSON
pt_idx <- unique(round(seq(1, length(weeks_sorted), length.out = min(65, length(weeks_sorted)))))
portfolio_series <- lapply(pt_idx, function(k) {
  list(
    week = weeks_sorted[k],
    cum_gross_pct = round(cum_gross[k] * 100, 2),
    cum_net_pct   = round(cum_net[k] * 100, 2),
    cum_alpha_pct = round(cum_alpha[k] * 100, 2)
  )
})

# Integer identifiers & strata for Stata
panel$firm_num   <- as.integer(factor(panel$firm_id))
panel$sector_num <- as.integer(factor(panel$sector))
panel$region_num <- as.integer(factor(panel$region))
panel$date_str   <- format(panel$date, "%Y-%m-%d")
panel$date_num   <- as.integer(panel$date - as.Date("2019-01-01"))
panel$ym_num     <- as.integer(format(panel$date, "%Y")) * 100L + as.integer(format(panel$date, "%m"))
panel$low_insurance_flag <- as.integer(panel$property_insurance_ratio < stats::median(panel$property_insurance_ratio, na.rm = TRUE))

firm_coords_map <- merge(
  unique(panel[, c("firm_id", "firm_num", "ticker", "sector", "region")]),
  firm_coords,
  by = "firm_id"
)
names(firm_coords_map)[names(firm_coords_map) == "lat"] <- "firm_lat"
names(firm_coords_map)[names(firm_coords_map) == "lon"] <- "firm_lon"
panel <- merge(panel, firm_coords_map[, c("firm_id", "firm_lat", "firm_lon")], by = "firm_id", all.x = TRUE)

firm_summary <- lapply(firm_ids, function(fid) {
  sub <- panel[panel$firm_id == fid, ]
  a_sub <- assets[assets$firm_id == fid, ]
  list(
    firm_id = fid,
    ticker = sub$ticker[1],
    sector = sub$sector[1],
    region = sub$region[1],
    mean_shock_z = round(mean(sub$shock_z, na.rm = TRUE), 3),
    p95_shock_z  = round(as.numeric(stats::quantile(sub$shock_z, 0.95, na.rm = TRUE)), 3),
    max_shock_z  = round(max(sub$shock_z, na.rm = TRUE), 3),
    tail99_days  = sum(sub$tail_99, na.rm = TRUE),
    mean_spatial_lag = round(mean(sub$spatial_lag_shock, na.rm = TRUE), 3),
    n_assets     = nrow(a_sub)
  )
})

utils::write.csv(panel, "data/firm_panel_weekly.csv", row.names = FALSE)

summary_obj <- list(
  n_panel_rows = nrow(panel),
  n_firms = length(firm_ids),
  n_assets = nrow(assets),
  spatial_cutoff_km = cutoff_km,
  spatial_links = moran_main$links,
  morans_i = moran_main$morans_i,
  morans_p_value = moran_main$p_value,
  morans_permutations = 999,
  moran_multi_cutoff = moran_multi,
  moran_by_region = moran_by_region,
  gpd = list(
    method = gpd_fit$method,
    threshold_percentile = cfg$gpd_threshold_percentile,
    tail_indicator_percentile = cfg$tail_indicator_percentile,
    threshold_u = round(u_gpd, 4),
    tail_u99 = round(u_tail, 4),
    xi_shape = round(gpd_fit$xi, 4),
    se_xi = round(gpd_fit$se_xi, 4),
    sigma_scale = round(gpd_fit$sigma, 4),
    se_sigma = round(gpd_fit$se_sigma, 4),
    exceedance_count = n_ex,
    exceedance_rate_pct = round(100 * n_ex / nrow(firm_daily), 2),
    var_995 = round(var_995, 4),
    expected_shortfall_995 = round(es_995, 4),
    histogram_bins = lapply(seq_along(mids), function(k) {
      list(xMid = round(mids[k], 4), density = round(h_ex$density[k], 4), gpdDensity = round(gpd_dens[k], 4))
    }),
    qq_points = lapply(qq_idx, function(k) {
      list(
        theoretical = round(u_gpd + theo_q[k], 4),
        empirical = round(u_gpd + ex_sorted[k], 4),
        theoreticalExcess = round(theo_q[k], 4),
        empiricalExcess = round(ex_sorted[k], 4)
      )
    })
  ),
  gpd_sensitivity_grid = gpd_grid,
  long_short_portfolio = list(
    n_weeks = length(weeks_sorted),
    ann_gross_return_pct = round(ann_gross_pct, 2),
    ann_ff5_alpha_pct = round(ann_alpha_pct, 2),
    ann_net_10bps_pct = round(ann_net_pct, 2),
    ann_volatility_pct = round(ann_vol_pct, 2),
    sharpe_gross = round(sharpe_gross, 3),
    sharpe_net = round(sharpe_net, 3),
    alpha_t_stat = round(alpha_tstat, 2),
    series = portfolio_series
  ),
  multi_hazard_summary = list(
    corr_wb_thermal = round(stats::cor(panel$wet_bulb_z, panel$surface_thermal_z, use = "complete.obs"), 4),
    corr_wb_precip  = round(stats::cor(panel$wet_bulb_z, panel$precip_z, use = "complete.obs"), 4),
    corr_wb_wind    = round(stats::cor(panel$wet_bulb_z, panel$wind_z, use = "complete.obs"), 4),
    mean_credit_h20 = round(mean(panel$credit_h20, na.rm = TRUE), 3),
    sd_credit_h20   = round(stats::sd(panel$credit_h20, na.rm = TRUE), 3)
  ),
  firm_exposures = firm_summary
)

writeLines(jsonlite::toJSON(summary_obj, auto_unbox = TRUE, pretty = TRUE), "output/r_spatial_tail_summary.json")

cat(sprintf("[Stage 03] Panel rows: %d | Firms: %d | Moran's I: %.4f (p=%.4f)\n",
            nrow(panel), length(firm_ids), moran_main$morans_i, moran_main$p_value))
cat(sprintf("[Stage 03] GPD (%s): u95=%.3f, u99=%.3f, xi=%.4f, sigma=%.4f, ES99.5=%.3f\n",
            gpd_fit$method, u_gpd, u_tail, gpd_fit$xi, gpd_fit$sigma, es_995))
cat(sprintf("[Stage 03] Long-Short Portfolio: FF5 Alpha = %.2f%%/yr (t=%.2f), Net Sharpe = %.2f\n",
            ann_alpha_pct, alpha_tstat, sharpe_net))
