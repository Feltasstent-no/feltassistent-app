export type ShootingType = 'finfelt' | 'grovfelt';
export type CaliberType = '.22 LR' | '6.5x55' | 'annet';
export type UsageIntent = 'stevne' | 'trening' | 'knepp_vind' | 'alt';
export type UserMode = 'finfelt_only' | 'grovfelt';

export interface Profile {
  id: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  dfs_shooter_id: string | null;
  club_name: string | null;
  shooter_class: string | null;
  shooter_class_id: string | null;
  birth_year: number | null;
  avatar_url: string | null;
  onboarding_completed: boolean;
  shooting_type: ShootingType | null;
  caliber_type: CaliberType | null;
  usage_intent: UsageIntent | null;
  user_mode: UserMode;
  is_demo: boolean;
  is_disabled: boolean;
  disabled_at: string | null;
  disabled_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserActiveSetup {
  user_id: string;
  weapon_id: string | null;
  barrel_id: string | null;
  click_table_id: string | null;
  ballistic_profile_id: string | null;
  discipline_id: string | null;
  mode: string;
  updated_at: string;
  created_at: string;
}

export interface ShooterClass {
  id: string;
  code: string;
  name: string;
  category: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface Discipline {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
  created_at: string;
}

export interface TrainingProgram {
  id: string;
  discipline_id: string | null;
  class_code: string | null;
  name: string;
  description: string | null;
  default_shots: number | null;
  default_time_seconds: number | null;
  rule_version: string | null;
  is_active: boolean;
  created_at: string;
}

export interface TrainingEntry {
  id: string;
  user_id: string;
  entry_date: string;
  discipline_id: string | null;
  program_id: string | null;
  weapon_id: string | null;
  class_code: string | null;
  location: string | null;
  distance_m: number | null;
  position: string | null;
  shots_total: number | null;
  score: number | null;
  inner_hits: number | null;
  hits: number | null;
  duration_seconds: number | null;
  weather: string | null;
  wind_notes: string | null;
  equipment_notes: string | null;
  mental_notes: string | null;
  technical_notes: string | null;
  general_notes: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface TimeBlock {
  id: string;
  name: string;
  duration_seconds: number;
  description: string | null;
  color: string | null;
  is_timed: boolean;
  is_shooting: boolean;
  created_at: string;
}

export type DistanceMode = 'kjent' | 'ukjent' | 'blandet';

export interface Competition {
  id: string;
  user_id: string;
  name: string;
  competition_type: 'bane' | 'grovfelt' | 'finfelt';
  distance_mode: DistanceMode;
  discipline_id: string | null;
  shooter_class: string | null;
  location: string | null;
  competition_date: string;
  notes: string | null;
  total_stages: number;
  total_shots: number | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface CompetitionStage {
  id: string;
  competition_id: string;
  stage_number: number;
  name: string | null;
  description: string | null;
  total_shots: number;
  time_limit_seconds: number | null;
  field_figure_id: string | null;
  field_figure_code: string | null;
  field_figure_name: string | null;
  distance_m: number | null;
  clicks: number | null;
  clicks_to_zero: number | null;
  is_preconfigured: boolean;
  created_at: string;
}

export interface CompetitionEntry {
  id: string;
  competition_id: string;
  user_id: string;
  weapon_id: string | null;
  click_table_id: string | null;
  started_at: string | null;
  completed_at: string | null;
  current_stage_number: number;
  current_stage_state: string;
  current_hold_started_at: string | null;
  status: string;
  total_score: number | null;
  total_inner_hits: number | null;
  total_hits: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CompetitionStageImage {
  id: string;
  stage_log_id: string | null;
  entry_id: string | null;
  stage_number: number | null;
  user_id: string;
  storage_path: string | null;
  image_url: string | null;
  caption: string | null;
  notes: string | null;
  uploaded_at: string | null;
  created_at: string;
}

export interface StageLog {
  id: string;
  user_id: string;
  stage_id: string;
  competition_id: string;
  hits: number;
  shots_fired: number;
  time_seconds: number | null;
  points: number | null;
  notes: string | null;
  started_at: string | null;
  completed_at: string | null;
  status: string;
  wind_direction: string | null;
  wind_speed_ms: number | null;
  recommended_elevation_clicks: number | null;
  actual_elevation_clicks: number | null;
  recommended_wind_clicks: number | null;
  actual_wind_clicks: number | null;
  created_at: string;
  updated_at: string;
}

export interface FieldFigure {
  id: string;
  code: string;
  name: string;
  description: string | null;
  svg_data: string | null;
  svg_content: string | null;
  image_url: string | null;
  file_type: string | null;
  category: string | null;
  category_id: string | null;
  difficulty: number | null;
  distance_m: number;
  normal_distance: number | null;
  max_distance: number | null;
  normal_distance_m: number | null;
  max_distance_m: number | null;
  ag3_hk416_max_distance_m: number | null;
  short_code: string | null;
  width_mm: number | null;
  height_mm: number | null;
  shape_type: string | null;
  aim_points: unknown[] | null;
  usage_notes: string | null;
  notes: string | null;
  order_index: number | null;
  sort_order: number;
  is_active: boolean;
  is_standard: boolean;
  created_at: string;
  updated_at: string;
}

export interface FieldFigureCategory {
  id: string;
  name: string;
  description: string | null;
  display_order: number;
  created_at: string;
}

export interface ShotLog {
  id: string;
  user_id: string;
  ballistic_profile_id: string | null;
  field_figure_id: string | null;
  competition_id: string | null;
  training_entry_id: string | null;
  distance_m: number;
  recommended_clicks: number;
  actual_clicks: number;
  wind_direction: string | null;
  wind_speed_ms: number | null;
  recommended_wind_clicks: number | null;
  actual_wind_clicks: number | null;
  result: string;
  impact_offset_x_mm: number | null;
  impact_offset_y_mm: number | null;
  temperature_c: number | null;
  light_conditions: string | null;
  notes: string | null;
  tags: string[] | null;
  weapon_id: string | null;
  barrel_id: string | null;
  shot_at: string;
  created_at: string;
}

export interface Rifle {
  id: string;
  user_id: string;
  name: string;
  caliber: string;
  manufacturer: string | null;
  model: string | null;
  serial_number: string | null;
  purchase_date: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CompetitionTemplate {
  id: string;
  name: string;
  description: string | null;
  competition_type: string | null;
  discipline_id: string | null;
  distance_mode: string | null;
  default_stages: number;
  default_shots_per_stage: number;
  default_shoot_time: number;
  default_prep_time: number;
  sort_order: number;
  field_figure_category_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ClickTable {
  id: string;
  user_id: string;
  name: string;
  ammo_type: string | null;
  caliber: string | null;
  bullet_weight: string | null;
  muzzle_velocity: string | null;
  sight_info: string | null;
  weapon_id: string | null;
  barrel_id: string | null;
  zero_distance: number;
  click_value_cm_100m: number;
  wind_clicks_per_10ms_100m: number;
  notes: string | null;
  ballistic_profile_id: string | null;
  table_type: string;
  source_type: string;
  reference_distance_m: number | null;
  reference_clicks: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ClickTableRow {
  id: string;
  click_table_id: string;
  distance_m: number;
  clicks: number;
  notes: string | null;
  created_at: string;
}

export interface AmmoProfile {
  id: string;
  name: string;
  caliber: string;
  manufacturer: string | null;
  bullet_weight_gr: number;
  ballistic_coefficient_g1: number;
  default_muzzle_velocity: number;
  is_active: boolean;
  created_at: string;
}

export interface BallisticProfile {
  id: string;
  user_id: string;
  name: string;
  weapon_id: string | null;
  barrel_id: string | null;
  ammo_profile_id: string | null;
  bullet_name: string | null;
  ballistic_coefficient: number;
  muzzle_velocity: number;
  zero_distance_m: number;
  min_distance_m: number;
  max_distance_m: number;
  distance_interval_m: number;
  temperature_c: number;
  humidity_percent: number;
  pressure_mm: number;
  altitude_m: number;
  sight_type: string;
  sight_height_mm: number;
  sight_radius_cm: number | null;
  front_sight_height_mm: number | null;
  created_at: string;
  updated_at: string;
}

export interface BallisticDistanceTable {
  id: string;
  ballistic_profile_id: string;
  distance_m: number;
  clicks: number;
  created_at: string;
}

export interface BallisticClickTable {
  id: string;
  ballistic_profile_id: string;
  distance_m: number;
  clicks: number;
  created_at: string;
}

export interface BallisticWindTable {
  id: string;
  ballistic_profile_id: string;
  distance_m: number;
  wind_speed_ms: number;
  wind_clicks: number;
  created_at: string;
}

export interface Weapon {
  id: string;
  user_id: string;
  weapon_name: string;
  type: string;
  caliber: string;
  manufacturer: string | null;
  model: string | null;
  serial_number: string | null;
  purchase_date: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface WeaponBarrel {
  id: string;
  weapon_id: string;
  barrel_name: string;
  length_mm: number | null;
  twist_rate: string | null;
  profile: string | null;
  manufacturer: string | null;
  serial_number: string | null;
  installation_date: string | null;
  total_rounds_fired: number;
  barrel_lifespan_profile_id: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MatchSession {
  id: string;
  user_id: string;
  name: string;
  discipline_id: string | null;
  click_table_id: string | null;
  total_holds: number;
  hold_duration_seconds: number;
  prep_duration_seconds: number;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MatchHold {
  id: string;
  match_session_id: string;
  hold_number: number;
  field_figure_id: string | null;
  distance_m: number | null;
  recommended_clicks: number | null;
  elevation_correction_clicks: number | null;
  wind_direction: string | null;
  wind_speed_ms: number | null;
  recommended_wind_clicks: number | null;
  actual_elevation_clicks: number | null;
  actual_wind_clicks: number | null;
  shot_count: number;
  result: string | null;
  started_at: string | null;
  completed_at: string | null;
  notes: string | null;
  created_at: string;
}

export interface WeaponShotLog {
  id: string;
  weapon_id: string;
  barrel_id: string | null;
  user_id: string;
  shots_fired: number;
  match_session_id: string | null;
  competition_id: string | null;
  training_entry_id: string | null;
  shot_at: string;
  notes: string | null;
  created_at: string;
}

export interface BarrelLifespanProfile {
  id: string;
  name: string;
  caliber: string;
  description: string | null;
  estimated_lifespan_rounds: number;
  warning_threshold_rounds: number;
  created_at: string;
}

export interface AmmoInventory {
  id: string;
  user_id: string;
  weapon_id: string;
  barrel_id: string | null;
  name: string;
  usage_type: 'felt' | 'bane' | 'trening' | 'annet';
  caliber: string | null;
  ammo_name: string | null;
  bullet_weight_gr: number | null;
  stock_quantity: number;
  track_stock: boolean;
  auto_deduct_after_match: boolean;
  is_default_felt: boolean;
  is_default_bane: boolean;
  is_default_trening: boolean;
  is_current_active: boolean;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type BatchOrigin = 'factory' | 'reloaded';
export type BatchStatus = 'test_batch' | 'in_use' | 'blocked' | 'depleted' | 'archived';
export type CaseMarkingColor = 'none' | 'red' | 'blue' | 'green' | 'black' | 'yellow' | 'other';

export interface AmmunitionBatch {
  id: string;
  user_id: string;
  ammo_inventory_id: string;

  batch_number: string | null;
  ammo_origin: BatchOrigin;
  production_date: string | null;
  quantity_produced: number | null;
  status: BatchStatus;

  bullet_manufacturer: string | null;
  bullet_model: string | null;
  bullet_type: string | null;
  bullet_weight_gr: number | null;
  bullet_lot_number: string | null;

  powder_manufacturer: string | null;
  powder_type: string | null;
  powder_charge_gr: number | null;
  powder_lot_number: string | null;

  primer_manufacturer: string | null;
  primer_type: string | null;
  primer_lot_number: string | null;

  case_manufacturer: string | null;
  case_lot_number: string | null;
  case_reload_count: number | null;
  case_batch_reference: string | null;
  case_marking_color: CaseMarkingColor | null;
  case_marking_note: string | null;

  col_mm: number | null;
  cbto_mm: number | null;
  case_length_mm: number | null;
  sizing_method: string | null;
  crimp: string | null;
  load_data_source: string | null;

  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface FieldClockPreset {
  id: string;
  name: string;
  discipline_code: string | null;
  class_code: string | null;
  prep_seconds: number;
  shoot_seconds: number;
  warning_seconds: number;
  cooldown_seconds: number;
  rule_reference: string | null;
  rule_version: string | null;
  is_active: boolean;
  created_at: string;
}

export interface AmmoInventoryLog {
  id: string;
  ammo_inventory_id: string;
  user_id: string;
  quantity_change: number;
  reason: 'match' | 'manual' | 'purchase' | 'adjustment';
  match_session_id: string | null;
  notes: string | null;
  running_balance: number | null;
  created_at: string;
}

export interface TrainingEntryImage {
  id: string;
  entry_id: string;
  user_id: string;
  storage_path: string;
  caption: string | null;
  created_at: string;
}

export interface TrainingSession {
  id: string;
  user_id: string;
  title: string;
  session_date: string;
  discipline_id: string | null;
  location: string | null;
  weapon_id: string | null;
  barrel_id: string | null;
  ammo_inventory_id: string | null;
  class_code: string | null;
  weather: string | null;
  wind_notes: string | null;
  notes: string | null;
  status: 'active' | 'completed' | 'cancelled';
  session_type: 'training' | 'range_match';
  total_shots: number;
  total_score: number;
  total_inner_hits: number;
  max_score_possible: number | null;
  score_percentage: number | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  /** Set by result imports; null for sessions without imported results. */
  result_completeness?: ResultCompletenessValue | null;
  /** False when some counted series do not show the inner-ten count. */
  inner_hits_complete?: boolean;
}

export type ResultCompletenessValue = 'complete' | 'partial' | 'in_progress' | 'aggregates_only' | 'partial_shots' | 'unknown';

export interface TrainingSeries {
  id: string;
  session_id: string;
  user_id: string;
  order_index: number;
  shot_count: number;
  shooting_time_seconds: number | null;
  distance_m: number | null;
  score: number | null;
  inner_hits: number | null;
  hits: number | null;
  notes: string | null;
  completed: boolean;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  series_role: TrainingSeriesRole | null;
  original_label: string | null;
  program_series_ref: string | null;
  decimal_score: number | null;
  scorecard_import_id?: string | null;
  source_image_id?: string | null;
  documentation?: 'complete' | 'aggregate_only' | 'partial_shots' | null;
  /** False when the source shows a sum without the number of shots; shot_count is then 0. */
  shot_count_known?: boolean;
}

export type TrainingSeriesRole = 'sighter' | 'program' | 'omgang' | 'extra' | 'unclassified';
export type ShotDirection = 'C' | 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export interface TrainingShotRow {
  id: string;
  training_series_id: string;
  shot_number: number;
  original_notation: string;
  value_status: 'valid' | 'miss' | 'invalid';
  score: number | null;
  decimal_score: number | null;
  is_inner_ten: boolean;
  direction: ShotDirection | null;
  direction_uncertain: boolean;
  position: string | null;
  position_source: 'card' | 'user' | null;
  source_type: 'scorecard_ai' | 'scorecard_manual' | 'electronic';
  /** Number as shown on the source, e.g. 21 on a monitor; shot_number is the internal 1..n order. */
  original_shot_number?: number | null;
  source_image_id?: string | null;
  created_at: string;
}

export type ScorecardImportStatus = 'pending' | 'completed' | 'failed';
export type ScorecardSourceSystem = 'megalink' | 'kongsberg' | 'unknown';

/** Rows are written only by the scorecard_import_* database functions. */
export interface ScorecardImportRow {
  id: string;
  user_id: string;
  training_session_id: string | null;
  status: ScorecardImportStatus;
  source_system: ScorecardSourceSystem;
  original_filename: string;
  mime_type: 'image/jpeg' | 'image/png' | 'image/webp';
  file_size_bytes: number;
  file_sha256: string;
  storage_path: string | null;
  ai_model: string | null;
  prompt_version: string | null;
  reading_schema_version: number | null;
  original_reading: unknown;
  confirmed_result: unknown;
  classification: unknown;
  program_id: string | null;
  rule_version: string | null;
  rule_revision: number | null;
  program_snapshot: unknown;
  result_fingerprint: string | null;
  idempotency_key: string;
  shot_logging_status: 'not_requested';
  failure_reason: string | null;
  import_kind?: 'single' | 'collection';
  import_mode?: 'new_session' | 'supplement_active' | 'supplement_saved';
  target_session_id?: string | null;
  source_type?: 'scorecard' | 'monitor' | 'live' | 'unknown' | null;
  source_id?: string | null;
  source_uncertain?: boolean | null;
  completeness?: ResultCompletenessValue | null;
  selected_panel?: unknown;
  imported_at: string;
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type SourceImageStatus = 'not_analyzed' | 'analyzing' | 'analyzed' | 'needs_review' | 'failed' | 'selected' | 'processed';

/** Rows are written only by the result_import_* database functions. */
export interface ScorecardSourceImageRow {
  id: string;
  import_id: string;
  user_id: string;
  image_order: number;
  storage_path: string;
  file_sha256: string;
  mime_type: 'image/jpeg' | 'image/png' | 'image/webp';
  file_size_bytes: number;
  original_filename: string;
  status: SourceImageStatus;
  crop: { x: number; y: number; width: number; height: number } | null;
  created_at: string;
  updated_at: string;
}

export interface ScorecardSourceObservationRow {
  id: string;
  image_id: string;
  import_id: string;
  user_id: string;
  file_sha256: string;
  origin: 'ai' | 'reused' | 'manual';
  ai_model: string | null;
  prompt_version: string | null;
  reading_schema_version: number | null;
  reading: unknown;
  panel: unknown;
  usage: unknown;
  created_at: string;
}

export interface TrainingSeriesImage {
  id: string;
  series_id: string;
  user_id: string;
  storage_path: string;
  caption: string | null;
  created_at: string;
}
