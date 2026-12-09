-- AI-Resultatimport / FELTASSISTENTEN P3-A.4.2 – SKJEMAUTSKRIFT DEV (Bolt-intern database)
-- Kun struktur. Ingen tabellrader, ingen auth-data, ingen hemmeligheter.
-- Kontrollert før utskrift: 0 funksjonskilder, policyer, standardverdier, CHECK-er eller
-- kommentarer inneholder e-postadresser, faste bruker-ID-er (uuid-literaler) eller nøkler.
-- Funksjoner er oppgitt med signatur, språk, sikkerhetsmodus, search_path, md5 av kildetekst
-- og EXECUTE-rettigheter. Full kildetekst finnes i migreringsfilene under supabase/migrations.
-- Filen er referanse og skal ikke kjøres. Linjer som ikke er CREATE-setninger er kommentert ut.
-- Format kolonner: tabell | kolonne | type | nullbarhet | standardverdi

-- ============================================================
-- 1. KOLONNER (773)
-- ============================================================
-- admin_audit_logs | id | uuid | NOT NULL | gen_random_uuid()
-- admin_audit_logs | admin_user_id | uuid | NOT NULL | 
-- admin_audit_logs | target_user_id | uuid | NULL | 
-- admin_audit_logs | action | text | NOT NULL | 
-- admin_audit_logs | details | jsonb | NULL | 
-- admin_audit_logs | created_at | timestamp with time zone | NOT NULL | now()
-- ammo_inventory | id | uuid | NOT NULL | gen_random_uuid()
-- ammo_inventory | user_id | uuid | NOT NULL | 
-- ammo_inventory | weapon_id | uuid | NOT NULL | 
-- ammo_inventory | barrel_id | uuid | NULL | 
-- ammo_inventory | name | text | NOT NULL | 
-- ammo_inventory | usage_type | text | NOT NULL | 'felt'::text
-- ammo_inventory | caliber | text | NULL | 
-- ammo_inventory | ammo_name | text | NULL | 
-- ammo_inventory | bullet_weight_gr | numeric | NULL | 
-- ammo_inventory | stock_quantity | integer | NOT NULL | 0
-- ammo_inventory | track_stock | boolean | NOT NULL | true
-- ammo_inventory | auto_deduct_after_match | boolean | NOT NULL | false
-- ammo_inventory | notes | text | NULL | 
-- ammo_inventory | is_active | boolean | NOT NULL | true
-- ammo_inventory | created_at | timestamp with time zone | NOT NULL | now()
-- ammo_inventory | updated_at | timestamp with time zone | NOT NULL | now()
-- ammo_inventory | is_default_felt | boolean | NOT NULL | false
-- ammo_inventory | is_default_bane | boolean | NOT NULL | false
-- ammo_inventory | is_default_trening | boolean | NOT NULL | false
-- ammo_inventory | is_current_active | boolean | NOT NULL | false
-- ammo_inventory_logs | id | uuid | NOT NULL | gen_random_uuid()
-- ammo_inventory_logs | ammo_inventory_id | uuid | NOT NULL | 
-- ammo_inventory_logs | user_id | uuid | NOT NULL | 
-- ammo_inventory_logs | quantity_change | integer | NOT NULL | 
-- ammo_inventory_logs | reason | text | NOT NULL | 'manual'::text
-- ammo_inventory_logs | match_session_id | uuid | NULL | 
-- ammo_inventory_logs | notes | text | NULL | 
-- ammo_inventory_logs | created_at | timestamp with time zone | NOT NULL | now()
-- ammo_inventory_logs | running_balance | integer | NULL | 
-- ammo_profiles | id | uuid | NOT NULL | gen_random_uuid()
-- ammo_profiles | name | text | NOT NULL | 
-- ammo_profiles | caliber | text | NOT NULL | 
-- ammo_profiles | bullet_weight_gr | numeric | NOT NULL | 
-- ammo_profiles | ballistic_coefficient_g1 | numeric | NOT NULL | 
-- ammo_profiles | default_muzzle_velocity | integer | NOT NULL | 
-- ammo_profiles | manufacturer | text | NULL | 
-- ammo_profiles | is_active | boolean | NULL | true
-- ammo_profiles | created_at | timestamp with time zone | NULL | now()
-- ammo_profiles | muzzle_velocity_ms | numeric | NULL | 
-- ammunition_batches | id | uuid | NOT NULL | gen_random_uuid()
-- ammunition_batches | user_id | uuid | NOT NULL | 
-- ammunition_batches | ammo_inventory_id | uuid | NOT NULL | 
-- ammunition_batches | batch_number | text | NULL | 
-- ammunition_batches | ammo_origin | text | NOT NULL | 
-- ammunition_batches | production_date | date | NULL | 
-- ammunition_batches | quantity_produced | integer | NULL | 
-- ammunition_batches | status | text | NOT NULL | 'in_use'::text
-- ammunition_batches | bullet_manufacturer | text | NULL | 
-- ammunition_batches | bullet_model | text | NULL | 
-- ammunition_batches | bullet_type | text | NULL | 
-- ammunition_batches | bullet_weight_gr | numeric | NULL | 
-- ammunition_batches | bullet_lot_number | text | NULL | 
-- ammunition_batches | powder_manufacturer | text | NULL | 
-- ammunition_batches | powder_type | text | NULL | 
-- ammunition_batches | powder_charge_gr | numeric | NULL | 
-- ammunition_batches | powder_lot_number | text | NULL | 
-- ammunition_batches | primer_manufacturer | text | NULL | 
-- ammunition_batches | primer_type | text | NULL | 
-- ammunition_batches | primer_lot_number | text | NULL | 
-- ammunition_batches | case_manufacturer | text | NULL | 
-- ammunition_batches | case_lot_number | text | NULL | 
-- ammunition_batches | case_reload_count | integer | NULL | 
-- ammunition_batches | case_batch_reference | text | NULL | 
-- ammunition_batches | case_marking_color | text | NULL | 
-- ammunition_batches | case_marking_note | text | NULL | 
-- ammunition_batches | col_mm | numeric | NULL | 
-- ammunition_batches | cbto_mm | numeric | NULL | 
-- ammunition_batches | case_length_mm | numeric | NULL | 
-- ammunition_batches | sizing_method | text | NULL | 
-- ammunition_batches | crimp | text | NULL | 
-- ammunition_batches | load_data_source | text | NULL | 
-- ammunition_batches | notes | text | NULL | 
-- ammunition_batches | created_at | timestamp with time zone | NOT NULL | now()
-- ammunition_batches | updated_at | timestamp with time zone | NOT NULL | now()
-- app_admins | user_id | uuid | NOT NULL | 
-- app_admins | created_at | timestamp with time zone | NULL | now()
-- app_feature_flags | key | text | NOT NULL | 
-- app_feature_flags | enabled | boolean | NOT NULL | false
-- app_feature_flags | updated_at | timestamp with time zone | NOT NULL | now()
-- ballistic_click_table | id | uuid | NOT NULL | gen_random_uuid()
-- ballistic_click_table | profile_id | uuid | NOT NULL | 
-- ballistic_click_table | click | integer | NOT NULL | 
-- ballistic_click_table | distance_m | integer | NOT NULL | 
-- ballistic_distance_table | id | uuid | NOT NULL | gen_random_uuid()
-- ballistic_distance_table | profile_id | uuid | NOT NULL | 
-- ballistic_distance_table | distance_m | integer | NOT NULL | 
-- ballistic_distance_table | click_value | numeric | NOT NULL | 
-- ballistic_distance_table | bullet_drop_mm | numeric | NOT NULL | 
-- ballistic_profiles | id | uuid | NOT NULL | gen_random_uuid()
-- ballistic_profiles | user_id | uuid | NOT NULL | 
-- ballistic_profiles | weapon_id | uuid | NULL | 
-- ballistic_profiles | barrel_id | uuid | NULL | 
-- ballistic_profiles | name | text | NOT NULL | 
-- ballistic_profiles | bullet_name | text | NULL | 
-- ballistic_profiles | ballistic_coefficient | numeric | NOT NULL | 
-- ballistic_profiles | muzzle_velocity | integer | NOT NULL | 
-- ballistic_profiles | zero_distance_m | integer | NOT NULL | 100
-- ballistic_profiles | temperature_c | numeric | NULL | 15
-- ballistic_profiles | humidity_percent | numeric | NULL | 50
-- ballistic_profiles | pressure_mm | numeric | NULL | 760
-- ballistic_profiles | altitude_m | integer | NULL | 0
-- ballistic_profiles | sight_type | text | NULL | 'scope'::text
-- ballistic_profiles | sight_height_mm | numeric | NOT NULL | 
-- ballistic_profiles | sight_radius_cm | numeric | NULL | 
-- ballistic_profiles | created_at | timestamp with time zone | NULL | now()
-- ballistic_profiles | updated_at | timestamp with time zone | NULL | now()
-- ballistic_profiles | ammo_profile_id | uuid | NULL | 
-- ballistic_profiles | min_distance_m | integer | NULL | 100
-- ballistic_profiles | max_distance_m | integer | NULL | 600
-- ballistic_profiles | distance_interval_m | integer | NULL | 25
-- ballistic_profiles | front_sight_height_mm | numeric | NULL | 34
-- ballistic_wind_table | id | uuid | NOT NULL | gen_random_uuid()
-- ballistic_wind_table | profile_id | uuid | NOT NULL | 
-- ballistic_wind_table | distance_m | integer | NOT NULL | 
-- ballistic_wind_table | wind_speed | numeric | NOT NULL | 
-- ballistic_wind_table | wind_clicks | numeric | NOT NULL | 
-- billing_events | id | uuid | NOT NULL | gen_random_uuid()
-- billing_events | user_id | uuid | NOT NULL | 
-- billing_events | license_id | uuid | NULL | 
-- billing_events | event_type | text | NOT NULL | 
-- billing_events | stripe_event_id | text | NULL | 
-- billing_events | metadata | jsonb | NULL | 
-- billing_events | created_at | timestamp with time zone | NOT NULL | now()
-- click_table_rows | id | uuid | NOT NULL | uuid_generate_v4()
-- click_table_rows | click_table_id | uuid | NOT NULL | 
-- click_table_rows | distance_m | integer | NOT NULL | 
-- click_table_rows | clicks | integer | NOT NULL | 
-- click_table_rows | notes | text | NULL | 
-- click_table_rows | created_at | timestamp with time zone | NULL | now()
-- click_tables | id | uuid | NOT NULL | uuid_generate_v4()
-- click_tables | user_id | uuid | NOT NULL | 
-- click_tables | name | text | NOT NULL | 
-- click_tables | ammo_type | text | NULL | 
-- click_tables | caliber | text | NULL | 
-- click_tables | bullet_weight | text | NULL | 
-- click_tables | muzzle_velocity | text | NULL | 
-- click_tables | zero_distance | integer | NULL | 
-- click_tables | sight_info | text | NULL | 
-- click_tables | notes | text | NULL | 
-- click_tables | is_default | boolean | NULL | false
-- click_tables | created_at | timestamp with time zone | NULL | now()
-- click_tables | updated_at | timestamp with time zone | NULL | now()
-- click_tables | weapon_id | uuid | NULL | 
-- click_tables | barrel_id | uuid | NULL | 
-- click_tables | ballistic_profile_id | uuid | NULL | 
-- click_tables | generated_from_profile | boolean | NULL | false
-- click_tables | is_active | boolean | NOT NULL | true
-- click_tables | table_type | character varying | NULL | 'full'::character varying
-- click_tables | reference_distance_m | integer | NULL | 
-- click_tables | reference_clicks | integer | NULL | 
-- click_tables | click_value_cm_100m | numeric | NOT NULL | 1.0
-- click_tables | wind_clicks_per_10ms_100m | numeric | NOT NULL | 4.4
-- click_tables | source_type | character varying | NOT NULL | 'manual'::character varying
-- competition_ai_summaries | id | uuid | NOT NULL | gen_random_uuid()
-- competition_ai_summaries | entry_id | uuid | NOT NULL | 
-- competition_ai_summaries | user_id | uuid | NOT NULL | 
-- competition_ai_summaries | summary_json | jsonb | NOT NULL | 
-- competition_ai_summaries | model_used | text | NOT NULL | 
-- competition_ai_summaries | data_quality | text | NOT NULL | 
-- competition_ai_summaries | tokens_used | integer | NULL | 
-- competition_ai_summaries | version | integer | NOT NULL | 1
-- competition_ai_summaries | is_active | boolean | NOT NULL | true
-- competition_ai_summaries | generated_at | timestamp with time zone | NOT NULL | now()
-- competition_ai_summaries | created_at | timestamp with time zone | NOT NULL | now()
-- competition_ai_summaries | updated_at | timestamp with time zone | NOT NULL | now()
-- competition_entries | id | uuid | NOT NULL | uuid_generate_v4()
-- competition_entries | competition_id | uuid | NOT NULL | 
-- competition_entries | user_id | uuid | NOT NULL | 
-- competition_entries | click_table_id | uuid | NULL | 
-- competition_entries | started_at | timestamp with time zone | NULL | now()
-- competition_entries | completed_at | timestamp with time zone | NULL | 
-- competition_entries | total_score | integer | NULL | 
-- competition_entries | total_inner_hits | integer | NULL | 
-- competition_entries | total_hits | integer | NULL | 
-- competition_entries | notes | text | NULL | 
-- competition_entries | created_at | timestamp with time zone | NULL | now()
-- competition_entries | updated_at | timestamp with time zone | NULL | now()
-- competition_entries | weapon_id | uuid | NULL | 
-- competition_entries | current_stage_number | integer | NULL | 1
-- competition_entries | current_stage_state | text | NULL | 'pre_hold'::text
-- competition_entries | status | text | NULL | 'not_started'::text
-- competition_entries | current_hold_started_at | timestamp with time zone | NULL | 
-- competition_stage_images | id | uuid | NOT NULL | uuid_generate_v4()
-- competition_stage_images | stage_log_id | uuid | NULL | 
-- competition_stage_images | user_id | uuid | NOT NULL | 
-- competition_stage_images | storage_path | text | NULL | 
-- competition_stage_images | caption | text | NULL | 
-- competition_stage_images | created_at | timestamp with time zone | NULL | now()
-- competition_stage_images | entry_id | uuid | NULL | 
-- competition_stage_images | stage_number | integer | NULL | 
-- competition_stage_images | image_url | text | NULL | 
-- competition_stage_images | uploaded_at | timestamp with time zone | NULL | 
-- competition_stage_images | notes | text | NULL | 
-- competition_stage_logs | id | uuid | NOT NULL | uuid_generate_v4()
-- competition_stage_logs | entry_id | uuid | NOT NULL | 
-- competition_stage_logs | stage_id | uuid | NOT NULL | 
-- competition_stage_logs | user_id | uuid | NOT NULL | 
-- competition_stage_logs | actual_distance_m | integer | NULL | 
-- competition_stage_logs | recommended_clicks | integer | NULL | 
-- competition_stage_logs | used_clicks | integer | NULL | 
-- competition_stage_logs | reset_to_zero | boolean | NULL | false
-- competition_stage_logs | score | integer | NULL | 
-- competition_stage_logs | inner_hits | integer | NULL | 
-- competition_stage_logs | hits | integer | NULL | 
-- competition_stage_logs | duration_seconds | integer | NULL | 
-- competition_stage_logs | notes | text | NULL | 
-- competition_stage_logs | completed_at | timestamp with time zone | NULL | 
-- competition_stage_logs | created_at | timestamp with time zone | NULL | now()
-- competition_stage_logs | updated_at | timestamp with time zone | NULL | now()
-- competition_stage_logs | wind_speed | numeric | NULL | 
-- competition_stage_logs | wind_direction | text | NULL | 
-- competition_stage_logs | recommended_elevation_clicks | numeric | NULL | 
-- competition_stage_logs | used_elevation_clicks | numeric | NULL | 
-- competition_stage_logs | recommended_windage_clicks | numeric | NULL | 
-- competition_stage_logs | used_windage_clicks | numeric | NULL | 
-- competition_stage_logs | ballistic_profile_id | uuid | NULL | 
-- competition_stages | id | uuid | NOT NULL | uuid_generate_v4()
-- competition_stages | competition_id | uuid | NOT NULL | 
-- competition_stages | stage_number | integer | NOT NULL | 
-- competition_stages | name | text | NULL | 
-- competition_stages | field_figure_id | uuid | NULL | 
-- competition_stages | position | text | NULL | 
-- competition_stages | prep_seconds | integer | NULL | 0
-- competition_stages | time_limit_seconds | integer | NOT NULL | 
-- competition_stages | warning_seconds | integer | NULL | 0
-- competition_stages | cooldown_seconds | integer | NULL | 0
-- competition_stages | total_shots | integer | NULL | 5
-- competition_stages | notes | text | NULL | 
-- competition_stages | created_at | timestamp with time zone | NULL | now()
-- competition_stages | distance_m | integer | NULL | 
-- competition_stages | clicks | integer | NULL | 
-- competition_stages | clicks_to_zero | integer | NULL | 
-- competition_stages | description | text | NULL | 
-- competition_stages | field_figure_code | text | NULL | 
-- competition_stages | field_figure_name | text | NULL | 
-- competition_stages | is_preconfigured | boolean | NULL | true
-- competition_templates | id | uuid | NOT NULL | gen_random_uuid()
-- competition_templates | name | text | NOT NULL | 
-- competition_templates | competition_type | text | NULL | 
-- competition_templates | default_stages | integer | NULL | 10
-- competition_templates | default_shoot_time | integer | NULL | 30
-- competition_templates | default_prep_time | integer | NULL | 15
-- competition_templates | default_shots_per_stage | integer | NULL | 10
-- competition_templates | description | text | NULL | 
-- competition_templates | is_active | boolean | NULL | true
-- competition_templates | created_at | timestamp with time zone | NULL | now()
-- competition_templates | updated_at | timestamp with time zone | NULL | now()
-- competition_templates | discipline_id | uuid | NULL | 
-- competition_templates | distance_mode | text | NULL | 
-- competition_templates | sort_order | integer | NULL | 0
-- competition_templates | field_figure_category_id | uuid | NULL | 
-- competitions | id | uuid | NOT NULL | uuid_generate_v4()
-- competitions | user_id | uuid | NOT NULL | 
-- competitions | name | text | NOT NULL | 
-- competitions | notes | text | NULL | 
-- competitions | competition_type | text | NOT NULL | 
-- competitions | discipline_id | uuid | NULL | 
-- competitions | location | text | NULL | 
-- competitions | competition_date | date | NULL | 
-- competitions | is_public | boolean | NULL | false
-- competitions | is_active | boolean | NULL | true
-- competitions | created_at | timestamp with time zone | NULL | now()
-- competitions | updated_at | timestamp with time zone | NULL | now()
-- competitions | status | text | NULL | 'draft'::text
-- competitions | total_stages | integer | NULL | 0
-- competitions | total_shots | integer | NULL | 
-- competitions | shooter_class | text | NULL | 
-- competitions | distance_mode | text | NULL | 'kjent'::text
-- dfs_class_configs | id | uuid | NOT NULL | gen_random_uuid()
-- dfs_class_configs | class_key | text | NOT NULL | 
-- dfs_class_configs | class_name | text | NOT NULL | 
-- dfs_class_configs | sort_order | integer | NOT NULL | 
-- dfs_class_configs | field_type | text | NOT NULL | 
-- dfs_class_configs | bane_distances | ARRAY(_int4) | NOT NULL | '{}'::integer[]
-- dfs_class_configs | field_distance_min_m | integer | NULL | 
-- dfs_class_configs | field_distance_max_m | integer | NULL | 
-- dfs_class_configs | default_caliber | text | NULL | 
-- dfs_class_configs | is_active | boolean | NOT NULL | true
-- dfs_class_configs | description | text | NULL | 
-- dfs_class_configs | created_at | timestamp with time zone | NOT NULL | now()
-- dfs_class_configs | updated_at | timestamp with time zone | NOT NULL | now()
-- disciplines | id | uuid | NOT NULL | uuid_generate_v4()
-- disciplines | code | text | NOT NULL | 
-- disciplines | name | text | NOT NULL | 
-- disciplines | is_active | boolean | NULL | true
-- disciplines | created_at | timestamp with time zone | NULL | now()
-- field_clock_presets | id | uuid | NOT NULL | uuid_generate_v4()
-- field_clock_presets | name | text | NOT NULL | 
-- field_clock_presets | discipline_code | text | NULL | 
-- field_clock_presets | class_code | text | NULL | 
-- field_clock_presets | prep_seconds | integer | NULL | 0
-- field_clock_presets | shoot_seconds | integer | NOT NULL | 
-- field_clock_presets | warning_seconds | integer | NULL | 0
-- field_clock_presets | cooldown_seconds | integer | NULL | 0
-- field_clock_presets | rule_reference | text | NULL | 
-- field_clock_presets | rule_version | text | NULL | 
-- field_clock_presets | is_active | boolean | NULL | true
-- field_clock_presets | created_at | timestamp with time zone | NULL | now()
-- field_figure_categories | id | uuid | NOT NULL | gen_random_uuid()
-- field_figure_categories | name | text | NOT NULL | 
-- field_figure_categories | description | text | NULL | 
-- field_figure_categories | display_order | integer | NULL | 0
-- field_figure_categories | created_at | timestamp with time zone | NULL | now()
-- field_figures | id | uuid | NOT NULL | uuid_generate_v4()
-- field_figures | code | text | NOT NULL | 
-- field_figures | name | text | NOT NULL | 
-- field_figures | description | text | NULL | 
-- field_figures | svg_data | text | NOT NULL | 
-- field_figures | category | text | NULL | 
-- field_figures | difficulty | integer | NULL | 1
-- field_figures | is_active | boolean | NULL | true
-- field_figures | created_at | timestamp with time zone | NULL | now()
-- field_figures | normal_distance | integer | NULL | 
-- field_figures | max_distance | integer | NULL | 
-- field_figures | category_id | uuid | NULL | 
-- field_figures | width_mm | integer | NULL | 
-- field_figures | height_mm | integer | NULL | 
-- field_figures | aim_points | jsonb | NULL | '[]'::jsonb
-- field_figures | usage_notes | text | NULL | 
-- field_figures | order_index | integer | NULL | 0
-- field_figures | distance_m | integer | NULL | 100
-- field_figures | short_code | text | NULL | 
-- field_figures | normal_distance_m | integer | NULL | 
-- field_figures | max_distance_m | integer | NULL | 
-- field_figures | ag3_hk416_max_distance_m | integer | NULL | 
-- field_figures | svg_content | text | NULL | 
-- field_figures | shape_type | text | NULL | 
-- field_figures | notes | text | NULL | 
-- field_figures | updated_at | timestamp with time zone | NULL | now()
-- field_figures | image_url | text | NULL | 
-- field_figures | file_type | text | NULL | 
-- field_figures | is_standard | boolean | NOT NULL | false
-- field_figures | sort_order | integer | NOT NULL | 1000
-- focus_points | id | uuid | NOT NULL | gen_random_uuid()
-- focus_points | user_id | uuid | NOT NULL | 
-- focus_points | text | text | NOT NULL | 
-- focus_points | source_type | text | NOT NULL | 'trening'::text
-- focus_points | source_name | text | NOT NULL | ''::text
-- focus_points | source_id | uuid | NULL | 
-- focus_points | created_at | timestamp with time zone | NULL | now()
-- focus_points | is_resolved | boolean | NOT NULL | false
-- licenses | id | uuid | NOT NULL | gen_random_uuid()
-- licenses | user_id | uuid | NOT NULL | 
-- licenses | product_id | uuid | NOT NULL | 
-- licenses | plan_id | uuid | NOT NULL | 
-- licenses | status | text | NOT NULL | 'trialing'::text
-- licenses | current_period_start | timestamp with time zone | NOT NULL | now()
-- licenses | current_period_end | timestamp with time zone | NOT NULL | 
-- licenses | trial_start | timestamp with time zone | NULL | 
-- licenses | trial_end | timestamp with time zone | NULL | 
-- licenses | cancel_at_period_end | boolean | NOT NULL | false
-- licenses | stripe_customer_id | text | NULL | 
-- licenses | stripe_subscription_id | text | NULL | 
-- licenses | created_at | timestamp with time zone | NOT NULL | now()
-- licenses | updated_at | timestamp with time zone | NOT NULL | now()
-- match_holds | id | uuid | NOT NULL | gen_random_uuid()
-- match_holds | match_session_id | uuid | NOT NULL | 
-- match_holds | order_index | integer | NOT NULL | 
-- match_holds | field_figure_id | uuid | NULL | 
-- match_holds | distance_m | integer | NULL | 
-- match_holds | recommended_clicks | integer | NULL | 
-- match_holds | wind_correction_clicks | integer | NOT NULL | 0
-- match_holds | monitor_image_url | text | NULL | 
-- match_holds | notes | text | NULL | 
-- match_holds | completed | boolean | NOT NULL | false
-- match_holds | started_at | timestamp with time zone | NULL | 
-- match_holds | completed_at | timestamp with time zone | NULL | 
-- match_holds | created_at | timestamp with time zone | NOT NULL | now()
-- match_holds | shooting_time_seconds | integer | NOT NULL | 30
-- match_holds | shot_count | integer | NOT NULL | 6
-- match_holds | field_figure_code | text | NULL | 
-- match_holds | field_figure_name | text | NULL | 
-- match_holds | recommended_wind_clicks | integer | NULL | 0
-- match_holds | is_composite | boolean | NOT NULL | false
-- match_holds | reshoot_of_hold_id | uuid | NULL | 
-- match_holds | counts_for_score | boolean | NOT NULL | true
-- match_holds | elevation_correction_clicks | integer | NULL | 
-- match_sessions | id | uuid | NOT NULL | gen_random_uuid()
-- match_sessions | user_id | uuid | NOT NULL | 
-- match_sessions | template_id | uuid | NULL | 
-- match_sessions | match_name | text | NOT NULL | 
-- match_sessions | match_date | date | NOT NULL | CURRENT_DATE
-- match_sessions | status | text | NOT NULL | 'in_progress'::text
-- match_sessions | current_hold_index | integer | NOT NULL | 0
-- match_sessions | wind_speed_mps | numeric | NULL | 0
-- match_sessions | wind_direction_degrees | integer | NULL | 0
-- match_sessions | notes | text | NULL | 
-- match_sessions | created_at | timestamp with time zone | NOT NULL | now()
-- match_sessions | completed_at | timestamp with time zone | NULL | 
-- match_sessions | click_table_id | uuid | NULL | 
-- match_sessions | shooter_class_id | uuid | NULL | 
-- match_sessions | competition_type | text | NOT NULL | 'grovfelt'::text
-- match_sessions | total_hits | integer | NULL | 
-- match_sessions | inner_hits | integer | NULL | 
-- match_sessions | result_notes | text | NULL | 
-- match_sessions | calculated_shot_count | integer | NULL | 
-- match_sessions | actual_shot_count | integer | NULL | 
-- match_sessions | ammo_inventory_id | uuid | NULL | 
-- match_sessions | ammo_deducted_count | integer | NULL | 
-- match_sessions | distance_mode | text | NULL | 'kjent'::text
-- match_sessions | started_at | timestamp with time zone | NULL | 
-- match_sub_hold_images | id | uuid | NOT NULL | gen_random_uuid()
-- match_sub_hold_images | match_sub_hold_id | uuid | NOT NULL | 
-- match_sub_hold_images | storage_path | text | NOT NULL | 
-- match_sub_hold_images | caption | text | NULL | 
-- match_sub_hold_images | sort_order | integer | NOT NULL | 0
-- match_sub_hold_images | created_at | timestamp with time zone | NULL | now()
-- match_sub_holds | id | uuid | NOT NULL | gen_random_uuid()
-- match_sub_holds | match_hold_id | uuid | NOT NULL | 
-- match_sub_holds | order_index | integer | NOT NULL | 0
-- match_sub_holds | field_figure_id | uuid | NULL | 
-- match_sub_holds | distance_m | integer | NULL | 
-- match_sub_holds | shot_count | integer | NOT NULL | 3
-- match_sub_holds | elevation_clicks | integer | NULL | 
-- match_sub_holds | wind_clicks | integer | NULL | 
-- match_sub_holds | wind_direction | text | NULL | 
-- match_sub_holds | notes | text | NULL | 
-- match_sub_holds | created_at | timestamp with time zone | NULL | now()
-- match_sub_holds | updated_at | timestamp with time zone | NULL | now()
-- plans | id | uuid | NOT NULL | gen_random_uuid()
-- plans | product_id | uuid | NOT NULL | 
-- plans | plan_key | text | NOT NULL | 
-- plans | name | text | NOT NULL | 
-- plans | price_nok | integer | NOT NULL | 
-- plans | billing_interval | text | NOT NULL | 
-- plans | trial_days | integer | NOT NULL | 0
-- plans | is_active | boolean | NOT NULL | true
-- plans | stripe_price_id | text | NULL | 
-- plans | created_at | timestamp with time zone | NOT NULL | now()
-- products | id | uuid | NOT NULL | gen_random_uuid()
-- products | product_key | text | NOT NULL | 
-- products | name | text | NOT NULL | 
-- products | description | text | NULL | 
-- products | is_active | boolean | NOT NULL | true
-- products | created_at | timestamp with time zone | NOT NULL | now()
-- profiles | id | uuid | NOT NULL | 
-- profiles | full_name | text | NULL | 
-- profiles | phone | text | NULL | 
-- profiles | email | text | NULL | 
-- profiles | dfs_shooter_id | text | NULL | 
-- profiles | club_name | text | NULL | 
-- profiles | shooter_class | text | NULL | 
-- profiles | birth_year | integer | NULL | 
-- profiles | avatar_url | text | NULL | 
-- profiles | created_at | timestamp with time zone | NULL | now()
-- profiles | updated_at | timestamp with time zone | NULL | now()
-- profiles | shooter_class_id | uuid | NULL | 
-- profiles | onboarding_completed | boolean | NULL | false
-- profiles | shooting_type | text | NULL | 
-- profiles | caliber_type | text | NULL | 
-- profiles | usage_intent | text | NULL | 
-- profiles | user_mode | text | NULL | 'both'::text
-- profiles | is_demo | boolean | NOT NULL | false
-- profiles | is_disabled | boolean | NOT NULL | false
-- profiles | disabled_at | timestamp with time zone | NULL | 
-- profiles | disabled_by | uuid | NULL | 
-- rifles | id | uuid | NOT NULL | gen_random_uuid()
-- rifles | user_id | uuid | NOT NULL | 
-- rifles | rifle_number | text | NOT NULL | 
-- rifles | name | text | NOT NULL | 
-- rifles | caliber | text | NULL | 
-- rifles | model | text | NULL | 
-- rifles | serial_number | text | NULL | 
-- rifles | notes | text | NULL | 
-- rifles | total_shots | integer | NULL | 0
-- rifles | is_active | boolean | NULL | true
-- rifles | created_at | timestamp with time zone | NULL | now()
-- rifles | updated_at | timestamp with time zone | NULL | now()
-- scorecard_analysis_usage | id | uuid | NOT NULL | gen_random_uuid()
-- scorecard_analysis_usage | user_id | uuid | NOT NULL | 
-- scorecard_analysis_usage | mode | text | NOT NULL | 
-- scorecard_analysis_usage | model | text | NOT NULL | 
-- scorecard_analysis_usage | prompt_version | text | NOT NULL | 
-- scorecard_analysis_usage | estimated_cost_usd | numeric | NULL | 
-- scorecard_analysis_usage | created_at | timestamp with time zone | NOT NULL | now()
-- scorecard_import_settings | id | boolean | NOT NULL | true
-- scorecard_import_settings | max_images_per_import | integer | NOT NULL | 12
-- scorecard_import_settings | max_total_bytes | bigint | NOT NULL | 62914560
-- scorecard_import_settings | updated_at | timestamp with time zone | NOT NULL | now()
-- scorecard_import_settings | max_parallel_reads | integer | NOT NULL | 2
-- scorecard_import_settings | pending_retention_hours | integer | NOT NULL | 168
-- scorecard_import_settings | panel_candidate_hours | integer | NOT NULL | 24
-- scorecard_import_testers | user_id | uuid | NOT NULL | 
-- scorecard_import_testers | note | text | NULL | 
-- scorecard_import_testers | added_at | timestamp with time zone | NOT NULL | now()
-- scorecard_imports | id | uuid | NOT NULL | gen_random_uuid()
-- scorecard_imports | user_id | uuid | NOT NULL | auth.uid()
-- scorecard_imports | training_session_id | uuid | NULL | 
-- scorecard_imports | status | text | NOT NULL | 'pending'::text
-- scorecard_imports | source_system | text | NOT NULL | 'unknown'::text
-- scorecard_imports | original_filename | text | NOT NULL | 
-- scorecard_imports | mime_type | text | NOT NULL | 
-- scorecard_imports | file_size_bytes | integer | NOT NULL | 
-- scorecard_imports | file_sha256 | text | NOT NULL | 
-- scorecard_imports | storage_path | text | NULL | 
-- scorecard_imports | ai_model | text | NULL | 
-- scorecard_imports | prompt_version | text | NULL | 
-- scorecard_imports | reading_schema_version | integer | NULL | 
-- scorecard_imports | original_reading | jsonb | NOT NULL | 
-- scorecard_imports | confirmed_result | jsonb | NULL | 
-- scorecard_imports | classification | jsonb | NULL | 
-- scorecard_imports | program_id | text | NULL | 
-- scorecard_imports | rule_version | text | NULL | 
-- scorecard_imports | rule_revision | integer | NULL | 
-- scorecard_imports | program_snapshot | jsonb | NULL | 
-- scorecard_imports | result_fingerprint | text | NULL | 
-- scorecard_imports | idempotency_key | uuid | NOT NULL | 
-- scorecard_imports | shot_logging_status | text | NOT NULL | 'not_requested'::text
-- scorecard_imports | failure_reason | text | NULL | 
-- scorecard_imports | imported_at | timestamp with time zone | NOT NULL | now()
-- scorecard_imports | confirmed_at | timestamp with time zone | NULL | 
-- scorecard_imports | created_at | timestamp with time zone | NOT NULL | now()
-- scorecard_imports | updated_at | timestamp with time zone | NOT NULL | now()
-- scorecard_imports | import_kind | text | NOT NULL | 'single'::text
-- scorecard_imports | import_mode | text | NOT NULL | 'new_session'::text
-- scorecard_imports | target_session_id | uuid | NULL | 
-- scorecard_imports | source_type | text | NULL | 
-- scorecard_imports | source_id | text | NULL | 
-- scorecard_imports | source_uncertain | boolean | NULL | 
-- scorecard_imports | completeness | text | NULL | 
-- scorecard_imports | selected_panel | jsonb | NULL | 
-- scorecard_original_cleanup | id | uuid | NOT NULL | gen_random_uuid()
-- scorecard_original_cleanup | user_id | uuid | NOT NULL | 
-- scorecard_original_cleanup | import_id | uuid | NULL | 
-- scorecard_original_cleanup | storage_path | text | NOT NULL | 
-- scorecard_original_cleanup | reason | text | NOT NULL | 
-- scorecard_original_cleanup | status | text | NOT NULL | 'pending'::text
-- scorecard_original_cleanup | attempts | integer | NOT NULL | 0
-- scorecard_original_cleanup | last_error | text | NULL | 
-- scorecard_original_cleanup | created_at | timestamp with time zone | NOT NULL | now()
-- scorecard_original_cleanup | updated_at | timestamp with time zone | NOT NULL | now()
-- scorecard_original_cleanup | completed_at | timestamp with time zone | NULL | 
-- scorecard_panel_candidates | id | uuid | NOT NULL | gen_random_uuid()
-- scorecard_panel_candidates | image_id | uuid | NOT NULL | 
-- scorecard_panel_candidates | import_id | uuid | NOT NULL | 
-- scorecard_panel_candidates | user_id | uuid | NOT NULL | 
-- scorecard_panel_candidates | file_sha256 | text | NOT NULL | 
-- scorecard_panel_candidates | ai_model | text | NULL | 
-- scorecard_panel_candidates | prompt_version | text | NULL | 
-- scorecard_panel_candidates | reading_schema_version | integer | NULL | 
-- scorecard_panel_candidates | panels | jsonb | NOT NULL | 
-- scorecard_panel_candidates | usage | jsonb | NULL | 
-- scorecard_panel_candidates | reader_warnings | jsonb | NOT NULL | '[]'::jsonb
-- scorecard_panel_candidates | created_at | timestamp with time zone | NOT NULL | now()
-- scorecard_panel_candidates | expires_at | timestamp with time zone | NOT NULL | 
-- scorecard_source_images | id | uuid | NOT NULL | gen_random_uuid()
-- scorecard_source_images | import_id | uuid | NOT NULL | 
-- scorecard_source_images | user_id | uuid | NOT NULL | auth.uid()
-- scorecard_source_images | image_order | integer | NOT NULL | 
-- scorecard_source_images | storage_path | text | NOT NULL | 
-- scorecard_source_images | file_sha256 | text | NOT NULL | 
-- scorecard_source_images | mime_type | text | NOT NULL | 
-- scorecard_source_images | file_size_bytes | integer | NOT NULL | 
-- scorecard_source_images | original_filename | text | NOT NULL | 
-- scorecard_source_images | status | text | NOT NULL | 'not_analyzed'::text
-- scorecard_source_images | crop | jsonb | NULL | 
-- scorecard_source_images | created_at | timestamp with time zone | NOT NULL | now()
-- scorecard_source_images | updated_at | timestamp with time zone | NOT NULL | now()
-- scorecard_source_observations | id | uuid | NOT NULL | gen_random_uuid()
-- scorecard_source_observations | image_id | uuid | NOT NULL | 
-- scorecard_source_observations | import_id | uuid | NOT NULL | 
-- scorecard_source_observations | user_id | uuid | NOT NULL | auth.uid()
-- scorecard_source_observations | file_sha256 | text | NOT NULL | 
-- scorecard_source_observations | origin | text | NOT NULL | 
-- scorecard_source_observations | ai_model | text | NULL | 
-- scorecard_source_observations | prompt_version | text | NULL | 
-- scorecard_source_observations | reading_schema_version | integer | NULL | 
-- scorecard_source_observations | reading | jsonb | NOT NULL | 
-- scorecard_source_observations | panel | jsonb | NULL | 
-- scorecard_source_observations | usage | jsonb | NULL | 
-- scorecard_source_observations | created_at | timestamp with time zone | NOT NULL | now()
-- shooter_classes | id | uuid | NOT NULL | uuid_generate_v4()
-- shooter_classes | code | text | NOT NULL | 
-- shooter_classes | name | text | NOT NULL | 
-- shooter_classes | category | text | NULL | 
-- shooter_classes | sort_order | integer | NULL | 0
-- shooter_classes | is_active | boolean | NULL | true
-- shooter_classes | created_at | timestamp with time zone | NULL | now()
-- shot_logs | id | uuid | NOT NULL | gen_random_uuid()
-- shot_logs | user_id | uuid | NOT NULL | 
-- shot_logs | ballistic_profile_id | uuid | NULL | 
-- shot_logs | field_figure_id | uuid | NULL | 
-- shot_logs | competition_id | uuid | NULL | 
-- shot_logs | training_entry_id | uuid | NULL | 
-- shot_logs | distance_m | integer | NULL | 
-- shot_logs | recommended_clicks | numeric | NULL | 
-- shot_logs | actual_clicks | numeric | NULL | 
-- shot_logs | wind_direction | text | NULL | 
-- shot_logs | wind_speed_ms | numeric | NULL | 
-- shot_logs | recommended_wind_clicks | numeric | NULL | 
-- shot_logs | actual_wind_clicks | numeric | NULL | 
-- shot_logs | result | text | NULL | 
-- shot_logs | impact_offset_x_mm | integer | NULL | 
-- shot_logs | impact_offset_y_mm | integer | NULL | 
-- shot_logs | temperature_c | integer | NULL | 
-- shot_logs | light_conditions | text | NULL | 
-- shot_logs | notes | text | NULL | 
-- shot_logs | tags | ARRAY(_text) | NULL | 
-- shot_logs | shot_at | timestamp with time zone | NULL | now()
-- shot_logs | created_at | timestamp with time zone | NULL | now()
-- shot_logs | match_hold_id | uuid | NULL | 
-- shot_logs | weapon_id | uuid | NULL | 
-- shot_logs | barrel_id | uuid | NULL | 
-- shot_logs | shots_fired | integer | NULL | 1
-- shot_logs | shot_date | date | NULL | CURRENT_DATE
-- stripe_customers | id | uuid | NOT NULL | gen_random_uuid()
-- stripe_customers | user_id | uuid | NOT NULL | 
-- stripe_customers | stripe_customer_id | text | NOT NULL | 
-- stripe_customers | email | text | NULL | 
-- stripe_customers | created_at | timestamp with time zone | NOT NULL | now()
-- training_entries | id | uuid | NOT NULL | uuid_generate_v4()
-- training_entries | user_id | uuid | NOT NULL | 
-- training_entries | entry_date | date | NOT NULL | CURRENT_DATE
-- training_entries | discipline_id | uuid | NULL | 
-- training_entries | program_id | uuid | NULL | 
-- training_entries | class_code | text | NULL | 
-- training_entries | location | text | NULL | 
-- training_entries | distance_m | integer | NULL | 
-- training_entries | position | text | NULL | 
-- training_entries | shots_total | integer | NULL | 
-- training_entries | score | integer | NULL | 
-- training_entries | inner_hits | integer | NULL | 
-- training_entries | hits | integer | NULL | 
-- training_entries | duration_seconds | integer | NULL | 
-- training_entries | weather | text | NULL | 
-- training_entries | wind_notes | text | NULL | 
-- training_entries | equipment_notes | text | NULL | 
-- training_entries | mental_notes | text | NULL | 
-- training_entries | technical_notes | text | NULL | 
-- training_entries | general_notes | text | NULL | 
-- training_entries | created_at | timestamp with time zone | NULL | now()
-- training_entries | updated_at | timestamp with time zone | NULL | now()
-- training_entries | weapon_id | uuid | NULL | 
-- training_entry_images | id | uuid | NOT NULL | uuid_generate_v4()
-- training_entry_images | entry_id | uuid | NOT NULL | 
-- training_entry_images | user_id | uuid | NOT NULL | 
-- training_entry_images | storage_path | text | NOT NULL | 
-- training_entry_images | caption | text | NULL | 
-- training_entry_images | created_at | timestamp with time zone | NULL | now()
-- training_programs | id | uuid | NOT NULL | uuid_generate_v4()
-- training_programs | discipline_id | uuid | NULL | 
-- training_programs | class_code | text | NULL | 
-- training_programs | name | text | NOT NULL | 
-- training_programs | description | text | NULL | 
-- training_programs | default_shots | integer | NULL | 
-- training_programs | default_time_seconds | integer | NULL | 
-- training_programs | rule_version | text | NULL | 
-- training_programs | is_active | boolean | NULL | true
-- training_programs | created_at | timestamp with time zone | NULL | now()
-- training_series | id | uuid | NOT NULL | gen_random_uuid()
-- training_series | session_id | uuid | NOT NULL | 
-- training_series | user_id | uuid | NOT NULL | 
-- training_series | order_index | integer | NOT NULL | 0
-- training_series | shot_count | integer | NOT NULL | 5
-- training_series | shooting_time_seconds | integer | NULL | 
-- training_series | distance_m | integer | NULL | 
-- training_series | score | integer | NULL | 
-- training_series | inner_hits | integer | NULL | 
-- training_series | hits | integer | NULL | 
-- training_series | notes | text | NULL | 
-- training_series | completed | boolean | NOT NULL | false
-- training_series | started_at | timestamp with time zone | NULL | 
-- training_series | completed_at | timestamp with time zone | NULL | 
-- training_series | created_at | timestamp with time zone | NOT NULL | now()
-- training_series | series_role | text | NULL | 
-- training_series | original_label | text | NULL | 
-- training_series | program_series_ref | text | NULL | 
-- training_series | decimal_score | numeric | NULL | 
-- training_series | scorecard_import_id | uuid | NULL | 
-- training_series | source_image_id | uuid | NULL | 
-- training_series | documentation | text | NULL | 
-- training_series | shot_count_known | boolean | NOT NULL | true
-- training_series_images | id | uuid | NOT NULL | gen_random_uuid()
-- training_series_images | series_id | uuid | NOT NULL | 
-- training_series_images | user_id | uuid | NOT NULL | 
-- training_series_images | storage_path | text | NOT NULL | 
-- training_series_images | caption | text | NULL | 
-- training_series_images | created_at | timestamp with time zone | NOT NULL | now()
-- training_sessions | id | uuid | NOT NULL | gen_random_uuid()
-- training_sessions | user_id | uuid | NOT NULL | 
-- training_sessions | title | text | NOT NULL | ''::text
-- training_sessions | session_date | date | NOT NULL | CURRENT_DATE
-- training_sessions | discipline_id | uuid | NULL | 
-- training_sessions | location | text | NULL | 
-- training_sessions | weapon_id | uuid | NULL | 
-- training_sessions | barrel_id | uuid | NULL | 
-- training_sessions | ammo_inventory_id | uuid | NULL | 
-- training_sessions | class_code | text | NULL | 
-- training_sessions | weather | text | NULL | 
-- training_sessions | wind_notes | text | NULL | 
-- training_sessions | notes | text | NULL | 
-- training_sessions | status | text | NOT NULL | 'active'::text
-- training_sessions | total_shots | integer | NOT NULL | 0
-- training_sessions | total_score | integer | NOT NULL | 0
-- training_sessions | total_inner_hits | integer | NOT NULL | 0
-- training_sessions | completed_at | timestamp with time zone | NULL | 
-- training_sessions | created_at | timestamp with time zone | NOT NULL | now()
-- training_sessions | updated_at | timestamp with time zone | NOT NULL | now()
-- training_sessions | session_type | text | NOT NULL | 'training'::text
-- training_sessions | max_score_possible | integer | NULL | 
-- training_sessions | score_percentage | numeric | NULL | 
-- training_sessions | result_completeness | text | NULL | 
-- training_sessions | inner_hits_complete | boolean | NOT NULL | true
-- training_shots | id | uuid | NOT NULL | gen_random_uuid()
-- training_shots | training_series_id | uuid | NOT NULL | 
-- training_shots | shot_number | integer | NOT NULL | 
-- training_shots | original_notation | text | NOT NULL | 
-- training_shots | value_status | text | NOT NULL | 
-- training_shots | score | integer | NULL | 
-- training_shots | decimal_score | numeric | NULL | 
-- training_shots | is_inner_ten | boolean | NOT NULL | false
-- training_shots | direction | text | NULL | 
-- training_shots | direction_uncertain | boolean | NOT NULL | false
-- training_shots | position | text | NULL | 
-- training_shots | position_source | text | NULL | 
-- training_shots | source_type | text | NOT NULL | 
-- training_shots | created_at | timestamp with time zone | NOT NULL | now()
-- training_shots | original_shot_number | integer | NULL | 
-- training_shots | source_image_id | uuid | NULL | 
-- user_active_setup | user_id | uuid | NOT NULL | 
-- user_active_setup | weapon_id | uuid | NULL | 
-- user_active_setup | barrel_id | uuid | NULL | 
-- user_active_setup | click_table_id | uuid | NULL | 
-- user_active_setup | ballistic_profile_id | uuid | NULL | 
-- user_active_setup | discipline_id | uuid | NULL | 
-- user_active_setup | mode | character varying | NULL | 'general'::character varying
-- user_active_setup | updated_at | timestamp with time zone | NULL | now()
-- user_active_setup | created_at | timestamp with time zone | NULL | now()
-- weapon_barrels | id | uuid | NOT NULL | gen_random_uuid()
-- weapon_barrels | weapon_id | uuid | NOT NULL | 
-- weapon_barrels | barrel_number | text | NOT NULL | 
-- weapon_barrels | barrel_name | text | NULL | 
-- weapon_barrels | installed_date | date | NULL | CURRENT_DATE
-- weapon_barrels | removed_date | date | NULL | 
-- weapon_barrels | total_shots_fired | integer | NULL | 0
-- weapon_barrels | is_active | boolean | NULL | true
-- weapon_barrels | notes | text | NULL | 
-- weapon_barrels | created_at | timestamp with time zone | NULL | now()
-- weapon_barrels | updated_at | timestamp with time zone | NULL | now()
-- weapon_barrels | serial_number | text | NULL | 
-- weapon_barrels | ammo_lifespan_profile | text | NULL | 'field_ammo'::text
-- weapon_barrels | custom_lifespan_limit | integer | NULL | 
-- weapon_shot_logs | id | uuid | NOT NULL | gen_random_uuid()
-- weapon_shot_logs | user_id | uuid | NOT NULL | 
-- weapon_shot_logs | weapon_id | uuid | NOT NULL | 
-- weapon_shot_logs | barrel_id | uuid | NULL | 
-- weapon_shot_logs | shots_fired | integer | NOT NULL | 
-- weapon_shot_logs | shot_date | date | NOT NULL | CURRENT_DATE
-- weapon_shot_logs | comment | text | NULL | 
-- weapon_shot_logs | source | text | NOT NULL | 
-- weapon_shot_logs | created_at | timestamp with time zone | NULL | now()
-- weapon_shot_logs | updated_at | timestamp with time zone | NULL | now()
-- weapon_shot_logs | log_type | text | NOT NULL | 'add'::text
-- weapons | id | uuid | NOT NULL | gen_random_uuid()
-- weapons | user_id | uuid | NOT NULL | 
-- weapons | weapon_number | text | NOT NULL | 
-- weapons | weapon_name | text | NOT NULL | 
-- weapons | weapon_type | text | NULL | 
-- weapons | caliber | text | NULL | 
-- weapons | sight_type | text | NULL | 
-- weapons | is_active | boolean | NULL | true
-- weapons | total_shots_fired | integer | NULL | 0
-- weapons | notes | text | NULL | 
-- weapons | created_at | timestamp with time zone | NULL | now()
-- weapons | updated_at | timestamp with time zone | NULL | now()
-- weapons | last_manual_entry_date | date | NULL | 
-- weapons | last_manual_entry_comment | text | NULL | 

-- ============================================================
-- 2. CONSTRAINTS (tabell | navn | definisjon) (481)
-- ============================================================
-- admin_audit_logs | admin_audit_logs_pkey | PRIMARY KEY (id)
-- ammo_inventory_logs | ammo_inventory_logs_ammo_inventory_id_fkey | FOREIGN KEY (ammo_inventory_id) REFERENCES ammo_inventory(id)
-- ammo_inventory_logs | ammo_inventory_logs_match_session_id_fkey | FOREIGN KEY (match_session_id) REFERENCES match_sessions(id) ON DELETE SET NULL
-- ammo_inventory_logs | ammo_inventory_logs_pkey | PRIMARY KEY (id)
-- ammo_inventory_logs | ammo_inventory_logs_reason_check | CHECK ((reason = ANY (ARRAY['match'::text, 'manual'::text, 'purchase'::text, 'adjustment'::text])))
-- ammo_inventory_logs | ammo_inventory_logs_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id)
-- ammo_inventory | ammo_inventory_barrel_id_fkey | FOREIGN KEY (barrel_id) REFERENCES weapon_barrels(id)
-- ammo_inventory | ammo_inventory_pkey | PRIMARY KEY (id)
-- ammo_inventory | ammo_inventory_usage_type_check | CHECK ((usage_type = ANY (ARRAY['felt'::text, 'bane'::text, 'trening'::text, 'annet'::text])))
-- ammo_inventory | ammo_inventory_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id)
-- ammo_inventory | ammo_inventory_weapon_id_fkey | FOREIGN KEY (weapon_id) REFERENCES weapons(id)
-- ammo_profiles | ammo_profiles_pkey | PRIMARY KEY (id)
-- ammunition_batches | ammunition_batches_ammo_inventory_id_fkey | FOREIGN KEY (ammo_inventory_id) REFERENCES ammo_inventory(id)
-- ammunition_batches | ammunition_batches_ammo_origin_check | CHECK ((ammo_origin = ANY (ARRAY['factory'::text, 'reloaded'::text])))
-- ammunition_batches | ammunition_batches_bullet_weight_gr_check | CHECK (((bullet_weight_gr IS NULL) OR (bullet_weight_gr > (0)::numeric)))
-- ammunition_batches | ammunition_batches_case_length_mm_check | CHECK (((case_length_mm IS NULL) OR (case_length_mm > (0)::numeric)))
-- ammunition_batches | ammunition_batches_case_marking_color_check | CHECK ((case_marking_color = ANY (ARRAY['none'::text, 'red'::text, 'blue'::text, 'green'::text, 'black'::text, 'yellow'::text, 'other'::text])))
-- ammunition_batches | ammunition_batches_case_reload_count_check | CHECK (((case_reload_count IS NULL) OR (case_reload_count >= 0)))
-- ammunition_batches | ammunition_batches_cbto_mm_check | CHECK (((cbto_mm IS NULL) OR (cbto_mm > (0)::numeric)))
-- ammunition_batches | ammunition_batches_col_mm_check | CHECK (((col_mm IS NULL) OR (col_mm > (0)::numeric)))
-- ammunition_batches | ammunition_batches_pkey | PRIMARY KEY (id)
-- ammunition_batches | ammunition_batches_powder_charge_gr_check | CHECK (((powder_charge_gr IS NULL) OR (powder_charge_gr > (0)::numeric)))
-- ammunition_batches | ammunition_batches_quantity_produced_check | CHECK (((quantity_produced IS NULL) OR (quantity_produced >= 0)))
-- ammunition_batches | ammunition_batches_status_check | CHECK ((status = ANY (ARRAY['test_batch'::text, 'in_use'::text, 'blocked'::text, 'depleted'::text, 'archived'::text])))
-- ammunition_batches | ammunition_batches_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- app_admins | app_admins_pkey | PRIMARY KEY (user_id)
-- app_admins | app_admins_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- app_feature_flags | app_feature_flags_pkey | PRIMARY KEY (key)
-- ballistic_click_table | ballistic_click_table_pkey | PRIMARY KEY (id)
-- ballistic_click_table | ballistic_click_table_profile_id_fkey | FOREIGN KEY (profile_id) REFERENCES ballistic_profiles(id) ON DELETE CASCADE
-- ballistic_distance_table | ballistic_distance_table_pkey | PRIMARY KEY (id)
-- ballistic_distance_table | ballistic_distance_table_profile_id_fkey | FOREIGN KEY (profile_id) REFERENCES ballistic_profiles(id) ON DELETE CASCADE
-- ballistic_profiles | ballistic_profiles_ammo_profile_id_fkey | FOREIGN KEY (ammo_profile_id) REFERENCES ammo_profiles(id)
-- ballistic_profiles | ballistic_profiles_barrel_id_fkey | FOREIGN KEY (barrel_id) REFERENCES weapon_barrels(id) ON DELETE SET NULL
-- ballistic_profiles | ballistic_profiles_barrel_requires_weapon | CHECK (((barrel_id IS NULL) OR (weapon_id IS NOT NULL)))
-- ballistic_profiles | ballistic_profiles_pkey | PRIMARY KEY (id)
-- ballistic_profiles | ballistic_profiles_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- ballistic_profiles | ballistic_profiles_weapon_id_fkey | FOREIGN KEY (weapon_id) REFERENCES weapons(id) ON DELETE SET NULL
-- ballistic_wind_table | ballistic_wind_table_pkey | PRIMARY KEY (id)
-- ballistic_wind_table | ballistic_wind_table_profile_id_fkey | FOREIGN KEY (profile_id) REFERENCES ballistic_profiles(id) ON DELETE CASCADE
-- billing_events | billing_events_license_id_fkey | FOREIGN KEY (license_id) REFERENCES licenses(id) ON DELETE SET NULL
-- billing_events | billing_events_pkey | PRIMARY KEY (id)
-- billing_events | billing_events_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- click_table_rows | click_table_rows_click_table_id_fkey | FOREIGN KEY (click_table_id) REFERENCES click_tables(id) ON DELETE CASCADE
-- click_table_rows | click_table_rows_pkey | PRIMARY KEY (id)
-- click_tables | click_tables_ballistic_profile_id_fkey | FOREIGN KEY (ballistic_profile_id) REFERENCES ballistic_profiles(id) ON DELETE SET NULL
-- click_tables | click_tables_barrel_id_fkey | FOREIGN KEY (barrel_id) REFERENCES weapon_barrels(id) ON DELETE SET NULL
-- click_tables | click_tables_barrel_requires_weapon | CHECK (((barrel_id IS NULL) OR (weapon_id IS NOT NULL)))
-- click_tables | click_tables_click_value_positive | CHECK ((click_value_cm_100m > (0)::numeric))
-- click_tables | click_tables_pkey | PRIMARY KEY (id)
-- click_tables | click_tables_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- click_tables | click_tables_weapon_id_fkey | FOREIGN KEY (weapon_id) REFERENCES weapons(id) ON DELETE SET NULL
-- click_tables | click_tables_wind_clicks_per_10ms_100m_check | CHECK ((wind_clicks_per_10ms_100m > (0)::numeric))
-- competition_ai_summaries | competition_ai_summaries_data_quality_check | CHECK ((data_quality = ANY (ARRAY['complete'::text, 'partial'::text, 'minimal'::text])))
-- competition_ai_summaries | competition_ai_summaries_entry_id_fkey | FOREIGN KEY (entry_id) REFERENCES competition_entries(id) ON DELETE CASCADE
-- competition_ai_summaries | competition_ai_summaries_pkey | PRIMARY KEY (id)
-- competition_ai_summaries | competition_ai_summaries_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id)
-- competition_entries | competition_entries_click_table_id_fkey | FOREIGN KEY (click_table_id) REFERENCES click_tables(id)
-- competition_entries | competition_entries_competition_id_fkey | FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE
-- competition_entries | competition_entries_pkey | PRIMARY KEY (id)
-- competition_entries | competition_entries_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- competition_entries | competition_entries_weapon_id_fkey | FOREIGN KEY (weapon_id) REFERENCES weapons(id) ON DELETE SET NULL
-- competition_stage_images | check_image_reference | CHECK (((stage_log_id IS NOT NULL) OR ((entry_id IS NOT NULL) AND (stage_number IS NOT NULL))))
-- competition_stage_images | competition_stage_images_entry_id_fkey | FOREIGN KEY (entry_id) REFERENCES competition_entries(id) ON DELETE CASCADE
-- competition_stage_images | competition_stage_images_pkey | PRIMARY KEY (id)
-- competition_stage_images | competition_stage_images_stage_log_id_fkey | FOREIGN KEY (stage_log_id) REFERENCES competition_stage_logs(id) ON DELETE CASCADE
-- competition_stage_images | competition_stage_images_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- competition_stage_logs | competition_stage_logs_ballistic_profile_id_fkey | FOREIGN KEY (ballistic_profile_id) REFERENCES ballistic_profiles(id) ON DELETE SET NULL
-- competition_stage_logs | competition_stage_logs_entry_id_fkey | FOREIGN KEY (entry_id) REFERENCES competition_entries(id) ON DELETE CASCADE
-- competition_stage_logs | competition_stage_logs_pkey | PRIMARY KEY (id)
-- competition_stage_logs | competition_stage_logs_stage_id_fkey | FOREIGN KEY (stage_id) REFERENCES competition_stages(id) ON DELETE CASCADE
-- competition_stage_logs | competition_stage_logs_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- competition_stages | competition_stages_competition_id_fkey | FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE
-- competition_stages | competition_stages_figure_id_fkey | FOREIGN KEY (field_figure_id) REFERENCES field_figures(id)
-- competition_stages | competition_stages_pkey | PRIMARY KEY (id)
-- competition_templates | class_defaults_competition_type_check | CHECK ((competition_type = ANY (ARRAY['felt'::text, 'bane'::text])))
-- competition_templates | class_defaults_pkey | PRIMARY KEY (id)
-- competition_templates | competition_templates_discipline_id_fkey | FOREIGN KEY (discipline_id) REFERENCES disciplines(id)
-- competition_templates | competition_templates_distance_mode_check | CHECK ((distance_mode = ANY (ARRAY['kjent'::text, 'ukjent'::text, 'blandet'::text, NULL::text])))
-- competition_templates | competition_templates_field_figure_category_id_fkey | FOREIGN KEY (field_figure_category_id) REFERENCES field_figure_categories(id)
-- competitions | competitions_competition_type_check | CHECK ((competition_type = ANY (ARRAY['bane'::text, 'grovfelt'::text, 'finfelt'::text])))
-- competitions | competitions_created_by_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- competitions | competitions_discipline_id_fkey | FOREIGN KEY (discipline_id) REFERENCES disciplines(id)
-- competitions | competitions_pkey | PRIMARY KEY (id)
-- competitions | competitions_status_check | CHECK ((status = ANY (ARRAY['draft'::text, 'configured'::text, 'active'::text, 'completed'::text])))
-- dfs_class_configs | dfs_class_configs_class_key_key | UNIQUE (class_key)
-- dfs_class_configs | dfs_class_configs_field_type_check | CHECK ((field_type = ANY (ARRAY['finfelt'::text, 'grovfelt'::text])))
-- dfs_class_configs | dfs_class_configs_pkey | PRIMARY KEY (id)
-- disciplines | disciplines_code_key | UNIQUE (code)
-- disciplines | disciplines_pkey | PRIMARY KEY (id)
-- field_clock_presets | field_clock_presets_pkey | PRIMARY KEY (id)
-- field_figure_categories | field_figure_categories_name_key | UNIQUE (name)
-- field_figure_categories | field_figure_categories_pkey | PRIMARY KEY (id)
-- field_figures | field_figures_category_id_fkey | FOREIGN KEY (category_id) REFERENCES field_figure_categories(id) ON DELETE SET NULL
-- field_figures | field_figures_code_key | UNIQUE (code)
-- field_figures | field_figures_pkey | PRIMARY KEY (id)
-- focus_points | focus_points_pkey | PRIMARY KEY (id)
-- focus_points | focus_points_source_type_check | CHECK ((source_type = ANY (ARRAY['felt'::text, 'bane'::text, 'trening'::text])))
-- focus_points | focus_points_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- licenses | licenses_pkey | PRIMARY KEY (id)
-- licenses | licenses_plan_id_fkey | FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE CASCADE
-- licenses | licenses_product_id_fkey | FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
-- licenses | licenses_status_check | CHECK ((status = ANY (ARRAY['trialing'::text, 'active'::text, 'past_due'::text, 'canceled'::text, 'expired'::text])))
-- licenses | licenses_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- match_holds | match_holds_field_figure_id_fkey | FOREIGN KEY (field_figure_id) REFERENCES field_figures(id) ON DELETE RESTRICT
-- match_holds | match_holds_match_session_id_fkey | FOREIGN KEY (match_session_id) REFERENCES match_sessions(id) ON DELETE CASCADE
-- match_holds | match_holds_pkey | PRIMARY KEY (id)
-- match_holds | match_holds_reshoot_of_hold_id_fkey | FOREIGN KEY (reshoot_of_hold_id) REFERENCES match_holds(id) ON DELETE SET NULL
-- match_holds | valid_distance | CHECK (((distance_m IS NULL) OR (distance_m > 0)))
-- match_holds | valid_shot_count | CHECK (((shot_count >= 1) AND (shot_count <= 20)))
-- match_sessions | match_sessions_ammo_inventory_id_fkey | FOREIGN KEY (ammo_inventory_id) REFERENCES ammo_inventory(id)
-- match_sessions | match_sessions_click_table_id_fkey | FOREIGN KEY (click_table_id) REFERENCES click_tables(id) ON DELETE SET NULL
-- match_sessions | match_sessions_competition_type_check | CHECK ((competition_type = ANY (ARRAY['grovfelt'::text, 'finfelt'::text])))
-- match_sessions | match_sessions_pkey | PRIMARY KEY (id)
-- match_sessions | match_sessions_shooter_class_id_fkey | FOREIGN KEY (shooter_class_id) REFERENCES shooter_classes(id) ON DELETE SET NULL
-- match_sessions | match_sessions_template_id_fkey | FOREIGN KEY (template_id) REFERENCES competition_templates(id) ON DELETE SET NULL
-- match_sessions | match_sessions_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- match_sessions | valid_status | CHECK ((status = ANY (ARRAY['setup'::text, 'in_progress'::text, 'completed'::text, 'paused'::text])))
-- match_sessions | valid_wind_direction | CHECK (((wind_direction_degrees >= 0) AND (wind_direction_degrees < 360)))
-- match_sub_hold_images | match_sub_hold_images_match_sub_hold_id_fkey | FOREIGN KEY (match_sub_hold_id) REFERENCES match_sub_holds(id) ON DELETE CASCADE
-- match_sub_hold_images | match_sub_hold_images_pkey | PRIMARY KEY (id)
-- match_sub_holds | match_sub_holds_field_figure_id_fkey | FOREIGN KEY (field_figure_id) REFERENCES field_figures(id) ON DELETE SET NULL
-- match_sub_holds | match_sub_holds_match_hold_id_fkey | FOREIGN KEY (match_hold_id) REFERENCES match_holds(id) ON DELETE CASCADE
-- match_sub_holds | match_sub_holds_pkey | PRIMARY KEY (id)
-- match_sub_holds | match_sub_holds_shot_count_check | CHECK (((shot_count >= 1) AND (shot_count <= 20)))
-- match_sub_holds | valid_sub_hold_distance | CHECK (((distance_m IS NULL) OR (distance_m > 0)))
-- plans | plans_billing_interval_check | CHECK ((billing_interval = ANY (ARRAY['month'::text, 'year'::text])))
-- plans | plans_pkey | PRIMARY KEY (id)
-- plans | plans_plan_key_key | UNIQUE (plan_key)
-- plans | plans_product_id_fkey | FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
-- products | products_pkey | PRIMARY KEY (id)
-- products | products_product_key_key | UNIQUE (product_key)
-- profiles | profiles_id_fkey | FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE
-- profiles | profiles_pkey | PRIMARY KEY (id)
-- profiles | profiles_shooter_class_id_fkey | FOREIGN KEY (shooter_class_id) REFERENCES shooter_classes(id)
-- rifles | rifles_pkey | PRIMARY KEY (id)
-- rifles | rifles_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- rifles | rifles_user_id_rifle_number_key | UNIQUE (user_id, rifle_number)
-- scorecard_analysis_usage | scorecard_analysis_usage_mode_check | CHECK ((mode = ANY (ARRAY['admin'::text, 'user'::text])))
-- scorecard_analysis_usage | scorecard_analysis_usage_pkey | PRIMARY KEY (id)
-- scorecard_analysis_usage | scorecard_analysis_usage_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- scorecard_import_settings | scorecard_import_settings_id_check | CHECK (id)
-- scorecard_import_settings | scorecard_import_settings_max_images_per_import_check | CHECK (((max_images_per_import >= 1) AND (max_images_per_import <= 50)))
-- scorecard_import_settings | scorecard_import_settings_max_parallel_reads_check | CHECK (((max_parallel_reads >= 1) AND (max_parallel_reads <= 6)))
-- scorecard_import_settings | scorecard_import_settings_max_total_bytes_check | CHECK (((max_total_bytes >= 1048576) AND (max_total_bytes <= 524288000)))
-- scorecard_import_settings | scorecard_import_settings_panel_candidate_hours_check | CHECK (((panel_candidate_hours >= 1) AND (panel_candidate_hours <= 168)))
-- scorecard_import_settings | scorecard_import_settings_pending_retention_hours_check | CHECK (((pending_retention_hours >= 1) AND (pending_retention_hours <= 2160)))
-- scorecard_import_settings | scorecard_import_settings_pkey | PRIMARY KEY (id)
-- scorecard_import_testers | scorecard_import_testers_note_check | CHECK (((note IS NULL) OR (char_length(note) <= 200)))
-- scorecard_import_testers | scorecard_import_testers_pkey | PRIMARY KEY (user_id)
-- scorecard_import_testers | scorecard_import_testers_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- scorecard_imports | scorecard_imports_completed_has_session | CHECK (((status <> 'completed'::text) OR (training_session_id IS NOT NULL)))
-- scorecard_imports | scorecard_imports_completeness_check | CHECK ((completeness = ANY (ARRAY['complete'::text, 'partial'::text, 'in_progress'::text, 'aggregates_only'::text, 'partial_shots'::text, 'unknown'::text])))
-- scorecard_imports | scorecard_imports_file_sha256_check | CHECK ((file_sha256 ~ '^[0-9a-f]{64}$'::text))
-- scorecard_imports | scorecard_imports_file_size_bytes_check | CHECK (((file_size_bytes > 0) AND (file_size_bytes <= 26214400)))
-- scorecard_imports | scorecard_imports_import_kind_check | CHECK ((import_kind = ANY (ARRAY['single'::text, 'collection'::text])))
-- scorecard_imports | scorecard_imports_import_mode_check | CHECK ((import_mode = ANY (ARRAY['new_session'::text, 'supplement_active'::text, 'supplement_saved'::text])))
-- scorecard_imports | scorecard_imports_mime_type_check | CHECK ((mime_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text])))
-- scorecard_imports | scorecard_imports_original_filename_check | CHECK (((char_length(original_filename) >= 1) AND (char_length(original_filename) <= 255)))
-- scorecard_imports | scorecard_imports_pkey | PRIMARY KEY (id)
-- scorecard_imports | scorecard_imports_shot_logging_status_check | CHECK ((shot_logging_status = 'not_requested'::text))
-- scorecard_imports | scorecard_imports_source_id_check | CHECK ((source_id = ANY (ARRAY['megalink_scorecard'::text, 'kongsberg_scorecard'::text, 'megalink_monitor'::text, 'kongsberg_monitor'::text, 'megalink_live'::text, 'kongsberg_w5_live'::text, 'unknown'::text, 'mixed'::text])))
-- scorecard_imports | scorecard_imports_source_system_check | CHECK ((source_system = ANY (ARRAY['megalink'::text, 'kongsberg'::text, 'unknown'::text])))
-- scorecard_imports | scorecard_imports_source_type_check | CHECK ((source_type = ANY (ARRAY['scorecard'::text, 'monitor'::text, 'live'::text, 'unknown'::text])))
-- scorecard_imports | scorecard_imports_status_check | CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text, 'failed'::text])))
-- scorecard_imports | scorecard_imports_target_session_id_fkey | FOREIGN KEY (target_session_id) REFERENCES training_sessions(id) ON DELETE CASCADE
-- scorecard_imports | scorecard_imports_training_session_id_fkey | FOREIGN KEY (training_session_id) REFERENCES training_sessions(id) ON DELETE CASCADE
-- scorecard_imports | scorecard_imports_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- scorecard_imports | scorecard_imports_user_idem_key | UNIQUE (user_id, idempotency_key)
-- scorecard_original_cleanup | scorecard_original_cleanup_pkey | PRIMARY KEY (id)
-- scorecard_original_cleanup | scorecard_original_cleanup_reason_check | CHECK ((reason = ANY (ARRAY['session_deleted'::text, 'import_deleted'::text, 'import_failed'::text, 'import_cancelled'::text, 'orphan'::text])))
-- scorecard_original_cleanup | scorecard_original_cleanup_status_check | CHECK ((status = ANY (ARRAY['pending'::text, 'done'::text, 'cancelled'::text, 'failed'::text])))
-- scorecard_original_cleanup | scorecard_original_cleanup_storage_path_key | UNIQUE (storage_path)
-- scorecard_panel_candidates | scorecard_panel_candidates_image_id_fkey | FOREIGN KEY (image_id) REFERENCES scorecard_source_images(id) ON DELETE CASCADE
-- scorecard_panel_candidates | scorecard_panel_candidates_image_id_key | UNIQUE (image_id)
-- scorecard_panel_candidates | scorecard_panel_candidates_import_id_fkey | FOREIGN KEY (import_id) REFERENCES scorecard_imports(id) ON DELETE CASCADE
-- scorecard_panel_candidates | scorecard_panel_candidates_pkey | PRIMARY KEY (id)
-- scorecard_panel_candidates | scorecard_panel_candidates_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- scorecard_source_images | scorecard_source_images_file_sha256_check | CHECK ((file_sha256 ~ '^[0-9a-f]{64}$'::text))
-- scorecard_source_images | scorecard_source_images_file_size_bytes_check | CHECK (((file_size_bytes > 0) AND (file_size_bytes <= 26214400)))
-- scorecard_source_images | scorecard_source_images_image_order_check | CHECK (((image_order >= 1) AND (image_order <= 50)))
-- scorecard_source_images | scorecard_source_images_import_id_fkey | FOREIGN KEY (import_id) REFERENCES scorecard_imports(id) ON DELETE CASCADE
-- scorecard_source_images | scorecard_source_images_import_sha | UNIQUE (import_id, file_sha256)
-- scorecard_source_images | scorecard_source_images_mime_type_check | CHECK ((mime_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text])))
-- scorecard_source_images | scorecard_source_images_original_filename_check | CHECK (((char_length(original_filename) >= 1) AND (char_length(original_filename) <= 255)))
-- scorecard_source_images | scorecard_source_images_pkey | PRIMARY KEY (id)
-- scorecard_source_images | scorecard_source_images_status_check | CHECK ((status = ANY (ARRAY['not_analyzed'::text, 'analyzing'::text, 'analyzed'::text, 'needs_review'::text, 'failed'::text, 'selected'::text, 'processed'::text])))
-- scorecard_source_images | scorecard_source_images_storage_path_key | UNIQUE (storage_path)
-- scorecard_source_images | scorecard_source_images_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- scorecard_source_observations | scorecard_source_observations_file_sha256_check | CHECK ((file_sha256 ~ '^[0-9a-f]{64}$'::text))
-- scorecard_source_observations | scorecard_source_observations_image_id_fkey | FOREIGN KEY (image_id) REFERENCES scorecard_source_images(id) ON DELETE CASCADE
-- scorecard_source_observations | scorecard_source_observations_import_id_fkey | FOREIGN KEY (import_id) REFERENCES scorecard_imports(id) ON DELETE CASCADE
-- scorecard_source_observations | scorecard_source_observations_origin_check | CHECK ((origin = ANY (ARRAY['ai'::text, 'reused'::text, 'manual'::text])))
-- scorecard_source_observations | scorecard_source_observations_pkey | PRIMARY KEY (id)
-- scorecard_source_observations | scorecard_source_observations_reading_check | CHECK (((jsonb_typeof(reading) = 'object'::text) AND (octet_length((reading)::text) <= 524288)))
-- scorecard_source_observations | scorecard_source_observations_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- shooter_classes | shooter_classes_code_key | UNIQUE (code)
-- shooter_classes | shooter_classes_pkey | PRIMARY KEY (id)
-- shot_logs | shot_logs_ballistic_profile_id_fkey | FOREIGN KEY (ballistic_profile_id) REFERENCES ballistic_profiles(id) ON DELETE SET NULL
-- shot_logs | shot_logs_barrel_id_fkey | FOREIGN KEY (barrel_id) REFERENCES weapon_barrels(id)
-- shot_logs | shot_logs_competition_id_fkey | FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE SET NULL
-- shot_logs | shot_logs_field_figure_id_fkey | FOREIGN KEY (field_figure_id) REFERENCES field_figures(id) ON DELETE SET NULL
-- shot_logs | shot_logs_match_hold_id_fkey | FOREIGN KEY (match_hold_id) REFERENCES match_holds(id) ON DELETE SET NULL
-- shot_logs | shot_logs_pkey | PRIMARY KEY (id)
-- shot_logs | shot_logs_training_entry_id_fkey | FOREIGN KEY (training_entry_id) REFERENCES training_entries(id) ON DELETE SET NULL
-- shot_logs | shot_logs_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- shot_logs | shot_logs_weapon_id_fkey | FOREIGN KEY (weapon_id) REFERENCES weapons(id)
-- stripe_customers | stripe_customers_pkey | PRIMARY KEY (id)
-- stripe_customers | stripe_customers_stripe_customer_id_key | UNIQUE (stripe_customer_id)
-- stripe_customers | stripe_customers_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- stripe_customers | stripe_customers_user_id_key | UNIQUE (user_id)
-- training_entries | training_entries_discipline_id_fkey | FOREIGN KEY (discipline_id) REFERENCES disciplines(id)
-- training_entries | training_entries_pkey | PRIMARY KEY (id)
-- training_entries | training_entries_program_id_fkey | FOREIGN KEY (program_id) REFERENCES training_programs(id)
-- training_entries | training_entries_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- training_entries | training_entries_weapon_id_fkey | FOREIGN KEY (weapon_id) REFERENCES weapons(id) ON DELETE SET NULL
-- training_entry_images | training_entry_images_entry_id_fkey | FOREIGN KEY (entry_id) REFERENCES training_entries(id) ON DELETE CASCADE
-- training_entry_images | training_entry_images_pkey | PRIMARY KEY (id)
-- training_entry_images | training_entry_images_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- training_programs | training_programs_discipline_id_fkey | FOREIGN KEY (discipline_id) REFERENCES disciplines(id) ON DELETE CASCADE
-- training_programs | training_programs_pkey | PRIMARY KEY (id)
-- training_series_images | training_series_images_pkey | PRIMARY KEY (id)
-- training_series_images | training_series_images_series_id_fkey | FOREIGN KEY (series_id) REFERENCES training_series(id) ON DELETE CASCADE
-- training_series_images | training_series_images_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- training_series | training_series_documentation_check | CHECK ((documentation = ANY (ARRAY['complete'::text, 'aggregate_only'::text, 'partial_shots'::text])))
-- training_series | training_series_pkey | PRIMARY KEY (id)
-- training_series | training_series_scorecard_import_id_fkey | FOREIGN KEY (scorecard_import_id) REFERENCES scorecard_imports(id) ON DELETE SET NULL
-- training_series | training_series_series_role_check | CHECK ((series_role = ANY (ARRAY['sighter'::text, 'program'::text, 'omgang'::text, 'extra'::text, 'unclassified'::text])))
-- training_series | training_series_session_id_fkey | FOREIGN KEY (session_id) REFERENCES training_sessions(id) ON DELETE CASCADE
-- training_series | training_series_source_image_id_fkey | FOREIGN KEY (source_image_id) REFERENCES scorecard_source_images(id) ON DELETE SET NULL
-- training_series | training_series_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- training_sessions | training_sessions_ammo_inventory_id_fkey | FOREIGN KEY (ammo_inventory_id) REFERENCES ammo_inventory(id) ON DELETE SET NULL
-- training_sessions | training_sessions_barrel_id_fkey | FOREIGN KEY (barrel_id) REFERENCES weapon_barrels(id) ON DELETE SET NULL
-- training_sessions | training_sessions_discipline_id_fkey | FOREIGN KEY (discipline_id) REFERENCES disciplines(id) ON DELETE SET NULL
-- training_sessions | training_sessions_pkey | PRIMARY KEY (id)
-- training_sessions | training_sessions_result_completeness_check | CHECK ((result_completeness = ANY (ARRAY['complete'::text, 'partial'::text, 'in_progress'::text, 'aggregates_only'::text, 'partial_shots'::text, 'unknown'::text])))
-- training_sessions | training_sessions_status_check | CHECK ((status = ANY (ARRAY['active'::text, 'completed'::text, 'cancelled'::text])))
-- training_sessions | training_sessions_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- training_sessions | training_sessions_weapon_id_fkey | FOREIGN KEY (weapon_id) REFERENCES weapons(id) ON DELETE SET NULL
-- training_shots | training_shots_decimal_matches | CHECK (((decimal_score IS NULL) OR ((decimal_score >= (score)::numeric) AND (decimal_score < ((score + 1))::numeric))))
-- training_shots | training_shots_decimal_score_check | CHECK (((decimal_score >= (0)::numeric) AND (decimal_score < (11)::numeric)))
-- training_shots | training_shots_direction_check | CHECK ((direction = ANY (ARRAY['C'::text, 'N'::text, 'NE'::text, 'E'::text, 'SE'::text, 'S'::text, 'SW'::text, 'W'::text, 'NW'::text])))
-- training_shots | training_shots_inner_is_ten | CHECK (((NOT is_inner_ten) OR (score = 10)))
-- training_shots | training_shots_original_notation_check | CHECK (((char_length(original_notation) >= 1) AND (char_length(original_notation) <= 16)))
-- training_shots | training_shots_original_shot_number_check | CHECK (((original_shot_number >= 1) AND (original_shot_number <= 999)))
-- training_shots | training_shots_pkey | PRIMARY KEY (id)
-- training_shots | training_shots_position_source_check | CHECK ((position_source = ANY (ARRAY['card'::text, 'user'::text])))
-- training_shots | training_shots_score_check | CHECK (((score >= 0) AND (score <= 10)))
-- training_shots | training_shots_series_number | UNIQUE (training_series_id, shot_number)
-- training_shots | training_shots_shot_number_check | CHECK (((shot_number >= 1) AND (shot_number <= 200)))
-- training_shots | training_shots_source_image_id_fkey | FOREIGN KEY (source_image_id) REFERENCES scorecard_source_images(id) ON DELETE SET NULL
-- training_shots | training_shots_source_type_check | CHECK ((source_type = ANY (ARRAY['scorecard_ai'::text, 'scorecard_manual'::text, 'electronic'::text])))
-- training_shots | training_shots_status_score | CHECK ((((value_status = 'valid'::text) AND (score IS NOT NULL)) OR ((value_status = 'miss'::text) AND (score = 0) AND (NOT is_inner_ten)) OR ((value_status = 'invalid'::text) AND (score IS NULL) AND (decimal_score IS NULL) AND (NOT is_inner_ten))))
-- training_shots | training_shots_training_series_id_fkey | FOREIGN KEY (training_series_id) REFERENCES training_series(id) ON DELETE CASCADE
-- training_shots | training_shots_value_status_check | CHECK ((value_status = ANY (ARRAY['valid'::text, 'miss'::text, 'invalid'::text])))
-- user_active_setup | user_active_setup_ballistic_profile_id_fkey | FOREIGN KEY (ballistic_profile_id) REFERENCES ballistic_profiles(id) ON DELETE SET NULL
-- user_active_setup | user_active_setup_barrel_id_fkey | FOREIGN KEY (barrel_id) REFERENCES weapon_barrels(id) ON DELETE SET NULL
-- user_active_setup | user_active_setup_click_table_id_fkey | FOREIGN KEY (click_table_id) REFERENCES click_tables(id) ON DELETE SET NULL
-- user_active_setup | user_active_setup_discipline_id_fkey | FOREIGN KEY (discipline_id) REFERENCES disciplines(id) ON DELETE SET NULL
-- user_active_setup | user_active_setup_pkey | PRIMARY KEY (user_id)
-- user_active_setup | user_active_setup_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- user_active_setup | user_active_setup_weapon_id_fkey | FOREIGN KEY (weapon_id) REFERENCES weapons(id) ON DELETE SET NULL
-- weapon_barrels | weapon_barrels_ammo_lifespan_profile_check | CHECK ((ammo_lifespan_profile = ANY (ARRAY['field_ammo'::text, 'recruit_ammo'::text, 'custom'::text])))
-- weapon_barrels | weapon_barrels_pkey | PRIMARY KEY (id)
-- weapon_barrels | weapon_barrels_weapon_id_fkey | FOREIGN KEY (weapon_id) REFERENCES weapons(id) ON DELETE CASCADE
-- weapon_shot_logs | weapon_shot_logs_barrel_id_fkey | FOREIGN KEY (barrel_id) REFERENCES weapon_barrels(id) ON DELETE SET NULL
-- weapon_shot_logs | weapon_shot_logs_log_type_check | CHECK ((log_type = ANY (ARRAY['add'::text, 'correction'::text])))
-- weapon_shot_logs | weapon_shot_logs_pkey | PRIMARY KEY (id)
-- weapon_shot_logs | weapon_shot_logs_shots_fired_check | CHECK ((shots_fired > 0))
-- weapon_shot_logs | weapon_shot_logs_source_check | CHECK ((source = ANY (ARRAY['dashboard'::text, 'weapons_page'::text, 'quick_assistant'::text, 'match'::text, 'training'::text])))
-- weapon_shot_logs | weapon_shot_logs_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
-- weapon_shot_logs | weapon_shot_logs_weapon_id_fkey | FOREIGN KEY (weapon_id) REFERENCES weapons(id) ON DELETE CASCADE
-- weapons | weapons_pkey | PRIMARY KEY (id)
-- weapons | weapons_user_id_fkey | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) AND (admin_user_id = auth.uid()))
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: (EXISTS ( SELECT 1
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: (EXISTS ( SELECT 1
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM ammo_inventory ai
--   WHERE ((ai.id = ammunition_batches.ammo_inventory_id) AND (ai.user_id = auth.uid())))))
--    FROM ammo_inventory ai
--   WHERE ((ai.id = ammunition_batches.ammo_inventory_id) AND (ai.user_id = auth.uid())))))
--    FROM ballistic_profiles
--   WHERE ((ballistic_profiles.id = ballistic_click_table.profile_id) AND (ballistic_profiles.user_id = auth.uid()))))
--    FROM ballistic_profiles
--   WHERE ((ballistic_profiles.id = ballistic_click_table.profile_id) AND (ballistic_profiles.user_id = auth.uid())))) | CHECK: -
--    FROM ballistic_profiles
--   WHERE ((ballistic_profiles.id = ballistic_click_table.profile_id) AND (ballistic_profiles.user_id = auth.uid())))) | CHECK: (EXISTS ( SELECT 1
--    FROM ballistic_profiles
--   WHERE ((ballistic_profiles.id = ballistic_click_table.profile_id) AND (ballistic_profiles.user_id = auth.uid()))))
--    FROM ballistic_profiles
--   WHERE ((ballistic_profiles.id = ballistic_click_table.profile_id) AND (ballistic_profiles.user_id = auth.uid())))) | CHECK: -
--    FROM ballistic_profiles
--   WHERE ((ballistic_profiles.id = ballistic_distance_table.profile_id) AND (ballistic_profiles.user_id = auth.uid()))))
--    FROM ballistic_profiles
--   WHERE ((ballistic_profiles.id = ballistic_distance_table.profile_id) AND (ballistic_profiles.user_id = auth.uid())))) | CHECK: -
--    FROM ballistic_profiles
--   WHERE ((ballistic_profiles.id = ballistic_distance_table.profile_id) AND (ballistic_profiles.user_id = auth.uid())))) | CHECK: (EXISTS ( SELECT 1
--    FROM ballistic_profiles
--   WHERE ((ballistic_profiles.id = ballistic_distance_table.profile_id) AND (ballistic_profiles.user_id = auth.uid()))))
--    FROM ballistic_profiles
--   WHERE ((ballistic_profiles.id = ballistic_distance_table.profile_id) AND (ballistic_profiles.user_id = auth.uid())))) | CHECK: -
--    FROM ballistic_profiles
--   WHERE ((ballistic_profiles.id = ballistic_wind_table.profile_id) AND (ballistic_profiles.user_id = auth.uid()))))
--    FROM ballistic_profiles
--   WHERE ((ballistic_profiles.id = ballistic_wind_table.profile_id) AND (ballistic_profiles.user_id = auth.uid())))) | CHECK: -
--    FROM ballistic_profiles
--   WHERE ((ballistic_profiles.id = ballistic_wind_table.profile_id) AND (ballistic_profiles.user_id = auth.uid())))) | CHECK: (EXISTS ( SELECT 1
--    FROM ballistic_profiles
--   WHERE ((ballistic_profiles.id = ballistic_wind_table.profile_id) AND (ballistic_profiles.user_id = auth.uid()))))
--    FROM ballistic_profiles
--   WHERE ((ballistic_profiles.id = ballistic_wind_table.profile_id) AND (ballistic_profiles.user_id = auth.uid())))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM click_tables
--   WHERE ((click_tables.id = click_table_rows.click_table_id) AND (click_tables.user_id = auth.uid())))) | CHECK: -
--    FROM click_tables
--   WHERE ((click_tables.id = click_table_rows.click_table_id) AND (click_tables.user_id = auth.uid())))) | CHECK: -
--    FROM click_tables
--   WHERE ((click_tables.id = click_table_rows.click_table_id) AND (click_tables.user_id = auth.uid()))))
--    FROM click_tables
--   WHERE ((click_tables.id = click_table_rows.click_table_id) AND (click_tables.user_id = auth.uid())))) | CHECK: -
--    FROM competition_entries
--   WHERE (competition_entries.user_id = auth.uid())))) | CHECK: -
--    FROM competition_entries
--   WHERE (competition_entries.user_id = auth.uid()))))
--    FROM competition_entries
--   WHERE (competition_entries.user_id = auth.uid())))) | CHECK: ((auth.uid() = user_id) OR (entry_id IN ( SELECT competition_entries.id
--    FROM competition_entries
--   WHERE (competition_entries.user_id = auth.uid()))))
--    FROM competition_entries
--   WHERE (competition_entries.user_id = auth.uid())))) | CHECK: -
--    FROM competitions
--   WHERE ((competitions.id = competition_stages.competition_id) AND (competitions.is_active = true)))) | CHECK: -
--    FROM competitions
--   WHERE ((competitions.id = competition_stages.competition_id) AND ((competitions.user_id = auth.uid()) OR (EXISTS ( SELECT 1
--            FROM app_admins
--           WHERE (app_admins.user_id = auth.uid()))))))) | CHECK: -
--    FROM competitions
--   WHERE ((competitions.id = competition_stages.competition_id) AND ((competitions.user_id = auth.uid()) OR (EXISTS ( SELECT 1
--            FROM app_admins
--           WHERE (app_admins.user_id = auth.uid())))))))
--    FROM competitions
--   WHERE ((competitions.id = competition_stages.competition_id) AND ((competitions.user_id = auth.uid()) OR (EXISTS ( SELECT 1
--            FROM app_admins
--           WHERE (app_admins.user_id = auth.uid()))))))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: (EXISTS ( SELECT 1
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: (EXISTS ( SELECT 1
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM match_sessions
--   WHERE ((match_sessions.id = match_holds.match_session_id) AND (match_sessions.user_id = auth.uid()))))
--    FROM match_sessions
--   WHERE ((match_sessions.id = match_holds.match_session_id) AND (match_sessions.user_id = auth.uid())))) | CHECK: -
--    FROM match_sessions
--   WHERE ((match_sessions.id = match_holds.match_session_id) AND (match_sessions.user_id = auth.uid())))) | CHECK: (EXISTS ( SELECT 1
--    FROM match_sessions
--   WHERE ((match_sessions.id = match_holds.match_session_id) AND (match_sessions.user_id = auth.uid()))))
--    FROM match_sessions
--   WHERE ((match_sessions.id = match_holds.match_session_id) AND (match_sessions.user_id = auth.uid())))) | CHECK: -
--    FROM ((match_sub_holds msh
--      JOIN match_holds mh ON ((mh.id = msh.match_hold_id)))
--      JOIN match_sessions ms ON ((ms.id = mh.match_session_id)))
--   WHERE ((msh.id = match_sub_hold_images.match_sub_hold_id) AND (ms.user_id = auth.uid())))) | CHECK: -
--    FROM ((match_sub_holds msh
--      JOIN match_holds mh ON ((mh.id = msh.match_hold_id)))
--      JOIN match_sessions ms ON ((ms.id = mh.match_session_id)))
--   WHERE ((msh.id = match_sub_hold_images.match_sub_hold_id) AND (ms.user_id = auth.uid()))))
--    FROM ((match_sub_holds msh
--      JOIN match_holds mh ON ((mh.id = msh.match_hold_id)))
--      JOIN match_sessions ms ON ((ms.id = mh.match_session_id)))
--   WHERE ((msh.id = match_sub_hold_images.match_sub_hold_id) AND (ms.user_id = auth.uid())))) | CHECK: (EXISTS ( SELECT 1
--    FROM ((match_sub_holds msh
--      JOIN match_holds mh ON ((mh.id = msh.match_hold_id)))
--      JOIN match_sessions ms ON ((ms.id = mh.match_session_id)))
--   WHERE ((msh.id = match_sub_hold_images.match_sub_hold_id) AND (ms.user_id = auth.uid()))))
--    FROM ((match_sub_holds msh
--      JOIN match_holds mh ON ((mh.id = msh.match_hold_id)))
--      JOIN match_sessions ms ON ((ms.id = mh.match_session_id)))
--   WHERE ((msh.id = match_sub_hold_images.match_sub_hold_id) AND (ms.user_id = auth.uid())))) | CHECK: -
--    FROM (match_holds mh
--      JOIN match_sessions ms ON ((ms.id = mh.match_session_id)))
--   WHERE ((mh.id = match_sub_holds.match_hold_id) AND (ms.user_id = auth.uid())))) | CHECK: -
--    FROM (match_holds mh
--      JOIN match_sessions ms ON ((ms.id = mh.match_session_id)))
--   WHERE ((mh.id = match_sub_holds.match_hold_id) AND (ms.user_id = auth.uid()))))
--    FROM (match_holds mh
--      JOIN match_sessions ms ON ((ms.id = mh.match_session_id)))
--   WHERE ((mh.id = match_sub_holds.match_hold_id) AND (ms.user_id = auth.uid())))) | CHECK: (EXISTS ( SELECT 1
--    FROM (match_holds mh
--      JOIN match_sessions ms ON ((ms.id = mh.match_session_id)))
--   WHERE ((mh.id = match_sub_holds.match_hold_id) AND (ms.user_id = auth.uid()))))
--    FROM (match_holds mh
--      JOIN match_sessions ms ON ((ms.id = mh.match_session_id)))
--   WHERE ((mh.id = match_sub_holds.match_hold_id) AND (ms.user_id = auth.uid())))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: (EXISTS ( SELECT 1
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid())))
--    FROM app_admins
--   WHERE (app_admins.user_id = auth.uid()))) | CHECK: -
--    FROM training_series s
--   WHERE ((s.id = training_shots.training_series_id) AND (s.user_id = auth.uid())))) | CHECK: -
--    FROM training_series s
--   WHERE ((s.id = training_shots.training_series_id) AND (s.user_id = auth.uid())))) | CHECK: -
--    FROM weapons
--   WHERE ((weapons.id = weapon_barrels.weapon_id) AND (weapons.user_id = auth.uid())))) | CHECK: -
--    FROM weapons
--   WHERE ((weapons.id = weapon_barrels.weapon_id) AND (weapons.user_id = auth.uid()))))
--    FROM weapons
--   WHERE ((weapons.id = weapon_barrels.weapon_id) AND (weapons.user_id = auth.uid())))) | CHECK: (EXISTS ( SELECT 1
--    FROM weapons
--   WHERE ((weapons.id = weapon_barrels.weapon_id) AND (weapons.user_id = auth.uid()))))
--    FROM weapons
--   WHERE ((weapons.id = weapon_barrels.weapon_id) AND (weapons.user_id = auth.uid())))) | CHECK: -

-- ============================================================
-- 3. INDEKSER (175)
-- ============================================================
CREATE UNIQUE INDEX admin_audit_logs_pkey ON public.admin_audit_logs USING btree (id);
CREATE INDEX idx_audit_logs_admin ON public.admin_audit_logs USING btree (admin_user_id);
CREATE INDEX idx_audit_logs_created ON public.admin_audit_logs USING btree (created_at DESC);
CREATE INDEX idx_audit_logs_target ON public.admin_audit_logs USING btree (target_user_id);
CREATE UNIQUE INDEX ammo_inventory_logs_pkey ON public.ammo_inventory_logs USING btree (id);
CREATE UNIQUE INDEX ammo_inventory_pkey ON public.ammo_inventory USING btree (id);
CREATE UNIQUE INDEX ammo_profiles_pkey ON public.ammo_profiles USING btree (id);
CREATE INDEX idx_ammo_profiles_active ON public.ammo_profiles USING btree (is_active);
CREATE INDEX idx_ammo_profiles_caliber ON public.ammo_profiles USING btree (caliber);
CREATE UNIQUE INDEX ammunition_batches_pkey ON public.ammunition_batches USING btree (id);
CREATE INDEX idx_ammunition_batches_ammo_inventory_id ON public.ammunition_batches USING btree (ammo_inventory_id);
CREATE INDEX idx_ammunition_batches_status ON public.ammunition_batches USING btree (status);
CREATE INDEX idx_ammunition_batches_user_id ON public.ammunition_batches USING btree (user_id);
CREATE UNIQUE INDEX app_admins_pkey ON public.app_admins USING btree (user_id);
CREATE UNIQUE INDEX app_feature_flags_pkey ON public.app_feature_flags USING btree (key);
CREATE UNIQUE INDEX ballistic_click_table_pkey ON public.ballistic_click_table USING btree (id);
CREATE INDEX idx_ballistic_click_table_profile_id ON public.ballistic_click_table USING btree (profile_id);
CREATE UNIQUE INDEX ballistic_distance_table_pkey ON public.ballistic_distance_table USING btree (id);
CREATE INDEX idx_ballistic_distance_table_profile_id ON public.ballistic_distance_table USING btree (profile_id);
CREATE UNIQUE INDEX ballistic_profiles_pkey ON public.ballistic_profiles USING btree (id);
CREATE INDEX idx_ballistic_profiles_barrel_id ON public.ballistic_profiles USING btree (barrel_id);
CREATE INDEX idx_ballistic_profiles_user_id ON public.ballistic_profiles USING btree (user_id);
CREATE INDEX idx_ballistic_profiles_weapon_id ON public.ballistic_profiles USING btree (weapon_id);
CREATE UNIQUE INDEX ballistic_wind_table_pkey ON public.ballistic_wind_table USING btree (id);
CREATE INDEX idx_ballistic_wind_table_profile_id ON public.ballistic_wind_table USING btree (profile_id);
CREATE UNIQUE INDEX billing_events_pkey ON public.billing_events USING btree (id);
CREATE INDEX idx_billing_events_license_id ON public.billing_events USING btree (license_id);
CREATE INDEX idx_billing_events_user_id ON public.billing_events USING btree (user_id);
CREATE UNIQUE INDEX click_table_rows_pkey ON public.click_table_rows USING btree (id);
CREATE INDEX idx_click_table_rows_distance ON public.click_table_rows USING btree (distance_m);
CREATE INDEX idx_click_table_rows_table_id ON public.click_table_rows USING btree (click_table_id);
CREATE UNIQUE INDEX click_tables_pkey ON public.click_tables USING btree (id);
CREATE INDEX idx_click_tables_ballistic_profile_id ON public.click_tables USING btree (ballistic_profile_id);
CREATE INDEX idx_click_tables_barrel_id ON public.click_tables USING btree (barrel_id);
CREATE INDEX idx_click_tables_is_active ON public.click_tables USING btree (is_active);
CREATE INDEX idx_click_tables_user_id ON public.click_tables USING btree (user_id);
CREATE INDEX idx_click_tables_weapon_id ON public.click_tables USING btree (weapon_id);
CREATE UNIQUE INDEX competition_ai_summaries_pkey ON public.competition_ai_summaries USING btree (id);
CREATE INDEX idx_ai_summaries_active ON public.competition_ai_summaries USING btree (entry_id, is_active) WHERE (is_active = true);
CREATE INDEX idx_ai_summaries_entry ON public.competition_ai_summaries USING btree (entry_id);
CREATE INDEX idx_ai_summaries_user ON public.competition_ai_summaries USING btree (user_id);
CREATE UNIQUE INDEX unique_active_summary_per_entry ON public.competition_ai_summaries USING btree (entry_id) WHERE (is_active = true);
CREATE UNIQUE INDEX competition_entries_pkey ON public.competition_entries USING btree (id);
CREATE INDEX idx_competition_entries_competition_id ON public.competition_entries USING btree (competition_id);
CREATE INDEX idx_competition_entries_status ON public.competition_entries USING btree (status);
CREATE INDEX idx_competition_entries_user_id ON public.competition_entries USING btree (user_id);
CREATE INDEX idx_competition_entries_user_status ON public.competition_entries USING btree (user_id, status);
CREATE INDEX idx_competition_entries_weapon_id ON public.competition_entries USING btree (weapon_id);
CREATE UNIQUE INDEX competition_stage_images_pkey ON public.competition_stage_images USING btree (id);
CREATE INDEX idx_competition_stage_images_stage_log_id ON public.competition_stage_images USING btree (stage_log_id);
CREATE INDEX idx_stage_images_entry_id ON public.competition_stage_images USING btree (entry_id);
CREATE INDEX idx_stage_images_entry_stage ON public.competition_stage_images USING btree (entry_id, stage_number);
CREATE UNIQUE INDEX unique_entry_stage_image ON public.competition_stage_images USING btree (entry_id, stage_number) WHERE ((entry_id IS NOT NULL) AND (stage_number IS NOT NULL));
CREATE UNIQUE INDEX competition_stage_logs_pkey ON public.competition_stage_logs USING btree (id);
CREATE INDEX idx_competition_stage_logs_ballistic_profile_id ON public.competition_stage_logs USING btree (ballistic_profile_id);
CREATE INDEX idx_competition_stage_logs_entry_id ON public.competition_stage_logs USING btree (entry_id);
CREATE INDEX idx_competition_stage_logs_user_id ON public.competition_stage_logs USING btree (user_id);
CREATE UNIQUE INDEX competition_stages_pkey ON public.competition_stages USING btree (id);
CREATE INDEX idx_competition_stages_competition_id ON public.competition_stages USING btree (competition_id);
CREATE UNIQUE INDEX class_defaults_pkey ON public.competition_templates USING btree (id);
CREATE UNIQUE INDEX competitions_pkey ON public.competitions USING btree (id);
CREATE INDEX idx_competitions_created_by ON public.competitions USING btree (user_id);
CREATE INDEX idx_competitions_date ON public.competitions USING btree (competition_date DESC);
CREATE UNIQUE INDEX dfs_class_configs_class_key_key ON public.dfs_class_configs USING btree (class_key);
CREATE UNIQUE INDEX dfs_class_configs_pkey ON public.dfs_class_configs USING btree (id);
CREATE UNIQUE INDEX disciplines_code_key ON public.disciplines USING btree (code);
CREATE UNIQUE INDEX disciplines_pkey ON public.disciplines USING btree (id);
CREATE UNIQUE INDEX field_clock_presets_pkey ON public.field_clock_presets USING btree (id);
CREATE UNIQUE INDEX field_figure_categories_name_key ON public.field_figure_categories USING btree (name);
CREATE UNIQUE INDEX field_figure_categories_pkey ON public.field_figure_categories USING btree (id);
CREATE UNIQUE INDEX field_figures_code_key ON public.field_figures USING btree (code);
CREATE UNIQUE INDEX field_figures_pkey ON public.field_figures USING btree (id);
CREATE INDEX idx_field_figures_active ON public.field_figures USING btree (is_active) WHERE (is_active = true);
CREATE INDEX idx_field_figures_category ON public.field_figures USING btree (category_id);
CREATE INDEX idx_field_figures_category_order ON public.field_figures USING btree (category_id, order_index);
CREATE INDEX idx_field_figures_image_url ON public.field_figures USING btree (image_url);
CREATE INDEX idx_field_figures_shape_type ON public.field_figures USING btree (shape_type);
CREATE INDEX idx_field_figures_short_code ON public.field_figures USING btree (short_code);
CREATE INDEX idx_field_figures_standard ON public.field_figures USING btree (is_standard) WHERE (is_standard = true);
CREATE UNIQUE INDEX focus_points_pkey ON public.focus_points USING btree (id);
CREATE INDEX idx_focus_points_user_created ON public.focus_points USING btree (user_id, created_at DESC);
CREATE INDEX idx_focus_points_user_id ON public.focus_points USING btree (user_id);
CREATE INDEX idx_licenses_status ON public.licenses USING btree (status);
CREATE INDEX idx_licenses_user_id ON public.licenses USING btree (user_id);
CREATE INDEX idx_licenses_user_product ON public.licenses USING btree (user_id, product_id);
CREATE UNIQUE INDEX licenses_pkey ON public.licenses USING btree (id);
CREATE INDEX idx_match_holds_order ON public.match_holds USING btree (match_session_id, order_index);
CREATE INDEX idx_match_holds_reshoot_of_hold_id ON public.match_holds USING btree (reshoot_of_hold_id);
CREATE INDEX idx_match_holds_session_id ON public.match_holds USING btree (match_session_id);
CREATE UNIQUE INDEX match_holds_pkey ON public.match_holds USING btree (id);
CREATE INDEX idx_match_sessions_competition_type ON public.match_sessions USING btree (competition_type);
CREATE INDEX idx_match_sessions_status ON public.match_sessions USING btree (status);
CREATE INDEX idx_match_sessions_user_id ON public.match_sessions USING btree (user_id);
CREATE UNIQUE INDEX match_sessions_pkey ON public.match_sessions USING btree (id);
CREATE INDEX idx_match_sub_hold_images_sub_hold ON public.match_sub_hold_images USING btree (match_sub_hold_id);
CREATE UNIQUE INDEX match_sub_hold_images_pkey ON public.match_sub_hold_images USING btree (id);
CREATE INDEX idx_match_sub_holds_hold_id ON public.match_sub_holds USING btree (match_hold_id);
CREATE INDEX idx_match_sub_holds_order ON public.match_sub_holds USING btree (match_hold_id, order_index);
CREATE UNIQUE INDEX match_sub_holds_pkey ON public.match_sub_holds USING btree (id);
CREATE UNIQUE INDEX plans_pkey ON public.plans USING btree (id);
CREATE UNIQUE INDEX plans_plan_key_key ON public.plans USING btree (plan_key);
CREATE UNIQUE INDEX products_pkey ON public.products USING btree (id);
CREATE UNIQUE INDEX products_product_key_key ON public.products USING btree (product_key);
CREATE UNIQUE INDEX profiles_pkey ON public.profiles USING btree (id);
CREATE UNIQUE INDEX rifles_pkey ON public.rifles USING btree (id);
CREATE UNIQUE INDEX rifles_user_id_rifle_number_key ON public.rifles USING btree (user_id, rifle_number);
CREATE UNIQUE INDEX scorecard_analysis_usage_pkey ON public.scorecard_analysis_usage USING btree (id);
CREATE INDEX scorecard_analysis_usage_user_time_idx ON public.scorecard_analysis_usage USING btree (user_id, created_at DESC);
CREATE UNIQUE INDEX scorecard_import_settings_pkey ON public.scorecard_import_settings USING btree (id);
CREATE UNIQUE INDEX scorecard_import_testers_pkey ON public.scorecard_import_testers USING btree (user_id);
CREATE UNIQUE INDEX scorecard_imports_pkey ON public.scorecard_imports USING btree (id);
CREATE INDEX scorecard_imports_session ON public.scorecard_imports USING btree (training_session_id);
CREATE INDEX scorecard_imports_target_session ON public.scorecard_imports USING btree (target_session_id);
CREATE INDEX scorecard_imports_user_fingerprint ON public.scorecard_imports USING btree (user_id, result_fingerprint);
CREATE UNIQUE INDEX scorecard_imports_user_idem_key ON public.scorecard_imports USING btree (user_id, idempotency_key);
CREATE UNIQUE INDEX scorecard_imports_user_sha_completed ON public.scorecard_imports USING btree (user_id, file_sha256) WHERE (status = 'completed'::text);
CREATE UNIQUE INDEX scorecard_original_cleanup_pkey ON public.scorecard_original_cleanup USING btree (id);
CREATE UNIQUE INDEX scorecard_original_cleanup_storage_path_key ON public.scorecard_original_cleanup USING btree (storage_path);
CREATE INDEX scorecard_original_cleanup_user_status_idx ON public.scorecard_original_cleanup USING btree (user_id, status);
CREATE UNIQUE INDEX scorecard_panel_candidates_image_id_key ON public.scorecard_panel_candidates USING btree (image_id);
CREATE INDEX scorecard_panel_candidates_import_idx ON public.scorecard_panel_candidates USING btree (import_id);
CREATE UNIQUE INDEX scorecard_panel_candidates_pkey ON public.scorecard_panel_candidates USING btree (id);
CREATE INDEX scorecard_panel_candidates_user_idx ON public.scorecard_panel_candidates USING btree (user_id, expires_at);
CREATE INDEX scorecard_source_images_import ON public.scorecard_source_images USING btree (import_id, image_order);
CREATE UNIQUE INDEX scorecard_source_images_import_sha ON public.scorecard_source_images USING btree (import_id, file_sha256);
CREATE UNIQUE INDEX scorecard_source_images_pkey ON public.scorecard_source_images USING btree (id);
CREATE UNIQUE INDEX scorecard_source_images_storage_path_key ON public.scorecard_source_images USING btree (storage_path);
CREATE INDEX scorecard_source_images_user_sha ON public.scorecard_source_images USING btree (user_id, file_sha256);
CREATE INDEX scorecard_source_observations_image ON public.scorecard_source_observations USING btree (image_id, created_at);
CREATE UNIQUE INDEX scorecard_source_observations_pkey ON public.scorecard_source_observations USING btree (id);
CREATE INDEX scorecard_source_observations_reuse ON public.scorecard_source_observations USING btree (user_id, file_sha256, prompt_version);
CREATE UNIQUE INDEX shooter_classes_code_key ON public.shooter_classes USING btree (code);
CREATE UNIQUE INDEX shooter_classes_pkey ON public.shooter_classes USING btree (id);
CREATE INDEX idx_shot_logs_figure ON public.shot_logs USING btree (field_figure_id);
CREATE INDEX idx_shot_logs_match_hold ON public.shot_logs USING btree (match_hold_id) WHERE (match_hold_id IS NOT NULL);
CREATE INDEX idx_shot_logs_profile ON public.shot_logs USING btree (ballistic_profile_id);
CREATE INDEX idx_shot_logs_shot_at ON public.shot_logs USING btree (shot_at);
CREATE INDEX idx_shot_logs_user ON public.shot_logs USING btree (user_id);
CREATE UNIQUE INDEX shot_logs_pkey ON public.shot_logs USING btree (id);
CREATE UNIQUE INDEX stripe_customers_pkey ON public.stripe_customers USING btree (id);
CREATE UNIQUE INDEX stripe_customers_stripe_customer_id_key ON public.stripe_customers USING btree (stripe_customer_id);
CREATE UNIQUE INDEX stripe_customers_user_id_key ON public.stripe_customers USING btree (user_id);
CREATE INDEX idx_training_entries_entry_date ON public.training_entries USING btree (entry_date DESC);
CREATE INDEX idx_training_entries_user_id ON public.training_entries USING btree (user_id);
CREATE INDEX idx_training_entries_weapon_id ON public.training_entries USING btree (weapon_id);
CREATE UNIQUE INDEX training_entries_pkey ON public.training_entries USING btree (id);
CREATE INDEX idx_training_entry_images_entry_id ON public.training_entry_images USING btree (entry_id);
CREATE INDEX idx_training_entry_images_user_id ON public.training_entry_images USING btree (user_id);
CREATE UNIQUE INDEX training_entry_images_pkey ON public.training_entry_images USING btree (id);
CREATE UNIQUE INDEX training_programs_pkey ON public.training_programs USING btree (id);
CREATE INDEX idx_training_series_images_series ON public.training_series_images USING btree (series_id);
CREATE UNIQUE INDEX training_series_images_pkey ON public.training_series_images USING btree (id);
CREATE INDEX idx_training_series_order ON public.training_series USING btree (session_id, order_index);
CREATE INDEX idx_training_series_session ON public.training_series USING btree (session_id);
CREATE UNIQUE INDEX training_series_pkey ON public.training_series USING btree (id);
CREATE INDEX training_series_scorecard_import ON public.training_series USING btree (scorecard_import_id);
CREATE INDEX idx_training_sessions_date ON public.training_sessions USING btree (session_date DESC);
CREATE INDEX idx_training_sessions_user_id ON public.training_sessions USING btree (user_id);
CREATE UNIQUE INDEX training_sessions_pkey ON public.training_sessions USING btree (id);
CREATE UNIQUE INDEX training_shots_pkey ON public.training_shots USING btree (id);
CREATE UNIQUE INDEX training_shots_series_number ON public.training_shots USING btree (training_series_id, shot_number);
CREATE INDEX idx_user_active_setup_ballistic_profile ON public.user_active_setup USING btree (ballistic_profile_id);
CREATE INDEX idx_user_active_setup_barrel ON public.user_active_setup USING btree (barrel_id);
CREATE INDEX idx_user_active_setup_click_table ON public.user_active_setup USING btree (click_table_id);
CREATE INDEX idx_user_active_setup_weapon ON public.user_active_setup USING btree (weapon_id);
CREATE UNIQUE INDEX user_active_setup_pkey ON public.user_active_setup USING btree (user_id);
CREATE INDEX idx_weapon_barrels_weapon_id ON public.weapon_barrels USING btree (weapon_id);
CREATE UNIQUE INDEX weapon_barrels_pkey ON public.weapon_barrels USING btree (id);
CREATE INDEX idx_weapon_shot_logs_barrel_id ON public.weapon_shot_logs USING btree (barrel_id);
CREATE INDEX idx_weapon_shot_logs_shot_date ON public.weapon_shot_logs USING btree (shot_date DESC);
CREATE INDEX idx_weapon_shot_logs_user_id ON public.weapon_shot_logs USING btree (user_id);
CREATE INDEX idx_weapon_shot_logs_weapon_id ON public.weapon_shot_logs USING btree (weapon_id);
CREATE UNIQUE INDEX weapon_shot_logs_pkey ON public.weapon_shot_logs USING btree (id);
CREATE INDEX idx_weapons_user_id ON public.weapons USING btree (user_id);
CREATE UNIQUE INDEX weapons_pkey ON public.weapons USING btree (id);

-- ============================================================
-- 4. RLS PER TABELL (58)
-- ============================================================
-- admin_audit_logs | rls=true | force=false
-- ammo_inventory | rls=true | force=false
-- ammo_inventory_logs | rls=true | force=false
-- ammo_profiles | rls=true | force=false
-- ammunition_batches | rls=true | force=false
-- app_admins | rls=true | force=false
-- app_feature_flags | rls=true | force=false
-- ballistic_click_table | rls=true | force=false
-- ballistic_distance_table | rls=true | force=false
-- ballistic_profiles | rls=true | force=false
-- ballistic_wind_table | rls=true | force=false
-- billing_events | rls=true | force=false
-- click_table_rows | rls=true | force=false
-- click_tables | rls=true | force=false
-- competition_ai_summaries | rls=true | force=false
-- competition_entries | rls=true | force=false
-- competition_stage_images | rls=true | force=false
-- competition_stage_logs | rls=true | force=false
-- competition_stages | rls=true | force=false
-- competition_templates | rls=true | force=false
-- competitions | rls=true | force=false
-- dfs_class_configs | rls=true | force=false
-- disciplines | rls=true | force=false
-- field_clock_presets | rls=true | force=false
-- field_figure_categories | rls=true | force=false
-- field_figures | rls=true | force=false
-- focus_points | rls=true | force=false
-- licenses | rls=true | force=false
-- match_holds | rls=true | force=false
-- match_sessions | rls=true | force=false
-- match_sub_hold_images | rls=true | force=false
-- match_sub_holds | rls=true | force=false
-- plans | rls=true | force=false
-- products | rls=true | force=false
-- profiles | rls=true | force=false
-- rifles | rls=true | force=false
-- scorecard_analysis_usage | rls=true | force=false
-- scorecard_import_settings | rls=true | force=false
-- scorecard_import_testers | rls=true | force=false
-- scorecard_imports | rls=true | force=false
-- scorecard_original_cleanup | rls=true | force=false
-- scorecard_panel_candidates | rls=true | force=false
-- scorecard_source_images | rls=true | force=false
-- scorecard_source_observations | rls=true | force=false
-- shooter_classes | rls=true | force=false
-- shot_logs | rls=true | force=false
-- stripe_customers | rls=true | force=false
-- training_entries | rls=true | force=false
-- training_entry_images | rls=true | force=false
-- training_programs | rls=true | force=false
-- training_series | rls=true | force=false
-- training_series_images | rls=true | force=false
-- training_sessions | rls=true | force=false
-- training_shots | rls=true | force=false
-- user_active_setup | rls=true | force=false
-- weapon_barrels | rls=true | force=false
-- weapon_shot_logs | rls=true | force=false
-- weapons | rls=true | force=false

-- ============================================================
-- 5. POLICYER public (tabell | navn | kommando | roller | type | USING | CHECK) (188)
-- ============================================================
-- admin_audit_logs | admins_insert_audit_logs | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: ((EXISTS ( SELECT 1
-- admin_audit_logs | admins_read_audit_logs | SELECT | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- ammo_inventory | Users can delete own ammo inventory | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- ammo_inventory | Users can insert own ammo inventory | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- ammo_inventory | Users can update own ammo inventory | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- ammo_inventory | Users can view own ammo inventory | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- ammo_inventory_logs | Users can delete own ammo inventory logs | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- ammo_inventory_logs | Users can insert own ammo inventory logs | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- ammo_inventory_logs | Users can update own ammo inventory logs | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- ammo_inventory_logs | Users can view own ammo inventory logs | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- ammo_profiles | Admins can delete ammo profiles | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- ammo_profiles | Admins can insert ammo profiles | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- ammo_profiles | Admins can update ammo profiles | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- ammo_profiles | Alle autentiserte kan lese ammunisjonsprofiler | SELECT | authenticated | PERMISSIVE | USING: (is_active = true) | CHECK: -
-- ammo_profiles | Authenticated users can read ammo profiles | SELECT | authenticated | PERMISSIVE | USING: (is_active = true) | CHECK: -
-- ammo_profiles | Kun admins kan oppdatere ammunisjonsprofiler | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- ammo_profiles | Kun admins kan opprette ammunisjonsprofiler | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- ammo_profiles | Kun admins kan slette ammunisjonsprofiler | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- ammunition_batches | delete_own_batches | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- ammunition_batches | insert_own_batches | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: ((auth.uid() = user_id) AND (EXISTS ( SELECT 1
-- ammunition_batches | select_own_batches | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- ammunition_batches | update_own_batches | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: ((auth.uid() = user_id) AND (EXISTS ( SELECT 1
-- app_admins | Users can check their own admin status | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- app_feature_flags | Signed-in users can read feature flags | SELECT | authenticated | PERMISSIVE | USING: true | CHECK: -
-- ballistic_click_table | Users can create own click tables | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- ballistic_click_table | Users can delete own click tables | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- ballistic_click_table | Users can update own click tables | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- ballistic_click_table | Users can view own click tables | SELECT | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- ballistic_distance_table | Users can create own distance tables | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- ballistic_distance_table | Users can delete own distance tables | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- ballistic_distance_table | Users can update own distance tables | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- ballistic_distance_table | Users can view own distance tables | SELECT | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- ballistic_profiles | Users can create own ballistic profiles | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- ballistic_profiles | Users can delete own ballistic profiles | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- ballistic_profiles | Users can update own ballistic profiles | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- ballistic_profiles | Users can view own ballistic profiles | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- ballistic_wind_table | Users can create own wind tables | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- ballistic_wind_table | Users can delete own wind tables | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- ballistic_wind_table | Users can update own wind tables | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- ballistic_wind_table | Users can view own wind tables | SELECT | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- billing_events | admins_read_all_billing_events | SELECT | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- billing_events | users_read_own_billing_events | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- click_table_rows | Brukere kan lese egne knepptabell-rader | SELECT | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- click_table_rows | Brukere kan oppdatere egne knepptabell-rader | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- click_table_rows | Brukere kan sette inn egne knepptabell-rader | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- click_table_rows | Brukere kan slette egne knepptabell-rader | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- click_tables | Brukere kan lese egne knepptabeller | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- click_tables | Brukere kan oppdatere egne knepptabeller | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- click_tables | Brukere kan sette inn egne knepptabeller | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- click_tables | Brukere kan slette egne knepptabeller | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- competition_ai_summaries | Users can insert own summaries | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- competition_ai_summaries | Users can update own summaries | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- competition_ai_summaries | Users can view own summaries | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- competition_entries | Brukere kan lese egne stevne-deltakelser | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- competition_entries | Brukere kan oppdatere egne stevne-deltakelser | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- competition_entries | Brukere kan sette inn egne stevne-deltakelser | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- competition_entries | Brukere kan slette egne stevne-deltakelser | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- competition_stage_images | Users can delete own stage images | DELETE | authenticated | PERMISSIVE | USING: ((auth.uid() = user_id) OR (entry_id IN ( SELECT competition_entries.id
-- competition_stage_images | Users can insert own stage images | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: ((auth.uid() = user_id) OR (entry_id IN ( SELECT competition_entries.id
-- competition_stage_images | Users can update own stage images | UPDATE | authenticated | PERMISSIVE | USING: ((auth.uid() = user_id) OR (entry_id IN ( SELECT competition_entries.id
-- competition_stage_images | Users can view own stage images | SELECT | authenticated | PERMISSIVE | USING: ((auth.uid() = user_id) OR (entry_id IN ( SELECT competition_entries.id
-- competition_stage_logs | Brukere kan lese egne hold-logger | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- competition_stage_logs | Brukere kan oppdatere egne hold-logger | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- competition_stage_logs | Brukere kan sette inn egne hold-logger | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- competition_stage_logs | Brukere kan slette egne hold-logger | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- competition_stages | Alle innloggede kan lese hold | SELECT | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- competition_stages | Kun oppretter og admins kan oppdatere hold | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- competition_stages | Kun oppretter og admins kan sette inn hold | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- competition_stages | Kun oppretter og admins kan slette hold | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- competition_templates | Admins can delete competition templates | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- competition_templates | Admins can insert competition templates | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- competition_templates | Admins can update competition templates | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- competition_templates | Authenticated users can view active class defaults | SELECT | authenticated | PERMISSIVE | USING: (is_active = true) | CHECK: -
-- competition_templates | Authenticated users can view competition templates | SELECT | authenticated | PERMISSIVE | USING: true | CHECK: -
-- competitions | Alle innloggede kan lese aktive stevner | SELECT | authenticated | PERMISSIVE | USING: (is_active = true) | CHECK: -
-- competitions | Innloggede kan opprette stevner | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- competitions | Kun oppretter og admins kan oppdatere stevner | UPDATE | authenticated | PERMISSIVE | USING: ((auth.uid() = user_id) OR (EXISTS ( SELECT 1
-- competitions | Kun oppretter og admins kan slette stevner | DELETE | authenticated | PERMISSIVE | USING: ((auth.uid() = user_id) OR (EXISTS ( SELECT 1
-- dfs_class_configs | admin_delete_dfs_class_configs | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- dfs_class_configs | admin_insert_dfs_class_configs | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- dfs_class_configs | admin_update_dfs_class_configs | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- dfs_class_configs | authenticated_select_dfs_class_configs | SELECT | authenticated | PERMISSIVE | USING: true | CHECK: -
-- disciplines | Alle innloggede kan lese disipliner | SELECT | authenticated | PERMISSIVE | USING: true | CHECK: -
-- disciplines | Kun admins kan oppdatere disipliner | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- disciplines | Kun admins kan sette inn disipliner | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- disciplines | Kun admins kan slette disipliner | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- field_clock_presets | Alle innloggede kan lese feltklokke-presets | SELECT | authenticated | PERMISSIVE | USING: true | CHECK: -
-- field_clock_presets | Kun admins kan oppdatere feltklokke-presets | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- field_clock_presets | Kun admins kan sette inn feltklokke-presets | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- field_clock_presets | Kun admins kan slette feltklokke-presets | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- field_figure_categories | Anyone can view field figure categories | SELECT | authenticated | PERMISSIVE | USING: true | CHECK: -
-- field_figures | Alle innloggede kan lese feltfigurer | SELECT | authenticated | PERMISSIVE | USING: true | CHECK: -
-- field_figures | Kun admins kan oppdatere feltfigurer | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- field_figures | Kun admins kan sette inn feltfigurer | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- field_figures | Kun admins kan slette feltfigurer | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- focus_points | Users can delete own focus points | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- focus_points | Users can insert own focus points | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- focus_points | Users can update own focus points | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- focus_points | Users can view own focus points | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- licenses | admins_read_all_licenses | SELECT | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- licenses | users_read_own_licenses | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- match_holds | Users can create match holds for own sessions | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- match_holds | Users can delete own match holds | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- match_holds | Users can update own match holds | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- match_holds | Users can view own match holds | SELECT | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- match_sessions | Users can create own match sessions | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- match_sessions | Users can delete own match sessions | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- match_sessions | Users can update own match sessions | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- match_sessions | Users can view own match sessions | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- match_sub_hold_images | Users can delete own sub hold images | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- match_sub_hold_images | Users can insert own sub hold images | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- match_sub_hold_images | Users can update own sub hold images | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- match_sub_hold_images | Users can view own sub hold images | SELECT | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- match_sub_holds | Users can delete own sub holds | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- match_sub_holds | Users can insert own sub holds | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- match_sub_holds | Users can update own sub holds | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- match_sub_holds | Users can view own sub holds | SELECT | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- plans | authenticated_read_plans | SELECT | authenticated | PERMISSIVE | USING: true | CHECK: -
-- products | authenticated_read_products | SELECT | authenticated | PERMISSIVE | USING: true | CHECK: -
-- profiles | Brukere kan lese egen profil | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = id) | CHECK: -
-- profiles | Brukere kan oppdatere egen profil | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = id) | CHECK: (auth.uid() = id)
-- profiles | Brukere kan sette inn egen profil | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = id)
-- profiles | admins_read_all_profiles | SELECT | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- profiles | admins_update_profiles | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- rifles | Users can delete own rifles | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- rifles | Users can insert own rifles | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- rifles | Users can update own rifles | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- rifles | Users can view own rifles | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- scorecard_analysis_usage | Users can read own analysis usage | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- scorecard_import_settings | Signed-in users read import settings | SELECT | authenticated | PERMISSIVE | USING: true | CHECK: -
-- scorecard_import_testers | Testers see own listing | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- scorecard_imports | Owners delete own scorecard imports | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- scorecard_imports | Owners read own scorecard imports | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- scorecard_original_cleanup | Owners read own cleanup jobs | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- scorecard_panel_candidates | Owners read own panel candidates | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- scorecard_source_images | Owners read own source images | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- scorecard_source_observations | Owners read own source observations | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- shooter_classes | Alle innloggede kan lese skytterklasser | SELECT | authenticated | PERMISSIVE | USING: true | CHECK: -
-- shooter_classes | Kun admins kan oppdatere skytterklasser | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- shooter_classes | Kun admins kan sette inn skytterklasser | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- shooter_classes | Kun admins kan slette skytterklasser | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- shot_logs | Users can delete own shot logs | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- shot_logs | Users can insert own shot logs | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- shot_logs | Users can update own shot logs | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- shot_logs | Users can view own shot logs | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- stripe_customers | admins_read_all_stripe_customers | SELECT | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- stripe_customers | users_read_own_stripe_customer | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- training_entries | Brukere kan lese egne treningsøkter | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- training_entries | Brukere kan oppdatere egne treningsøkter | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- training_entries | Brukere kan sette inn egne treningsøkter | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- training_entries | Brukere kan slette egne treningsøkter | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- training_entry_images | Brukere kan lese egne bilder | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- training_entry_images | Brukere kan oppdatere egne bilder | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- training_entry_images | Brukere kan sette inn egne bilder | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- training_entry_images | Brukere kan slette egne bilder | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- training_programs | Alle innloggede kan lese treningsprogram | SELECT | authenticated | PERMISSIVE | USING: true | CHECK: -
-- training_programs | Kun admins kan oppdatere treningsprogram | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- training_programs | Kun admins kan sette inn treningsprogram | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- training_programs | Kun admins kan slette treningsprogram | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- training_series | Users can create own training series | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- training_series | Users can delete own training series | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- training_series | Users can update own training series | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- training_series | Users can view own training series | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- training_series_images | Users can create own training series images | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- training_series_images | Users can delete own training series images | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- training_series_images | Users can view own training series images | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- training_sessions | Users can create own training sessions | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- training_sessions | Users can delete own training sessions | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- training_sessions | Users can update own training sessions | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- training_sessions | Users can view own training sessions | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- training_shots | Owners delete own training shots | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- training_shots | Owners read own training shots | SELECT | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- user_active_setup | Users can delete own active setup | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- user_active_setup | Users can insert own active setup | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- user_active_setup | Users can read own active setup | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- user_active_setup | Users can update own active setup | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- weapon_barrels | Users can delete barrels of own weapons | DELETE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- weapon_barrels | Users can insert barrels to own weapons | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (EXISTS ( SELECT 1
-- weapon_barrels | Users can update barrels of own weapons | UPDATE | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- weapon_barrels | Users can view barrels of own weapons | SELECT | authenticated | PERMISSIVE | USING: (EXISTS ( SELECT 1
-- weapon_shot_logs | Users can delete own weapon shot logs | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- weapon_shot_logs | Users can insert own weapon shot logs | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- weapon_shot_logs | Users can update own weapon shot logs | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- weapon_shot_logs | Users can view own weapon shot logs | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- weapons | Users can delete own weapons | DELETE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -
-- weapons | Users can insert own weapons | INSERT | authenticated | PERMISSIVE | USING: - | CHECK: (auth.uid() = user_id)
-- weapons | Users can update own weapons | UPDATE | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: (auth.uid() = user_id)
-- weapons | Users can view own weapons | SELECT | authenticated | PERMISSIVE | USING: (auth.uid() = user_id) | CHECK: -

-- ============================================================
-- 6. TRIGGERE (19)
-- ============================================================
CREATE TRIGGER update_ammunition_batches_updated_at BEFORE UPDATE ON public.ammunition_batches FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_click_tables_updated_at BEFORE UPDATE ON public.click_tables FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_competition_entries_updated_at BEFORE UPDATE ON public.competition_entries FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_competition_stage_logs_updated_at BEFORE UPDATE ON public.competition_stage_logs FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_competitions_updated_at BEFORE UPDATE ON public.competitions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_field_figures_updated_at BEFORE UPDATE ON public.field_figures FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_match_sub_holds_updated_at BEFORE UPDATE ON public.match_sub_holds FOR EACH ROW EXECUTE FUNCTION update_match_sub_holds_updated_at();
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER scorecard_imports_cleanup_on_delete AFTER DELETE ON public.scorecard_imports FOR EACH ROW EXECUTE FUNCTION scorecard_imports_cleanup_on_delete();
CREATE TRIGGER scorecard_imports_cleanup_on_status AFTER UPDATE OF status ON public.scorecard_imports FOR EACH ROW EXECUTE FUNCTION scorecard_imports_cleanup_on_status();
CREATE TRIGGER scorecard_imports_guard_original BEFORE UPDATE ON public.scorecard_imports FOR EACH ROW EXECUTE FUNCTION scorecard_imports_guard_original();
CREATE TRIGGER scorecard_panel_candidates_on_import_status AFTER UPDATE OF status ON public.scorecard_imports FOR EACH ROW EXECUTE FUNCTION scorecard_panel_candidates_on_import_status();
CREATE TRIGGER scorecard_source_images_cleanup_on_delete AFTER DELETE ON public.scorecard_source_images FOR EACH ROW EXECUTE FUNCTION scorecard_source_images_cleanup_on_delete();
CREATE TRIGGER scorecard_panel_candidates_on_observation AFTER INSERT ON public.scorecard_source_observations FOR EACH ROW EXECUTE FUNCTION scorecard_panel_candidates_on_observation();
CREATE TRIGGER update_training_entries_updated_at BEFORE UPDATE ON public.training_entries FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER training_sessions_enforce_weapon_owner BEFORE INSERT OR UPDATE OF user_id, weapon_id, barrel_id ON public.training_sessions FOR EACH ROW EXECUTE FUNCTION training_sessions_enforce_weapon_owner();
CREATE TRIGGER update_weapon_barrels_updated_at BEFORE UPDATE ON public.weapon_barrels FOR EACH ROW EXECUTE FUNCTION update_weapon_barrels_updated_at();
CREATE TRIGGER update_weapon_shot_logs_updated_at BEFORE UPDATE ON public.weapon_shot_logs FOR EACH ROW EXECUTE FUNCTION update_weapon_shot_logs_updated_at();
CREATE TRIGGER update_weapons_updated_at BEFORE UPDATE ON public.weapons FOR EACH ROW EXECUTE FUNCTION update_weapons_updated_at();

-- ============================================================
-- 7. FUNKSJONER public (42)
-- ============================================================
-- admin_set_profile_demo(p_user_id uuid, p_value boolean) -> void | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=2358bd739e9cacbc74de1ac3fe5f202f | EXECUTE: authenticated,postgres,service_role
-- admin_set_profile_disabled(p_user_id uuid, p_value boolean) -> void | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=4ced531a4375cd1add06a9131b2c701e | EXECUTE: authenticated,postgres,service_role
-- handle_new_user() -> trigger | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=0e2f9000dfe00ec61d6df2c13a142f23 | EXECUTE: PUBLIC,anon,authenticated,postgres,service_role
-- handle_new_user_setup() -> trigger | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=860b969f0ea9759a37c709ce558914f4 | EXECUTE: PUBLIC,anon,authenticated,postgres,service_role
-- has_active_license(p_user_id uuid, p_product_key text) -> boolean | sql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=3f0deb519e13099626cb88949b0068c3 | EXECUTE: authenticated,postgres,service_role
-- result_import_add_image(p_import_id uuid, p_file_sha256 text, p_original_filename text, p_mime_type text, p_file_size_bytes integer) -> jsonb | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=403f6ac865d4d4cb39316648d329926f | EXECUTE: authenticated,postgres,service_role
-- result_import_discard_panels(p_image_id uuid) -> void | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=dd32c0aba3d3654207722a93fb88383b | EXECUTE: authenticated,postgres,service_role
-- result_import_expire_own_stale() -> jsonb | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=42d8d7af095681d84feec139386eb446 | EXECUTE: authenticated,postgres,service_role
-- result_import_find_duplicates(p_import_id uuid, p_result_fingerprint text) -> jsonb | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=3c5124910cca3472b5ca1a94d5d2a2fe | EXECUTE: authenticated,postgres,service_role
-- result_import_open(p_idempotency_key uuid, p_mode text, p_target_session_id uuid) -> jsonb | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=25ad838a20e05d75620e21dd25b37b5b | EXECUTE: authenticated,postgres,service_role
-- result_import_record_observation(p_image_id uuid, p_origin text, p_ai_model text, p_prompt_version text, p_reading_schema_version text, p_reading jsonb, p_panel jsonb, p_usage jsonb, p_needs_review boolean) -> jsonb | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=0a832ba61f1c490ebf493bdf79627f70 | EXECUTE: authenticated,postgres,service_role
-- result_import_remove_image(p_image_id uuid) -> void | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=4fd3d1462198adf17eceac11de959ed3 | EXECUTE: authenticated,postgres,service_role
-- result_import_retarget(p_import_id uuid, p_target_session_id uuid) -> jsonb | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=91a0b8acd623edaa5b78ccf74921fd27 | EXECUTE: authenticated,postgres,service_role
-- result_import_set_crop(p_image_id uuid, p_crop jsonb) -> void | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=fd95bd262d61bfbe49402e953a88c3ec | EXECUTE: authenticated,postgres,service_role
-- result_import_set_image_status(p_image_id uuid, p_status text) -> void | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=b74f10763fc618646433288242b9d615 | EXECUTE: authenticated,postgres,service_role
-- result_import_stash_panels(p_image_id uuid, p_ai_model text, p_prompt_version text, p_reading_schema_version text, p_panels jsonb, p_usage jsonb, p_reader_warnings jsonb) -> void | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=a99476895923788ff1efe08751440bb2 | EXECUTE: authenticated,postgres,service_role
-- scorecard_analysis_reserve_user(p_user_id uuid, p_model text, p_prompt_version text, p_user_limit integer, p_global_limit integer, p_global_usd numeric) -> jsonb | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=4866c862b4aa3ce584266349858c8011 | EXECUTE: postgres,service_role
-- scorecard_analysis_reserve(p_user_id uuid, p_mode text, p_model text, p_prompt_version text, p_daily_limit integer) -> jsonb | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=20db3597e0e83c47071bdb072d4a8cce | EXECUTE: postgres,service_role
-- scorecard_cleanup_claim(p_limit integer) -> jsonb | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=2cf41199d7ecd9cb029253355112af30 | EXECUTE: authenticated,postgres,service_role
-- scorecard_cleanup_complete(p_job_id uuid, p_error text) -> text | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=340dfae164fa919b8fa549b014b516ec | EXECUTE: authenticated,postgres,service_role
-- scorecard_cleanup_enqueue(p_user uuid, p_import uuid, p_path text, p_reason text) -> void | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=eaab786a72bba6d99ebfe8973f22f2ad | EXECUTE: postgres,service_role
-- scorecard_import_access() -> jsonb | sql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=2ca707477dba9cbc34cdea418553ba53 | EXECUTE: authenticated,postgres,service_role
-- scorecard_import_assert_admin() -> uuid | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=5ed1f862e41107dd0ca2753f284500a1 | EXECUTE: postgres,service_role
-- scorecard_import_assert_allowed() -> uuid | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=6ad45f603159a54fe0fff47ccae48810 | EXECUTE: postgres,service_role
-- scorecard_import_begin(p_idempotency_key uuid, p_file_sha256 text, p_original_filename text, p_mime_type text, p_file_size_bytes integer, p_source_system text, p_ai_model text, p_prompt_version text, p_reading_schema_version integer, p_original_reading jsonb) -> jsonb | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=4dec044ae8bbccab5e6c321437621822 | EXECUTE: authenticated,postgres,service_role
-- scorecard_import_finalize(p_import_id uuid, p_payload jsonb) -> jsonb | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=09e341a149ee581bdfde380bcc20c3c3 | EXECUTE: authenticated,postgres,service_role
-- scorecard_import_find_duplicates(p_file_sha256 text, p_result_fingerprint text) -> jsonb | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=b59ee38179179f2412b6358c2917dfb7 | EXECUTE: authenticated,postgres,service_role
-- scorecard_import_is_allowed(p_user uuid) -> boolean | sql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=eb9b405d400ab7c004c47d3fc28e9191 | EXECUTE: postgres,service_role
-- scorecard_import_mark_failed(p_import_id uuid, p_reason text) -> void | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=4c3fb97a8ef6a82ffe55af6d110603fa | EXECUTE: authenticated,postgres,service_role
-- scorecard_imports_cleanup_on_delete() -> trigger | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=0e258ed6eab1101315d716b14624c658 | EXECUTE: postgres,service_role
-- scorecard_imports_cleanup_on_status() -> trigger | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=7b1bd2a2f862a8441d8f963e664b2177 | EXECUTE: postgres,service_role
-- scorecard_imports_guard_original() -> trigger | plpgsql | INVOKER | search_path=search_path=public, pg_temp | src_md5=67f3a129a4e20fb0f0ca9465a9d33412 | EXECUTE: postgres,service_role
-- scorecard_panel_candidates_on_import_status() -> trigger | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=0405dfe34ddedb6669ed020e8aab650f | EXECUTE: postgres,service_role
-- scorecard_panel_candidates_on_observation() -> trigger | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=94deabadd7745efef68ab9c5ed3bcb67 | EXECUTE: postgres,service_role
-- scorecard_source_images_cleanup_on_delete() -> trigger | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=8e5a7eda2f17fb8dd2852d81d03efbfa | EXECUTE: postgres,service_role
-- training_sessions_enforce_weapon_owner() -> trigger | plpgsql | SECURITY DEFINER | search_path=search_path=public, pg_temp | src_md5=90c30cd7108ee529e16f49d71de68835 | EXECUTE: postgres,service_role
-- update_click_tables_updated_at() -> trigger | plpgsql | INVOKER | search_path=search_path=public, pg_temp | src_md5=b24630c35e16aa816ac1cd6736cc806c | EXECUTE: PUBLIC,anon,authenticated,postgres,service_role
-- update_match_sub_holds_updated_at() -> trigger | plpgsql | INVOKER | search_path=search_path=public, pg_temp | src_md5=b24630c35e16aa816ac1cd6736cc806c | EXECUTE: PUBLIC,anon,authenticated,postgres,service_role
-- update_updated_at_column() -> trigger | plpgsql | INVOKER | search_path=search_path=public, pg_temp | src_md5=b24630c35e16aa816ac1cd6736cc806c | EXECUTE: PUBLIC,anon,authenticated,postgres,service_role
-- update_weapon_barrels_updated_at() -> trigger | plpgsql | INVOKER | search_path=search_path=public, pg_temp | src_md5=b24630c35e16aa816ac1cd6736cc806c | EXECUTE: PUBLIC,anon,authenticated,postgres,service_role
-- update_weapon_shot_logs_updated_at() -> trigger | plpgsql | INVOKER | search_path=search_path=public, pg_temp | src_md5=b24630c35e16aa816ac1cd6736cc806c | EXECUTE: PUBLIC,anon,authenticated,postgres,service_role
-- update_weapons_updated_at() -> trigger | plpgsql | INVOKER | search_path=search_path=public, pg_temp | src_md5=b24630c35e16aa816ac1cd6736cc806c | EXECUTE: PUBLIC,anon,authenticated,postgres,service_role

-- ============================================================
-- 8. TABELLRETTIGHETER (tabell | rolle | rettigheter) (164)
-- ============================================================
-- admin_audit_logs | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- admin_audit_logs | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- admin_audit_logs | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- ammo_inventory_logs | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ammo_inventory_logs | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ammo_inventory_logs | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- ammo_inventory | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ammo_inventory | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ammo_inventory | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- ammo_profiles | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ammo_profiles | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ammo_profiles | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- ammunition_batches | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ammunition_batches | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ammunition_batches | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- app_admins | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- app_admins | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- app_admins | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- app_feature_flags | authenticated | SELECT
-- app_feature_flags | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- ballistic_click_table | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ballistic_click_table | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ballistic_click_table | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- ballistic_distance_table | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ballistic_distance_table | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ballistic_distance_table | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- ballistic_profiles | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ballistic_profiles | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ballistic_profiles | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- ballistic_wind_table | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ballistic_wind_table | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- ballistic_wind_table | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- billing_events | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- billing_events | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- billing_events | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- click_table_rows | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- click_table_rows | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- click_table_rows | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- click_tables | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- click_tables | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- click_tables | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- competition_ai_summaries | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- competition_ai_summaries | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- competition_ai_summaries | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- competition_entries | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- competition_entries | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- competition_entries | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- competition_stage_images | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- competition_stage_images | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- competition_stage_images | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- competition_stage_logs | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- competition_stage_logs | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- competition_stage_logs | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- competition_stages | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- competition_stages | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- competition_stages | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- competition_templates | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- competition_templates | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- competition_templates | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- competitions | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- competitions | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- competitions | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- dfs_class_configs | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- dfs_class_configs | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- dfs_class_configs | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- disciplines | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- disciplines | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- disciplines | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- field_clock_presets | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- field_clock_presets | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- field_clock_presets | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- field_figure_categories | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- field_figure_categories | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- field_figure_categories | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- field_figures | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- field_figures | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- field_figures | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- focus_points | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- focus_points | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- focus_points | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- licenses | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- licenses | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- licenses | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- match_holds | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- match_holds | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- match_holds | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- match_sessions | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- match_sessions | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- match_sessions | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- match_sub_hold_images | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- match_sub_hold_images | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- match_sub_hold_images | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- match_sub_holds | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- match_sub_holds | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- match_sub_holds | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- plans | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- plans | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- plans | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- products | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- products | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- products | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- profiles | anon | DELETE,REFERENCES,SELECT,TRIGGER
-- profiles | authenticated | DELETE,REFERENCES,SELECT,TRIGGER
-- profiles | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- rifles | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- rifles | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- rifles | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- scorecard_analysis_usage | authenticated | SELECT
-- scorecard_analysis_usage | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- scorecard_import_settings | authenticated | SELECT
-- scorecard_import_settings | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- scorecard_import_testers | authenticated | SELECT
-- scorecard_import_testers | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- scorecard_imports | authenticated | DELETE,SELECT
-- scorecard_imports | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- scorecard_original_cleanup | authenticated | SELECT
-- scorecard_original_cleanup | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- scorecard_panel_candidates | authenticated | SELECT
-- scorecard_panel_candidates | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- scorecard_source_images | authenticated | SELECT
-- scorecard_source_images | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- scorecard_source_observations | authenticated | SELECT
-- scorecard_source_observations | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- shooter_classes | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- shooter_classes | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- shooter_classes | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- shot_logs | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- shot_logs | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- shot_logs | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- stripe_customers | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- stripe_customers | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- stripe_customers | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- training_entries | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- training_entries | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- training_entries | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- training_entry_images | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- training_entry_images | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- training_entry_images | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- training_programs | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- training_programs | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- training_programs | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- training_series_images | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- training_series_images | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- training_series_images | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- training_series | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- training_series | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- training_series | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- training_sessions | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- training_sessions | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- training_sessions | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- training_shots | authenticated | DELETE,SELECT
-- training_shots | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- user_active_setup | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- user_active_setup | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- user_active_setup | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- weapon_barrels | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- weapon_barrels | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- weapon_barrels | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- weapon_shot_logs | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- weapon_shot_logs | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- weapon_shot_logs | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE
-- weapons | anon | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- weapons | authenticated | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE
-- weapons | service_role | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE

-- ============================================================
-- 9. UTVIDELSER (6)
-- ============================================================
-- pg_stat_statements | 1.11 | schema=extensions
-- pgcrypto | 1.3 | schema=extensions
-- plpgsql | 1.0 | schema=pg_catalog
-- plpgsql_check | 2.7 | schema=extensions
-- supabase_vault | 0.3.1 | schema=vault
-- uuid-ossp | 1.1 | schema=extensions

-- ============================================================
-- 10. STORAGE-POLICYER (20)
-- ============================================================
-- storage.objects | Admins can delete field figures | DELETE | authenticated
-- storage.objects | Admins can update field figures | UPDATE | authenticated
-- storage.objects | Admins can upload field figures | INSERT | authenticated
-- storage.objects | Anyone can view avatars | SELECT | public
-- storage.objects | Brukere kan laste opp egne bilder | INSERT | authenticated
-- storage.objects | Brukere kan lese egne bilder | SELECT | authenticated
-- storage.objects | Brukere kan oppdatere egne bilder | UPDATE | authenticated
-- storage.objects | Brukere kan slette egne bilder | DELETE | authenticated
-- storage.objects | Public can view field figures | SELECT | public
-- storage.objects | Scorecard originals: owner delete | DELETE | authenticated
-- storage.objects | Scorecard originals: owner read | SELECT | authenticated
-- storage.objects | Scorecard originals: owner upload for pending import | INSERT | authenticated
-- storage.objects | Scorecard originals: owner upload for pending source image | INSERT | authenticated
-- storage.objects | Users can delete own avatar | DELETE | authenticated
-- storage.objects | Users can delete own monitor photos | DELETE | authenticated
-- storage.objects | Users can update own avatar | UPDATE | authenticated
-- storage.objects | Users can update own monitor photos | UPDATE | authenticated
-- storage.objects | Users can upload own avatar | INSERT | authenticated
-- storage.objects | Users can upload own monitor photos | INSERT | authenticated
-- storage.objects | Users can view own monitor photos | SELECT | authenticated

-- ============================================================
-- 11. STORAGE-BØTTER (5)
-- ============================================================
-- bucket | avatars | public=true
-- bucket | field-figures | public=true
-- bucket | monitor-photos | public=true
-- bucket | scorecard-originals | public=false
-- bucket | target-images | public=true
