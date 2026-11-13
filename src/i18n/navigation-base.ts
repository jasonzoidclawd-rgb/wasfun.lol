import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

// next-intl's locale-aware navigation, unwrapped. Import from ./navigation instead:
// its Link is the one every page uses (IntentLink).
export const { Link, redirect, permanentRedirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
