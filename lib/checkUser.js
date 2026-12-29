import { cache } from "react";
import { auth, currentUser } from "@clerk/nextjs/server";
import { db } from "./prisma";

/**
 * Resolves the signed-in user's Postgres record using React `cache()` so
 * multiple Server Components and Server Actions in the same request share
 * a single local `auth()` check and a single DB lookup.
 * Only calls Clerk's `currentUser()` API when creating/linking a user.
 */
export const checkUser = cache(async () => {
  const { userId } = await auth();

  if (!userId) {
    return null;
  }

  try {
    const loggedInUser = await db.user.findUnique({
      where: {
        clerkUserId: userId,
      },
    });

    if (loggedInUser) {
      return loggedInUser;
    }

    const user = await currentUser();
    if (!user) {
      return null;
    }

    const name =
      [user.firstName, user.lastName].filter(Boolean).join(" ") || "User";
    const primaryEmail = user.emailAddresses?.[0]?.emailAddress;

    if (!primaryEmail) {
      return null;
    }

    // Upsert by email in case a user record already exists from an earlier Clerk session
    const syncedUser = await db.user.upsert({
      where: { email: primaryEmail },
      update: {
        clerkUserId: user.id,
        name,
        imageUrl: user.imageUrl,
      },
      create: {
        clerkUserId: user.id,
        name,
        imageUrl: user.imageUrl,
        email: primaryEmail,
      },
    });

    return syncedUser;
  } catch (error) {
    console.error("checkUser error:", error.message);
    return null;
  }
});
