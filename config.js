/*
 * Medimate public client configuration.
 * The Supabase publishable key is intended for browser use and is protected by RLS.
 * NEVER put a Supabase service_role or secret API key in this file.
 */
export const MEDIMATE_CONFIG = {
  SUPABASE_URL: "https://ydoshqpfdcquryungybs.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_EWEQsC8AONGR25LouYJY8w__eo5YzsX",
  STORAGE_BUCKET: "medimate-private",
  DEVICE_FUNCTION: "medimate-device",
  APP_NAME: "Medimate",
  VERSION: "1.0.0-demo"
};
