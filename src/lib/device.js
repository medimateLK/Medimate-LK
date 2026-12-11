import {supabase,DEVICE_FUNCTION} from './supabase';
// Thin adapters around existing Supabase RPCs and ESP32 provisioning function.
// Do not bypass existing RLS or device verification; no client-side simulated confirmations.
const result=({data,error})=>{if(error)throw error;return data};
export async function createPatient(payload){return result(await supabase.rpc('create_patient_with_guardian',payload))}
export async function linkPatient(code){return result(await supabase.rpc('link_patient_with_code',{p_code:String(code||'').trim().toUpperCase()}))}
export async function linkDoctor(payload){return result(await supabase.rpc('link_doctor_by_code',payload))}
export async function registerDoctor(payload){return result(await supabase.rpc('register_doctor_profile',payload))}
export async function registerDispenser(payload){return result(await supabase.rpc('register_medimate_device',payload))}
export async function provisionDispenser(deviceId){if(!deviceId)throw new Error('Device ID required');return result(await supabase.functions.invoke(DEVICE_FUNCTION,{body:{action:'provision',device_id:deviceId}}))}
export async function saveSchedule(payload){return result(await supabase.rpc('save_medication_schedule_bundle',payload))}
export async function updateSchedule(payload){return result(await supabase.rpc('save_medication_schedule',payload))}
export async function saveMessage({patient_id,sender_user_id,recipient_user_id,message_text}){return result(await supabase.from('messages').insert({patient_id,sender_user_id,recipient_user_id,message_text}).select().single())}
export async function getDeviceEvents(deviceIds){if(!deviceIds.length)return [];return result(await supabase.from('device_events').select('*').in('device_id',deviceIds).order('occurred_at',{ascending:false}).limit(100))}
