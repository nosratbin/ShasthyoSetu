import { notFound } from "next/navigation";
import { viewPaths } from "@better-auth-ui/core";
import { Auth } from "@/components/auth/auth";

export function generateStaticParams() {
  return Object.values(viewPaths.auth).map((path) => ({ path }));
}

export default async function AuthPage({ params }: PageProps<"/auth/[path]">) {
  const { path } = await params;
  if (!Object.values(viewPaths.auth).includes(path)) notFound();
  return (
    <main className="flex flex-1 items-center justify-center bg-secondary px-4 py-16">
      <Auth path={path} className="w-full max-w-sm" />
    </main>
  );
}
