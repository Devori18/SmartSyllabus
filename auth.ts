import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";

import { prisma } from "@/lib/db";
import { loginRateLimit } from "@/lib/rate-limit";

export const { handlers, signIn, signOut, auth } =
  NextAuth({
    trustHost: true,
    session: {
      strategy: "jwt",
    },

    providers: [
      Credentials({
        name: "Credentials",

        credentials: {
          email: {
            label: "Email",
            type: "email",
          },

          password: {
            label: "Password",
            type: "password",
          },
        },

        async authorize(credentials) {
          if (
            typeof credentials?.email !== "string" ||
            typeof credentials?.password !== "string"
          ) {
            return null;
          }

          const email = credentials.email.toLowerCase();
          const { success } = await loginRateLimit.limit(email);
          if (!success) return null;

          const user =
            await prisma.user.findUnique({
              where: {
                email,
              },
            });

          if (!user?.passwordHash) {
            return null;
          }

          /*
           * Password verification will use bcrypt.
           */
          const bcrypt =
            await import("bcryptjs");

          const valid =
            await bcrypt.compare(
              credentials.password,
              user.passwordHash
            );

          if (!valid) {
            return null;
          }

          return {
            id: user.id,
            email: user.email,
            name: user.name,
          };
        },
      }),
    ],

    callbacks: {
      async jwt({ token, user }) {
        if (user) {
          token.id = user.id;
        }

        return token;
      },

      async session({ session, token }) {
        if (session.user && token.id) {
          session.user.id =
            token.id as string;
        }

        return session;
      },
    },
  });