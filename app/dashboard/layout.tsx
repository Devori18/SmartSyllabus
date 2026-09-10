import { redirect } from "next/navigation";

import { auth } from "@/auth";

export default async function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  return children;
}