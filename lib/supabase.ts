import { createClient, SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// Database writes are RLS-gated on this header; /api/gate/token hands the key
// only to browsers that already hold the studio gate cookie.
let memberKey: string | null = null;
export function setMemberKey(k: string) {
  memberKey = k;
}

export const supabase: SupabaseClient | null =
  url && anonKey
    ? createClient(url, anonKey, {
        global: {
          fetch: (input: RequestInfo | URL, init?: RequestInit) => {
            if (memberKey) {
              const headers = new Headers(init?.headers);
              headers.set("x-gh-key", memberKey);
              return fetch(input, { ...init, headers });
            }
            return fetch(input, init);
          },
        },
      })
    : null;

export const isLive = supabase !== null;
