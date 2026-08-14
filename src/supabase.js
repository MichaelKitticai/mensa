import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

let supabase = null;

function getSupabase() {
  if (supabase) return supabase;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      'Supabase environment variables are not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel.'
    );
  }

  supabase = createClient(
    supabaseUrl,
    supabaseAnonKey
  );

  return supabase;
}

export async function ensureSession() {
  const client = getSupabase();

  const {
    data: { session },
    error: sessionError
  } = await client.auth.getSession();

  if (sessionError) {
    throw sessionError;
  }

  if (session) {
    return session;
  }

  const { data, error } =
    await client.auth.signInAnonymously();

  if (error) {
    throw error;
  }

  return data.session;
}

export async function callFunction(
  functionName,
  body
) {
  const client = getSupabase();

  await ensureSession();

  const { data, error } =
    await client.functions.invoke(
      functionName,
      {
        body
      }
    );

  if (error) {
    throw error;
  }

  if (data?.error) {
    throw new Error(data.error);
  }

  return data;
}
