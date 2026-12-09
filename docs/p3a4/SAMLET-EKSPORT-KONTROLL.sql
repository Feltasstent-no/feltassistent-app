-- AI-Resultatimport / FELTASSISTENTEN P3-A.4.2 – kontrollvariant av SAMLET-EKSPORT.sql
-- Kun SELECT. Returnerer 58 rader: tabell, rader, data_md5. Ingen tabellinnhold vises.
-- Kjøres i Bolt: database-ikonet -> Tables -> valgfri tabell -> Query -> lim inn -> Run Query.
-- Sammenlign med docs/p3a4/KONTROLLSUMMER.md avsnitt 3 (før migrering) og kjør på nytt etter migrering.
-- Tom tabell gir d751713988987e9331980363e24189ce (md5 av "[]").
SELECT 'admin_audit_logs' AS tabell, (SELECT count(*) FROM public.admin_audit_logs) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.admin_audit_logs t)::text) AS data_md5
UNION ALL
SELECT 'ammo_inventory' AS tabell, (SELECT count(*) FROM public.ammo_inventory) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.ammo_inventory t)::text) AS data_md5
UNION ALL
SELECT 'ammo_inventory_logs' AS tabell, (SELECT count(*) FROM public.ammo_inventory_logs) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.ammo_inventory_logs t)::text) AS data_md5
UNION ALL
SELECT 'ammo_profiles' AS tabell, (SELECT count(*) FROM public.ammo_profiles) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.ammo_profiles t)::text) AS data_md5
UNION ALL
SELECT 'ammunition_batches' AS tabell, (SELECT count(*) FROM public.ammunition_batches) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.ammunition_batches t)::text) AS data_md5
UNION ALL
SELECT 'app_admins' AS tabell, (SELECT count(*) FROM public.app_admins) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.app_admins t)::text) AS data_md5
UNION ALL
SELECT 'app_feature_flags' AS tabell, (SELECT count(*) FROM public.app_feature_flags) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.app_feature_flags t)::text) AS data_md5
UNION ALL
SELECT 'ballistic_click_table' AS tabell, (SELECT count(*) FROM public.ballistic_click_table) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.ballistic_click_table t)::text) AS data_md5
UNION ALL
SELECT 'ballistic_distance_table' AS tabell, (SELECT count(*) FROM public.ballistic_distance_table) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.ballistic_distance_table t)::text) AS data_md5
UNION ALL
SELECT 'ballistic_profiles' AS tabell, (SELECT count(*) FROM public.ballistic_profiles) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.ballistic_profiles t)::text) AS data_md5
UNION ALL
SELECT 'ballistic_wind_table' AS tabell, (SELECT count(*) FROM public.ballistic_wind_table) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.ballistic_wind_table t)::text) AS data_md5
UNION ALL
SELECT 'billing_events' AS tabell, (SELECT count(*) FROM public.billing_events) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.billing_events t)::text) AS data_md5
UNION ALL
SELECT 'click_table_rows' AS tabell, (SELECT count(*) FROM public.click_table_rows) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.click_table_rows t)::text) AS data_md5
UNION ALL
SELECT 'click_tables' AS tabell, (SELECT count(*) FROM public.click_tables) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.click_tables t)::text) AS data_md5
UNION ALL
SELECT 'competition_ai_summaries' AS tabell, (SELECT count(*) FROM public.competition_ai_summaries) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.competition_ai_summaries t)::text) AS data_md5
UNION ALL
SELECT 'competition_entries' AS tabell, (SELECT count(*) FROM public.competition_entries) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.competition_entries t)::text) AS data_md5
UNION ALL
SELECT 'competition_stage_images' AS tabell, (SELECT count(*) FROM public.competition_stage_images) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.competition_stage_images t)::text) AS data_md5
UNION ALL
SELECT 'competition_stage_logs' AS tabell, (SELECT count(*) FROM public.competition_stage_logs) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.competition_stage_logs t)::text) AS data_md5
UNION ALL
SELECT 'competition_stages' AS tabell, (SELECT count(*) FROM public.competition_stages) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.competition_stages t)::text) AS data_md5
UNION ALL
SELECT 'competition_templates' AS tabell, (SELECT count(*) FROM public.competition_templates) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.competition_templates t)::text) AS data_md5
UNION ALL
SELECT 'competitions' AS tabell, (SELECT count(*) FROM public.competitions) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.competitions t)::text) AS data_md5
UNION ALL
SELECT 'dfs_class_configs' AS tabell, (SELECT count(*) FROM public.dfs_class_configs) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.dfs_class_configs t)::text) AS data_md5
UNION ALL
SELECT 'disciplines' AS tabell, (SELECT count(*) FROM public.disciplines) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.disciplines t)::text) AS data_md5
UNION ALL
SELECT 'field_clock_presets' AS tabell, (SELECT count(*) FROM public.field_clock_presets) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.field_clock_presets t)::text) AS data_md5
UNION ALL
SELECT 'field_figure_categories' AS tabell, (SELECT count(*) FROM public.field_figure_categories) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.field_figure_categories t)::text) AS data_md5
UNION ALL
SELECT 'field_figures' AS tabell, (SELECT count(*) FROM public.field_figures) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.field_figures t)::text) AS data_md5
UNION ALL
SELECT 'focus_points' AS tabell, (SELECT count(*) FROM public.focus_points) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.focus_points t)::text) AS data_md5
UNION ALL
SELECT 'licenses' AS tabell, (SELECT count(*) FROM public.licenses) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.licenses t)::text) AS data_md5
UNION ALL
SELECT 'match_holds' AS tabell, (SELECT count(*) FROM public.match_holds) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.match_holds t)::text) AS data_md5
UNION ALL
SELECT 'match_sessions' AS tabell, (SELECT count(*) FROM public.match_sessions) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.match_sessions t)::text) AS data_md5
UNION ALL
SELECT 'match_sub_hold_images' AS tabell, (SELECT count(*) FROM public.match_sub_hold_images) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.match_sub_hold_images t)::text) AS data_md5
UNION ALL
SELECT 'match_sub_holds' AS tabell, (SELECT count(*) FROM public.match_sub_holds) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.match_sub_holds t)::text) AS data_md5
UNION ALL
SELECT 'plans' AS tabell, (SELECT count(*) FROM public.plans) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.plans t)::text) AS data_md5
UNION ALL
SELECT 'products' AS tabell, (SELECT count(*) FROM public.products) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.products t)::text) AS data_md5
UNION ALL
SELECT 'profiles' AS tabell, (SELECT count(*) FROM public.profiles) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.profiles t)::text) AS data_md5
UNION ALL
SELECT 'rifles' AS tabell, (SELECT count(*) FROM public.rifles) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.rifles t)::text) AS data_md5
UNION ALL
SELECT 'scorecard_analysis_usage' AS tabell, (SELECT count(*) FROM public.scorecard_analysis_usage) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.scorecard_analysis_usage t)::text) AS data_md5
UNION ALL
SELECT 'scorecard_import_settings' AS tabell, (SELECT count(*) FROM public.scorecard_import_settings) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.scorecard_import_settings t)::text) AS data_md5
UNION ALL
SELECT 'scorecard_import_testers' AS tabell, (SELECT count(*) FROM public.scorecard_import_testers) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.scorecard_import_testers t)::text) AS data_md5
UNION ALL
SELECT 'scorecard_imports' AS tabell, (SELECT count(*) FROM public.scorecard_imports) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.scorecard_imports t)::text) AS data_md5
UNION ALL
SELECT 'scorecard_original_cleanup' AS tabell, (SELECT count(*) FROM public.scorecard_original_cleanup) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.scorecard_original_cleanup t)::text) AS data_md5
UNION ALL
SELECT 'scorecard_panel_candidates' AS tabell, (SELECT count(*) FROM public.scorecard_panel_candidates) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.scorecard_panel_candidates t)::text) AS data_md5
UNION ALL
SELECT 'scorecard_source_images' AS tabell, (SELECT count(*) FROM public.scorecard_source_images) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.scorecard_source_images t)::text) AS data_md5
UNION ALL
SELECT 'scorecard_source_observations' AS tabell, (SELECT count(*) FROM public.scorecard_source_observations) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.scorecard_source_observations t)::text) AS data_md5
UNION ALL
SELECT 'shooter_classes' AS tabell, (SELECT count(*) FROM public.shooter_classes) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.shooter_classes t)::text) AS data_md5
UNION ALL
SELECT 'shot_logs' AS tabell, (SELECT count(*) FROM public.shot_logs) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.shot_logs t)::text) AS data_md5
UNION ALL
SELECT 'stripe_customers' AS tabell, (SELECT count(*) FROM public.stripe_customers) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.stripe_customers t)::text) AS data_md5
UNION ALL
SELECT 'training_entries' AS tabell, (SELECT count(*) FROM public.training_entries) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.training_entries t)::text) AS data_md5
UNION ALL
SELECT 'training_entry_images' AS tabell, (SELECT count(*) FROM public.training_entry_images) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.training_entry_images t)::text) AS data_md5
UNION ALL
SELECT 'training_programs' AS tabell, (SELECT count(*) FROM public.training_programs) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.training_programs t)::text) AS data_md5
UNION ALL
SELECT 'training_series' AS tabell, (SELECT count(*) FROM public.training_series) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.training_series t)::text) AS data_md5
UNION ALL
SELECT 'training_series_images' AS tabell, (SELECT count(*) FROM public.training_series_images) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.training_series_images t)::text) AS data_md5
UNION ALL
SELECT 'training_sessions' AS tabell, (SELECT count(*) FROM public.training_sessions) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.training_sessions t)::text) AS data_md5
UNION ALL
SELECT 'training_shots' AS tabell, (SELECT count(*) FROM public.training_shots) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.training_shots t)::text) AS data_md5
UNION ALL
SELECT 'user_active_setup' AS tabell, (SELECT count(*) FROM public.user_active_setup) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.user_active_setup t)::text) AS data_md5
UNION ALL
SELECT 'weapon_barrels' AS tabell, (SELECT count(*) FROM public.weapon_barrels) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.weapon_barrels t)::text) AS data_md5
UNION ALL
SELECT 'weapon_shot_logs' AS tabell, (SELECT count(*) FROM public.weapon_shot_logs) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.weapon_shot_logs t)::text) AS data_md5
UNION ALL
SELECT 'weapons' AS tabell, (SELECT count(*) FROM public.weapons) AS rader, md5((SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) FROM public.weapons t)::text) AS data_md5
ORDER BY tabell;
