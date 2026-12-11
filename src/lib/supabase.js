import { createClient } from '@supabase/supabase-js';
// Publishable browser credentials only; Supabase RLS remains the authorization boundary.
export const SUPABASE_URL=import.meta.env.VITE_SUPABASE_URL||'https://ydoshqpfdcquryungybs.supabase.co';
export const SUPABASE_KEY=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY||'sb_publishable_EWEQsC8AONGR25LouYJY8w__eo5YzsX';
export const supabase=createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
export const DEVICE_FUNCTION='medimate-device';
export const STORAGE_BUCKET='medimate-private';
