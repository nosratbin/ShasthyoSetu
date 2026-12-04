import { auth } from "@/lib/auth/server";

// Page protection only. API routes enforce auth themselves and answer 401 JSON instead of redirecting.
export default auth.middleware({
  loginUrl: "/auth/sign-in",
  publicRoutes: ["/", "/map", "/icu", "/pharmacies", "/donors", "/doctors", "/e", "/sos", "/medicines", "/blood"], // "/e" covers /e/<token> (subpaths match); /sos shows 999 to signed-out visitors
});

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpe?g|webp|svg|gif|ico)$).*)"], // public images stay public
};
