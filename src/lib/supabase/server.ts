import { createServerClient } from "@supabase/ssr";
import { AuthRetryableFetchError, type UserResponse } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { withDeadline } from "./deadline";

export async function createClient() {
  const cookieStore = await cookies();
  const client = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Server Component — cookies can only be set in Route Handlers / Server Actions.
          }
        },
      },
    },
  );
  // Every server read of the current user is bounded (./deadline): past it the
  // caller sees a signed-out visitor, the same as any other auth failure.
  const getUser = client.auth.getUser.bind(client.auth);
  client.auth.getUser = (jwt?: string) =>
    withDeadline<UserResponse>(getUser(jwt), {
      data: { user: null },
      error: new AuthRetryableFetchError("Supabase auth did not answer within the deadline", 0),
    });
  return client;
}
