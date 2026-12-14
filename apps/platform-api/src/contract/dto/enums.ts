/** Listas cerradas del contrato v1: lo que no está aquí se rechaza (SEC-20). */
export const MODES = ['dedicated', 'saas'] as const;
export const HEALTH = ['ok', 'degraded', 'down', 'unknown'] as const;
export const UPDATE_STATES = [
  'PENDING',
  'DOWNLOADING',
  'APPLYING',
  'SUCCEEDED',
  'ROLLED_BACK',
  'FAILED',
] as const;
export const UPDATE_STEPS = [
  'DOWNLOAD',
  'VERIFY',
  'BACKUP',
  'MIGRATE',
  'SWITCH',
  'HEALTH',
  'CLEANUP',
] as const;
export const UPDATE_ERRORS = [
  'HEALTH_TIMEOUT',
  'MIGRATION_FAILED',
  'BACKUP_FAILED',
  'VERIFY_FAILED',
  'DOWNLOAD_FAILED',
  'DISK_FULL',
  'UNKNOWN',
] as const;
export const FEATURES = [
  'plateLookup',
  'aiEstimation',
  'voiceAi',
  'fluidsLookup',
] as const;

export const LOWER_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const MAX_TENANTS = 500;
export const MAX_ACTIVE_USERS = 100_000;
export const MAX_DISK_MB = 1_000_000_000;
export const SEMVER = /^\d{1,4}\.\d{1,4}\.\d{1,4}(-[0-9A-Za-z.-]{1,32})?$/;
export const NONCE = /^[A-Za-z0-9_-]{16,64}$/;
export const DEPLOYMENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
