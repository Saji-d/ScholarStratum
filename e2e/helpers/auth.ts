import { randomUUID } from "node:crypto";
import { test as base, type BrowserContext } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { localSupabaseEnv } from "./local-supabase";

type Identity = {
  signIn(context: BrowserContext): Promise<void>;
};

export const test = base.extend<{ makeUser: (name: "Alice" | "Bob") => Promise<Identity> }>({
  makeUser: async ({ baseURL }, provide) => {
    const { url, publishableKey, secretKey } = localSupabaseEnv();
    const admin = createClient(url, secretKey, { auth: { persistSession: false } });
    const userIds: string[] = [];
    try {
      await provide(async (name) => {
        const email = `ss-e2e-${name.toLowerCase()}-${randomUUID()}@test.local`;
        const password = randomUUID();
        const { data, error } = await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: name },
        });
        if (error) throw error;
        userIds.push(data.user.id);

        const jar = new Map<string, string>();
        const session = createServerClient(url, publishableKey, {
          cookies: {
            getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
            setAll: (cookies) => {
              for (const { name, value } of cookies) jar.set(name, value);
            },
          },
        });
        const result = await session.auth.signInWithPassword({ email, password });
        if (result.error) throw result.error;
        return {
          async signIn(context) {
            await context.addCookies(
              Array.from(jar, ([name, value]) => ({
                name,
                value,
                url: baseURL!,
                sameSite: "Lax",
              })),
            );
          },
        };
      });
    } finally {
      const results = await Promise.allSettled(
        userIds.map(async (id) => {
          const bucket = admin.storage.from("documents");
          const { data, error } = await bucket.list(id);
          if (error) throw error;
          if (data.length) {
            const { error: removeError } = await bucket.remove(data.map(({ name }) => `${id}/${name}`));
            if (removeError) throw removeError;
          }
          const { error: quotaError } = await admin.from("rate_limits").delete().eq("key", `user:${id}`);
          if (quotaError) throw quotaError;
          const { error: deleteError } = await admin.auth.admin.deleteUser(id);
          if (deleteError) throw deleteError;
        }),
      );
      const errors = results.flatMap((result) => (result.status === "rejected" ? [result.reason] : []));
      if (errors.length) throw new AggregateError(errors, "Could not clean up local E2E users.");
    }
  },
});

export { expect } from "@playwright/test";
